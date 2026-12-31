import { randomUUID } from 'node:crypto';
import { formatDecimal } from '@vyapaar/domain';
import { AppError } from '../middleware/errorHandler.js';
import { computeLineAmountBig } from '../services/validation.js';
import {
  decStr,
  getDbClient,
  getRequiredActorMembershipId,
  resolveGodown,
  resolveParty,
  resolveVariant,
  runWithCompanyLock,
  toBig,
} from '../db/prisma.js';

const TRANSFER_STATUS_TO_DB = {
  CREATED: 'DRAFT',
  PARTIALLY_RECEIVED: 'PARTIAL',
};
const TRANSFER_STATUS_FROM_DB = {
  DRAFT: 'CREATED',
  PARTIAL: 'PARTIALLY_RECEIVED',
};
function mapTransferStatusToDb(status) {
  return TRANSFER_STATUS_TO_DB[status] ?? status;
}
function mapTransferStatusFromDb(status) {
  return TRANSFER_STATUS_FROM_DB[status] ?? status;
}

const COUNT_STATUS_TO_DB = {
  PENDING: 'SUBMITTED',
};
const COUNT_STATUS_FROM_DB = {
  SUBMITTED: 'PENDING',
};
function mapCountStatusToDb(status) {
  return COUNT_STATUS_TO_DB[status] ?? status;
}
function mapCountStatusFromDb(status) {
  return COUNT_STATUS_FROM_DB[status] ?? status;
}

async function resolveDefaultPriceList(db, companyId) {
  let priceList = await db.priceList.findUnique({
    where: { companyId_code: { companyId, code: 'DEFAULT' } },
  });
  if (!priceList) {
    priceList = await db.priceList.create({
      data: {
        companyId,
        code: 'DEFAULT',
        name: 'DEFAULT',
        currency: 'INR',
        active: true,
      },
    });
  }
  return priceList;
}

async function computeInTransit(db, companyId, godownId, variantId) {
  const lines = await db.transferLine.findMany({
    where: {
      companyId,
      variantId,
      transfer: { companyId, destinationId: godownId, status: 'IN_TRANSIT' },
    },
  });
  let total = 0n;
  for (const l of lines) {
    total += toBig(l.shipped, 6) - toBig(l.received, 6) - toBig(l.lossApproved, 6);
  }
  return formatDecimal(total > 0n ? total : 0n, 6);
}

async function computePoPending(db, companyId, godownId, variantId) {
  const lines = await db.purchaseLine.findMany({
    where: {
      companyId,
      variantId,
      purchaseOrder: {
        companyId,
        destinationId: godownId,
        status: { in: ['OPEN', 'PARTIAL'] },
      },
    },
    include: { receiptLines: true },
  });
  let total = 0n;
  for (const l of lines) {
    let done = 0n;
    for (const r of l.receiptLines) {
      // damaged is a subset of accepted (CHECK damaged <= accepted).
      done += toBig(r.accepted, 6) + toBig(r.rejected, 6);
    }
    const remaining = toBig(l.orderedQty, 6) - done;
    if (remaining > 0n) total += remaining;
  }
  return formatDecimal(total > 0n ? total : 0n, 6);
}

async function formatBalanceRow(db, row) {
  const physical = toBig(row.physical, 6);
  const damaged = toBig(row.damaged, 6);
  const sellable = physical - damaged;
  const inTransit = await computeInTransit(db, row.companyId, row.godownId, row.variantId);
  const poPending = await computePoPending(db, row.companyId, row.godownId, row.variantId);
  return {
    companyId: row.companyId,
    godown: row.godown.code,
    sku: row.variant.sku,
    sellable: formatDecimal(sellable > 0n ? sellable : 0n, 6),
    reserved: decStr(row.reserved, 6),
    damaged: decStr(row.damaged, 6),
    inTransit,
    poPending,
  };
}

function mapOrderRow(row) {
  const godownCode =
    row.shipToSnapshot?.godown ??
    row.lines?.[0]?.reservations?.[0]?.godown?.code ??
    'A';
  let totalAmountBig = 0n;
  const reservations = [];
  const lines = (row.lines ?? []).map((l) => {
    const qtyBig = toBig(l.orderedQty, 6);
    const rateMoneyBig = toBig(l.rateSnapshot, 2);
    const lineAmtBig = computeLineAmountBig(qtyBig, rateMoneyBig);
    totalAmountBig += lineAmtBig;
    for (const r of l.reservations ?? []) {
      const remaining = toBig(r.allocated, 6) - toBig(r.consumed, 6) - toBig(r.released, 6);
      reservations.push({
        id: r.id,
        sku: l.variant.sku,
        qty: formatDecimal(remaining > 0n ? remaining : 0n, 6),
        active: remaining > 0n,
      });
    }
    const unitRate = decStr(l.rateSnapshot, 6);
    const lineAmount = formatDecimal(lineAmtBig, 2);
    const parsedPriceVer = /^v(\d+)$/.exec(l.priceRef ?? '');
    // Gross active reservation (allocated - released) so services compute remaining = reservedQty - shippedQty.
    const grossReservedBig = (l.reservations ?? []).reduce(
      (sum, r) => sum + toBig(r.allocated, 6) - toBig(r.released, 6),
      0n
    );
    return {
      id: l.id,
      sku: l.variant.sku,
      qty: decStr(l.orderedQty, 6),
      unit: l.unit,
      unitRate,
      rateSnapshot: formatDecimal(rateMoneyBig, 2),
      priceVersion: parsedPriceVer ? Number.parseInt(parsedPriceVer[1], 10) : (l.priceVersion ?? 1),
      lineAmount,
      amount: lineAmount,
      reservedQty: formatDecimal(grossReservedBig > 0n ? grossReservedBig : 0n, 6),
      shippedQty: decStr(l.approvedQty, 6),
      fulfilledQty: decStr(l.approvedQty, 6),
      cancelledQty: decStr(l.cancelledQty, 6),
    };
  });

  const totalAmount = formatDecimal(totalAmountBig, 2);
  const activeExposure =
    row.status === 'APPROVED' || row.status === 'PARTIALLY_CANCELLED'
      ? totalAmount
      : '0.00';
  return {
    id: row.id,
    companyId: row.companyId,
    number: row.number,
    partyCode: row.party.code,
    godown: godownCode,
    shipToAddress: row.shipToSnapshot?.address ?? null,
    requestedDate: row.requestedDate instanceof Date ? row.requestedDate.toISOString().slice(0, 10) : null,
    freightPayer: row.freightPayer ?? null,
    status: row.status,
    totalAmount,
    reservedAmount: activeExposure,
    exposureAmount: activeExposure,
    createdBy: row.submitter?.user?.authSubject ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    version: row.version,
    lines,
    reservations,
    decisions: (row.decisions ?? []).map((d) => ({
      id: d.id,
      action: d.outcome,
      outcome: d.outcome,
      reason: d.reason,
      actorRef: d.reviewer?.user?.authSubject ?? null,
      decidedBy: d.reviewer?.user?.authSubject ?? null,
      at: d.decidedAt.toISOString(),
      decidedAt: d.decidedAt.toISOString(),
    })),
  };
}

export function createPgOpsRepo(prisma) {
  const db = () => getDbClient(prisma);

  return {
    nextId: () => randomUUID(),

    withCompanyLock: (companyId, fn) => runWithCompanyLock(prisma, companyId, fn),

    async getBalance(companyId, godownCode, sku) {
      const client = db();
      const godown = await client.godown.findUnique({
        where: { companyId_code: { companyId, code: godownCode } },
      });
      const variant = await client.variant.findUnique({
        where: { companyId_sku: { companyId, sku } },
      });
      if (!godown || !variant) {
        return {
          companyId,
          godown: godownCode,
          sku,
          sellable: '0.000000',
          reserved: '0.000000',
          damaged: '0.000000',
          inTransit: '0.000000',
          poPending: '0.000000',
        };
      }
      const row = await client.balance.findUnique({
        where: { companyId_godownId_variantId: { companyId, godownId: godown.id, variantId: variant.id } },
        include: { godown: true, variant: true },
      });
      if (!row) {
        const inTransit = await computeInTransit(client, companyId, godown.id, variant.id);
        const poPending = await computePoPending(client, companyId, godown.id, variant.id);
        return {
          companyId,
          godown: godownCode,
          sku,
          sellable: '0.000000',
          reserved: '0.000000',
          damaged: '0.000000',
          inTransit,
          poPending,
        };
      }
      return formatBalanceRow(client, row);
    },

    async setBalance(balance) {
      const client = db();
      const godown = await resolveGodown(client, balance.companyId, balance.godown);
      const variant = await resolveVariant(client, balance.companyId, balance.sku);
      const physical = formatDecimal(toBig(balance.sellable, 6) + toBig(balance.damaged, 6), 6);
      const damaged = decStr(balance.damaged, 6);
      const reserved = decStr(balance.reserved, 6);
      const row = await client.balance.upsert({
        where: {
          companyId_godownId_variantId: {
            companyId: balance.companyId,
            godownId: godown.id,
            variantId: variant.id,
          },
        },
        update: {
          physical,
          damaged,
          reserved,
          version: { increment: 1 },
        },
        create: {
          companyId: balance.companyId,
          godownId: godown.id,
          variantId: variant.id,
          physical,
          damaged,
          reserved,
        },
        include: { godown: true, variant: true },
      });
      return formatBalanceRow(client, row);
    },

    async listBalances({ companyId, godown, sku }) {
      const client = db();
      const rows = await client.balance.findMany({
        where: {
          companyId,
          ...(godown ? { godown: { code: godown } } : {}),
          ...(sku ? { variant: { sku } } : {}),
        },
        include: { godown: true, variant: true },
        orderBy: [{ godown: { code: 'asc' } }, { variant: { sku: 'asc' } }],
      });
      if (rows.length === 0) return [];

      const [transferLines, purchaseLines] = await Promise.all([
        client.transferLine.findMany({
          where: {
            companyId,
            transfer: { companyId, status: 'IN_TRANSIT' },
          },
          include: { transfer: { select: { destinationId: true } } },
        }),
        client.purchaseLine.findMany({
          where: {
            companyId,
            purchaseOrder: { companyId, status: { in: ['OPEN', 'PARTIAL'] } },
          },
          include: {
            purchaseOrder: { select: { destinationId: true } },
            receiptLines: true,
          },
        }),
      ]);

      const inTransitMap = new Map();
      for (const l of transferLines) {
        const key = `${l.transfer.destinationId}:${l.variantId}`;
        const delta = toBig(l.shipped, 6) - toBig(l.received, 6) - toBig(l.lossApproved, 6);
        inTransitMap.set(key, (inTransitMap.get(key) ?? 0n) + delta);
      }

      const poPendingMap = new Map();
      for (const l of purchaseLines) {
        let done = 0n;
        for (const r of l.receiptLines) {
          done += toBig(r.accepted, 6) + toBig(r.rejected, 6);
        }
        const remaining = toBig(l.orderedQty, 6) - done;
        if (remaining > 0n) {
          const key = `${l.purchaseOrder.destinationId}:${l.variantId}`;
          poPendingMap.set(key, (poPendingMap.get(key) ?? 0n) + remaining);
        }
      }

      return rows.map((row) => {
        const physical = toBig(row.physical, 6);
        const damaged = toBig(row.damaged, 6);
        const sellable = physical - damaged;
        const key = `${row.godownId}:${row.variantId}`;
        const inTransitBig = inTransitMap.get(key) ?? 0n;
        const poPendingBig = poPendingMap.get(key) ?? 0n;
        return {
          companyId: row.companyId,
          godown: row.godown.code,
          sku: row.variant.sku,
          sellable: formatDecimal(sellable > 0n ? sellable : 0n, 6),
          reserved: decStr(row.reserved, 6),
          damaged: decStr(row.damaged, 6),
          inTransit: formatDecimal(inTransitBig > 0n ? inTransitBig : 0n, 6),
          poPending: formatDecimal(poPendingBig > 0n ? poPendingBig : 0n, 6),
        };
      });
    },

    async appendMovement(movement) {
      const client = db();
      const godown = await resolveGodown(client, movement.companyId, movement.godown);
      const variant = await resolveVariant(client, movement.companyId, movement.sku);
      const actorId = await getRequiredActorMembershipId(client, movement.companyId, movement.actorRef);
      const physicalDelta = formatDecimal(
        toBig(movement.sellableDelta ?? 0, 6) + toBig(movement.damagedDelta ?? 0, 6),
        6
      );

      const created = await client.movement.create({
        data: {
          id: randomUUID(),
          companyId: movement.companyId,
          godownId: godown.id,
          variantId: variant.id,
          physicalDelta,
          damagedDelta: decStr(movement.damagedDelta ?? 0, 6),
          reservedDelta: decStr(movement.reservedDelta ?? 0, 6),
          kind: movement.kind,
          sourceLineKey: movement.note ?? movement.kind,
          eventKey: movement.eventKey,
          legNumber: movement.legNumber ?? 1,
          occurredAt: new Date(movement.occurredAt),
          actorId,
        },
        include: { godown: true, variant: true, actor: { include: { user: true } } },
      });

      return {
        id: created.id,
        companyId: created.companyId,
        godown: created.godown.code,
        sku: created.variant.sku,
        eventKey: created.eventKey,
        legNumber: created.legNumber,
        kind: created.kind,
        actorRef: created.actor?.user?.authSubject ?? movement.actorRef,
        occurredAt: created.occurredAt.toISOString(),
        sellableDelta: formatDecimal(toBig(created.physicalDelta, 6) - toBig(created.damagedDelta, 6), 6),
        reservedDelta: decStr(created.reservedDelta, 6),
        damagedDelta: decStr(created.damagedDelta, 6),
        inTransitDelta: decStr(movement.inTransitDelta ?? 0, 6),
        poPendingDelta: decStr(movement.poPendingDelta ?? 0, 6),
        note: created.sourceLineKey,
      };
    },

    async listMovements({ companyId, godown, sku, limit }) {
      const client = db();
      const rows = await client.movement.findMany({
        where: {
          companyId,
          ...(godown ? { godown: { code: godown } } : {}),
          ...(sku ? { variant: { sku } } : {}),
        },
        include: { godown: true, variant: true, actor: { include: { user: true } } },
        orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
        ...(Number.isSafeInteger(limit) && limit > 0 ? { take: limit } : {}),
      });
      return rows.map((m) => ({
        id: m.id,
        companyId: m.companyId,
        godown: m.godown.code,
        sku: m.variant.sku,
        eventKey: m.eventKey,
        legNumber: m.legNumber,
        kind: m.kind,
        actorRef: m.actor?.user?.authSubject ?? null,
        occurredAt: m.occurredAt.toISOString(),
        sellableDelta: formatDecimal(toBig(m.physicalDelta, 6) - toBig(m.damagedDelta, 6), 6),
        reservedDelta: decStr(m.reservedDelta, 6),
        damagedDelta: decStr(m.damagedDelta, 6),
        inTransitDelta: '0.000000',
        poPendingDelta: '0.000000',
        note: m.sourceLineKey,
      }));
    },

    async savePurchaseOrder(po) {
      const client = db();
      const supplierCode = po.supplierCode ?? po.supplier ?? 'SUP-01';
      const orderedQty = po.ordered ?? po.qty ?? '0';
      const supplier = await resolveParty(client, po.companyId, supplierCode);
      const destination = await resolveGodown(client, po.companyId, po.godown);
      const variant = await resolveVariant(client, po.companyId, po.sku);

      const existing = await client.purchaseOrder.findUnique({
        where: { companyId_id: { companyId: po.companyId, id: po.id } },
        include: { lines: true },
      });

      let row;
      if (existing) {
        row = await client.purchaseOrder.update({
          where: { companyId_id: { companyId: po.companyId, id: po.id } },
          data: { status: po.status, version: { increment: 1 } },
          include: { supplier: true, destination: true, lines: { include: { variant: true } } },
        });
      } else {
        row = await client.purchaseOrder.create({
          data: {
            id: po.id,
            companyId: po.companyId,
            supplierId: supplier.id,
            destinationId: destination.id,
            number: po.number ?? po.id,
            expectedOn: new Date(po.expectedOn ?? Date.now()),
            status: po.status,
            lines: {
              create: {
                companyId: po.companyId,
                variantId: variant.id,
                orderedQty: decStr(orderedQty, 6),
                rate: decStr(po.rate ?? 0, 6),
                unit: po.unit ?? 'MT',
              },
            },
          },
          include: { supplier: true, destination: true, lines: { include: { variant: true } } },
        });
      }

      const line = row.lines[0];
      const orderedStr = line ? decStr(line.orderedQty, 6) : decStr(orderedQty, 6);
      return {
        ...po,
        id: row.id,
        companyId: row.companyId,
        supplierCode: row.supplier.code,
        supplier: row.supplier.code,
        godown: row.destination.code,
        sku: line?.variant?.sku ?? po.sku,
        qty: orderedStr,
        ordered: orderedStr,
        status: row.status,
        version: row.version,
      };
    },

    async getPurchaseOrder(companyId, poId) {
      const client = db();
      const row = await client.purchaseOrder.findUnique({
        where: { companyId_id: { companyId, id: poId } },
        include: {
          supplier: true,
          destination: true,
          lines: { include: { variant: true, receiptLines: true } },
        },
      });
      if (!row) return null;
      const line = row.lines[0];
      let receivedQtyBig = 0n;
      let damagedQtyBig = 0n;
      let rejectedQtyBig = 0n;
      for (const r of line?.receiptLines ?? []) {
        receivedQtyBig += toBig(r.accepted, 6);
        damagedQtyBig += toBig(r.damaged, 6);
        rejectedQtyBig += toBig(r.rejected, 6);
      }
      const orderedBig = line ? toBig(line.orderedQty, 6) : 0n;
      const pendingBig = orderedBig - receivedQtyBig;
      const orderedStr = formatDecimal(orderedBig, 6);
      const receivedStr = formatDecimal(receivedQtyBig, 6);
      const damagedStr = formatDecimal(damagedQtyBig, 6);
      const pendingStr = formatDecimal(pendingBig > 0n ? pendingBig : 0n, 6);
      return {
        id: row.id,
        companyId: row.companyId,
        supplierCode: row.supplier.code,
        supplier: row.supplier.code,
        godown: row.destination.code,
        sku: line?.variant?.sku ?? '',
        qty: orderedStr,
        ordered: orderedStr,
        received: receivedStr,
        damaged: damagedStr,
        pending: pendingStr,
        receivedQty: receivedStr,
        damagedQty: damagedStr,
        rejectedQty: formatDecimal(rejectedQtyBig, 6),
        status: row.status,
        version: row.version,
      };
    },

    async getReceipt(companyId, poId, supplierDoc) {
      const client = db();
      const row = await client.receipt.findFirst({
        where: { companyId, poId, supplierDoc },
        include: { lines: true },
      });
      if (!row) return null;
      const line = row.lines[0];
      return {
        id: row.id,
        companyId: row.companyId,
        poId: row.poId,
        supplierDoc: row.supplierDoc,
        acceptedQty: decStr(line?.accepted ?? 0, 6),
        damagedQty: decStr(line?.damaged ?? 0, 6),
        rejectedQty: decStr(line?.rejected ?? 0, 6),
        receivedAt: row.receivedAt.toISOString(),
      };
    },

    async saveReceipt(receipt) {
      const client = db();
      const po = await client.purchaseOrder.findUnique({
        where: { companyId_id: { companyId: receipt.companyId, id: receipt.poId } },
        include: { lines: true },
      });
      if (!po || po.lines.length === 0) {
        throw new Error(`Purchase order ${receipt.poId} not found`);
      }
      const receivedBy = await getRequiredActorMembershipId(
        client,
        receipt.companyId,
        receipt.actorRef ?? receipt.receivedBy
      );
      const created = await client.receipt.create({
        data: {
          id: receipt.id ?? randomUUID(),
          companyId: receipt.companyId,
          poId: receipt.poId,
          supplierDoc: receipt.supplierDoc,
          receivedBy,
          receivedAt: new Date(receipt.receivedAt ?? Date.now()),
          lines: {
            create: {
              companyId: receipt.companyId,
              purchaseLineId: po.lines[0].id,
              accepted: decStr(receipt.acceptedQty ?? receipt.accepted ?? 0, 6),
              damaged: decStr(receipt.damagedQty ?? receipt.damaged ?? 0, 6),
              rejected: decStr(receipt.rejectedQty ?? receipt.rejected ?? 0, 6),
            },
          },
        },
      });
      return { ...receipt, id: created.id };
    },

    async saveTransfer(trf) {
      const client = db();
      const source = await resolveGodown(client, trf.companyId, trf.sourceGodown);
      const destination = await resolveGodown(client, trf.companyId, trf.destinationGodown);
      const variant = await resolveVariant(client, trf.companyId, trf.sku);

      const existing = await client.transfer.findUnique({
        where: { companyId_id: { companyId: trf.companyId, id: trf.id } },
        include: { lines: true },
      });

      const dbStatus = mapTransferStatusToDb(trf.status);
      // migration 0002 enforces CHECK (shipped > 0), so DRAFT transfers store planned qty in shipped.
      const shippedValue = toBig(trf.shipped ?? 0, 6) > 0n
        ? decStr(trf.shipped, 6)
        : decStr(trf.qty, 6);
      if (existing) {
        const updated = await client.transfer.update({
          where: { companyId_id: { companyId: trf.companyId, id: trf.id } },
          data: { status: dbStatus, version: { increment: 1 } },
        });
        if (existing.lines[0]) {
          await client.transferLine.update({
            where: { companyId_id: { companyId: trf.companyId, id: existing.lines[0].id } },
            data: {
              shipped: shippedValue,
              received: decStr(trf.receivedQty ?? trf.received ?? 0, 6),
              lossApproved: decStr(trf.lossQty ?? trf.lossApproved ?? 0, 6),
            },
          });
        }
        return { ...trf, version: updated.version };
      }

      const created = await client.transfer.create({
        data: {
          id: trf.id,
          companyId: trf.companyId,
          sourceId: source.id,
          destinationId: destination.id,
          status: dbStatus,
          lines: {
            create: {
              companyId: trf.companyId,
              variantId: variant.id,
              shipped: shippedValue,
              received: decStr(trf.receivedQty ?? trf.received ?? 0, 6),
              lossApproved: decStr(trf.lossQty ?? trf.lossApproved ?? 0, 6),
            },
          },
        },
      });
      return { ...trf, version: created.version };
    },

    async getTransfer(companyId, transferId) {
      const client = db();
      const row = await client.transfer.findUnique({
        where: { companyId_id: { companyId, id: transferId } },
        include: { source: true, destination: true, lines: { include: { variant: true } } },
      });
      if (!row) return null;
      const status = mapTransferStatusFromDb(row.status);
      const line = row.lines[0];
      const lineQtyBig = line ? toBig(line.shipped, 6) : 0n;
      const receivedBig = line ? toBig(line.received, 6) : 0n;
      const lossBig = line ? toBig(line.lossApproved, 6) : 0n;
      const isDraft = status === 'CREATED';
      const shippedBig = isDraft ? 0n : lineQtyBig;
      const inTransitBig = isDraft ? 0n : lineQtyBig - receivedBig - lossBig;
      const qtyStr = formatDecimal(lineQtyBig, 6);
      const shippedStr = formatDecimal(shippedBig, 6);
      const receivedStr = formatDecimal(receivedBig, 6);
      const lossStr = formatDecimal(lossBig, 6);
      return {
        id: row.id,
        companyId: row.companyId,
        sourceGodown: row.source.code,
        destinationGodown: row.destination.code,
        sku: line?.variant?.sku ?? '',
        qty: qtyStr,
        shipped: shippedStr,
        received: receivedStr,
        receivedQty: receivedStr,
        damaged: '0.000000',
        lossApproved: lossStr,
        lossQty: lossStr,
        inTransit: formatDecimal(inTransitBig > 0n ? inTransitBig : 0n, 6),
        status,
        version: row.version,
      };
    },

    async saveCount(count) {
      const client = db();
      const godown = await resolveGodown(client, count.companyId, count.godown);
      const variant = await resolveVariant(client, count.companyId, count.sku);
      const countedBy = await getRequiredActorMembershipId(client, count.companyId, count.countedBy);

      const existing = await client.count.findUnique({
        where: { companyId_id: { companyId: count.companyId, id: count.id } },
      });

      const dbStatus = mapCountStatusToDb(count.status);
      if (existing) {
        const approvedBy = count.approvedBy
          ? await getRequiredActorMembershipId(client, count.companyId, count.approvedBy)
          : null;
        const updated = await client.count.update({
          where: { companyId_id: { companyId: count.companyId, id: count.id } },
          data: { status: dbStatus, approvedBy, version: { increment: 1 } },
        });
        return { ...count, version: updated.version };
      }

      const created = await client.count.create({
        data: {
          id: count.id,
          companyId: count.companyId,
          godownId: godown.id,
          cutoff: new Date(count.cutoff ?? Date.now()),
          countedBy,
          status: dbStatus,
          lines: {
            create: {
              companyId: count.companyId,
              variantId: variant.id,
              expected: decStr(count.expectedQty ?? count.systemSellable ?? 0, 6),
              counted: decStr(count.countedQty ?? 0, 6),
              reason: count.reason ?? count.note ?? 'cycle_count',
            },
          },
        },
      });
      return { ...count, version: created.version };
    },

    async getCount(companyId, countId) {
      const client = db();
      const row = await client.count.findUnique({
        where: { companyId_id: { companyId, id: countId } },
        include: {
          godown: true,
          counter: { include: { user: true } },
          approver: { include: { user: true } },
          lines: { include: { variant: true } },
        },
      });
      if (!row) return null;
      const line = row.lines[0];
      return {
        id: row.id,
        companyId: row.companyId,
        godown: row.godown.code,
        sku: line?.variant?.sku ?? '',
        expectedQty: line ? decStr(line.expected, 6) : '0.000000',
        systemSellable: line ? decStr(line.expected, 6) : '0.000000',
        countedQty: line ? decStr(line.counted, 6) : '0.000000',
        reason: line?.reason ?? 'cycle_count',
        note: line?.reason ?? 'cycle_count',
        countedBy: row.counter?.user?.authSubject ?? null,
        approvedBy: row.approver?.user?.authSubject ?? null,
        status: mapCountStatusFromDb(row.status),
        version: row.version,
      };
    },

    async getPrice(companyId, sku) {
      const client = db();
      const variant = await client.variant.findUnique({
        where: { companyId_sku: { companyId, sku } },
      });
      if (!variant) return null;
      const row = await client.price.findFirst({
        where: { companyId, variantId: variant.id, endsAt: null },
        orderBy: [{ version: 'desc' }, { startsAt: 'desc' }],
      });
      if (!row) return null;
      return {
        companyId,
        sku,
        rate: decStr(row.rate, 2),
        unit: row.unit,
        effectiveFrom: row.startsAt.toISOString(),
        version: row.version,
      };
    },

    async setPrice(price) {
      const client = db();
      const variant = await resolveVariant(client, price.companyId, price.sku, price.unit ?? 'MT');
      const priceList = await resolveDefaultPriceList(client, price.companyId);
      const latest = await client.price.findFirst({
        where: { companyId: price.companyId, variantId: variant.id },
        orderBy: [{ version: 'desc' }, { startsAt: 'desc' }],
      });
      const nextVersion = (latest?.version ?? 0) + 1;
      const now = new Date();
      await client.price.updateMany({
        where: { companyId: price.companyId, variantId: variant.id, endsAt: null },
        data: { endsAt: now },
      });
      const created = await client.price.create({
        data: {
          companyId: price.companyId,
          priceListId: priceList.id,
          variantId: variant.id,
          rate: decStr(price.rate, 6),
          unit: price.unit ?? variant.baseUnit,
          startsAt: new Date(price.effectiveFrom ?? now),
          version: nextVersion,
        },
      });
      return {
        companyId: price.companyId,
        sku: price.sku,
        rate: decStr(created.rate, 2),
        unit: created.unit,
        effectiveFrom: created.startsAt.toISOString(),
        version: created.version,
      };
    },

    async getDealerTerms(companyId, partyCode) {
      const client = db();
      const party = await client.party.findUnique({
        where: { companyId_code: { companyId, code: partyCode } },
      });
      if (!party) {
        return { companyId, partyCode, creditLimit: '0.00', creditDays: 0, overrideAllowed: false };
      }
      const row = await client.dealerTerm.findFirst({
        where: { companyId, partyId: party.id, effectiveTo: null },
        orderBy: { effectiveFrom: 'desc' },
      });
      if (!row) {
        return { companyId, partyCode, creditLimit: '0.00', creditDays: 0, overrideAllowed: false };
      }
      return {
        companyId,
        partyCode,
        creditLimit: decStr(row.limitInr, 2),
        creditDays: row.creditDays,
        overrideAllowed: false,
      };
    },

    async setDealerTerms(terms) {
      const client = db();
      const party = await resolveParty(client, terms.companyId, terms.partyCode);
      const priceList = await resolveDefaultPriceList(client, terms.companyId);
      const existing = await client.dealerTerm.findFirst({
        where: { companyId: terms.companyId, partyId: party.id, effectiveTo: null },
        orderBy: { effectiveFrom: 'desc' },
      });
      const row = existing
        ? await client.dealerTerm.update({
            where: { companyId_id: { companyId: terms.companyId, id: existing.id } },
            data: {
              limitInr: decStr(terms.creditLimit, 2),
              creditDays: terms.creditDays ?? existing.creditDays,
              version: { increment: 1 },
            },
          })
        : await client.dealerTerm.create({
            data: {
              companyId: terms.companyId,
              partyId: party.id,
              priceListId: priceList.id,
              limitInr: decStr(terms.creditLimit, 2),
              creditDays: terms.creditDays ?? 0,
              effectiveFrom: new Date(),
            },
          });
      return {
        companyId: terms.companyId,
        partyCode: terms.partyCode,
        creditLimit: decStr(row.limitInr, 2),
        creditDays: row.creditDays,
        overrideAllowed: false,
      };
    },

    async saveOrder(order) {
      const client = db();
      const party = await resolveParty(client, order.companyId, order.partyCode);
      const godown = await resolveGodown(client, order.companyId, order.godown ?? 'A');
      const submittedBy = await getRequiredActorMembershipId(client, order.companyId, order.createdBy);
      const orderInclude = {
        party: true,
        submitter: { include: { user: true } },
        lines: { include: { variant: true, reservations: { include: { godown: true } } } },
        decisions: { include: { reviewer: { include: { user: true } } } },
      };

      const existing = await client.order.findUnique({
        where: { companyId_id: { companyId: order.companyId, id: order.id } },
        include: orderInclude,
      });

      if (!existing) {
        const lineCreates = [];
        for (let idx = 0; idx < (order.lines ?? []).length; idx += 1) {
          const l = order.lines[idx];
          const variant = await resolveVariant(client, order.companyId, l.sku);
          lineCreates.push({
            id: l.id ?? randomUUID(),
            companyId: order.companyId,
            position: idx + 1,
            variantId: variant.id,
            orderedQty: decStr(l.qty, 6),
            approvedQty: decStr(l.shippedQty ?? l.fulfilledQty ?? 0, 6),
            cancelledQty: decStr(l.cancelledQty ?? 0, 6),
            unit: l.unit ?? 'MT',
            rateSnapshot: decStr(l.unitRate ?? l.rateSnapshot ?? 0, 6),
            priceRef: l.priceVersion ? `v${l.priceVersion}` : 'DEFAULT',
          });
        }
        const created = await client.order.create({
          data: {
            id: order.id,
            companyId: order.companyId,
            partyId: party.id,
            number: order.number ?? order.id,
            submittedBy,
            channel: 'OFFICE',
            shipToSnapshot: {
              godown: godown.code,
              ...(typeof order.shipToAddress === 'string' && order.shipToAddress.trim()
                ? { address: order.shipToAddress.trim() }
                : {}),
            },
            requestedDate:
              typeof order.requestedDate === 'string' &&
              order.requestedDate.trim() &&
              !Number.isNaN(Date.parse(order.requestedDate.trim()))
                ? new Date(order.requestedDate.trim())
                : new Date(),
            freightPayer:
              typeof order.freightPayer === 'string' && order.freightPayer.trim()
                ? order.freightPayer.trim()
                : 'BUYER',
            status: order.status,
            lines: { create: lineCreates },
          },
          include: orderInclude,
        });
        return mapOrderRow(created);
      }

      await client.order.update({
        where: { companyId_id: { companyId: order.companyId, id: order.id } },
        data: {
          status: order.status,
          ...(order.status === 'APPROVED' ? { approvedAt: new Date() } : {}),
          version: { increment: 1 },
        },
      });

      for (const l of order.lines ?? []) {
        if (l.id) {
          await client.orderLine.updateMany({
            where: { companyId: order.companyId, id: l.id, orderId: order.id },
            data: {
              approvedQty: decStr(l.shippedQty ?? l.fulfilledQty ?? 0, 6),
              cancelledQty: decStr(l.cancelledQty ?? 0, 6),
            },
          });
        }
      }

      for (const r of order.reservations ?? []) {
        const line = existing.lines.find((el) => el.variant.sku === r.sku) ?? existing.lines[0];
        if (!line) continue;
        const existingRes = line.reservations.find((er) => er.id === r.id);
        if (!existingRes) {
          await client.reservation.create({
            data: {
              id: r.id ?? randomUUID(),
              companyId: order.companyId,
              orderLineId: line.id,
              godownId: godown.id,
              allocated: decStr(r.qty, 6),
            },
          });
        }
      }

      // Sync Reservation consumed/released from line shippedQty/cancelledQty.
      for (const l of order.lines ?? []) {
        const existingLine = existing.lines.find((el) => (l.id && el.id === l.id) || el.variant.sku === l.sku);
        if (!existingLine || existingLine.reservations.length === 0) continue;
        let shippedLeft = toBig(l.shippedQty ?? l.fulfilledQty ?? 0, 6);
        let cancelledLeft = toBig(l.cancelledQty ?? 0, 6);
        for (const er of existingLine.reservations) {
          const explicitInactive = (order.reservations ?? []).some((r) => r.id === er.id && r.active === false);
          const allocatedBig = toBig(er.allocated, 6);
          const prevConsumed = toBig(er.consumed, 6);
          const prevReleased = toBig(er.released, 6);
          const maxConsumed = allocatedBig - prevReleased;
          let nextConsumed = shippedLeft < maxConsumed ? shippedLeft : maxConsumed;
          if (nextConsumed < prevConsumed) nextConsumed = prevConsumed;
          shippedLeft -= nextConsumed > shippedLeft ? shippedLeft : nextConsumed;
          const maxReleased = allocatedBig - nextConsumed;
          let nextReleased = explicitInactive
            ? maxReleased
            : (cancelledLeft < maxReleased ? cancelledLeft : maxReleased);
          if (nextReleased < prevReleased) nextReleased = prevReleased;
          if (nextReleased > maxReleased) nextReleased = maxReleased;
          cancelledLeft -= nextReleased > cancelledLeft ? cancelledLeft : nextReleased;
          if (nextConsumed !== prevConsumed || nextReleased !== prevReleased) {
            await client.reservation.update({
              where: { companyId_id: { companyId: order.companyId, id: er.id } },
              data: {
                consumed: formatDecimal(nextConsumed, 6),
                released: formatDecimal(nextReleased, 6),
                version: { increment: 1 },
              },
            });
          }
        }
      }

      for (const d of order.decisions ?? []) {
        const exists = existing.decisions.some((ed) => ed.id === d.id);
        const decidedAtRaw = d.decidedAt ?? d.at;
        const alreadyRecorded = !d.id && existing.decisions.some(
          (ed) =>
            ed.outcome === (d.outcome ?? d.action) &&
            ed.decidedAt.toISOString() === (decidedAtRaw ? new Date(decidedAtRaw).toISOString() : '')
        );
        if (!exists && !alreadyRecorded) {
          const reviewerId = await getRequiredActorMembershipId(
            client,
            order.companyId,
            d.decidedBy ?? d.actorRef
          );
          await client.decision.create({
            data: {
              id: d.id ?? randomUUID(),
              companyId: order.companyId,
              orderId: order.id,
              revision: existing.revision,
              kind: 'CREDIT',
              outcome: d.outcome ?? d.action ?? 'RECORDED',
              reviewerId,
              reason: d.reason ?? '',
              decidedAt: new Date(decidedAtRaw ?? Date.now()),
            },
          });
        }
      }

      const reloaded = await client.order.findUnique({
        where: { companyId_id: { companyId: order.companyId, id: order.id } },
        include: orderInclude,
      });
      return mapOrderRow(reloaded);
    },

    async getOrder(companyId, orderId) {
      const client = db();
      const row = await client.order.findUnique({
        where: { companyId_id: { companyId, id: orderId } },
        include: {
          party: true,
          submitter: { include: { user: true } },
          lines: { include: { variant: true, reservations: { include: { godown: true } } } },
          decisions: { include: { reviewer: { include: { user: true } } } },
        },
      });
      return row ? mapOrderRow(row) : null;
    },

    async listOrders({ companyId, partyCode, status }) {
      const client = db();
      const rows = await client.order.findMany({
        where: {
          companyId,
          ...(partyCode ? { party: { code: partyCode } } : {}),
          ...(status ? { status } : {}),
        },
        include: {
          party: true,
          submitter: { include: { user: true } },
          lines: { include: { variant: true, reservations: { include: { godown: true } } } },
          decisions: { include: { reviewer: { include: { user: true } } } },
        },
        orderBy: { createdAt: 'desc' },
      });
      return rows.map(mapOrderRow);
    },

    async getIdempotency(companyId, actorRef, operation, commandKey) {
      const client = db();
      const row = await client.commandResult.findUnique({
        where: {
          companyId_actorRef_operation_commandKey: { companyId, actorRef, operation, commandKey },
        },
      });
      if (!row) return null;
      return {
        digest: row.requestDigest,
        status: row.responseCode,
        body: row.responseBody,
      };
    },

    async saveIdempotency(companyId, actorRef, operation, commandKey, { digest, status, body }) {
      const client = db();
      await client.commandResult.upsert({
        where: {
          companyId_actorRef_operation_commandKey: { companyId, actorRef, operation, commandKey },
        },
        update: {},
        create: {
          companyId,
          actorRef,
          operation,
          commandKey,
          requestDigest: digest,
          responseCode: status,
          responseBody: body,
        },
      });
    },
  };
}
