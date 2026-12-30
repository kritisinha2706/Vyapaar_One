import { parseDecimal } from '@vyapaar/domain';
import { AppError } from '../middleware/errorHandler.js';
import { QTY_SCALE, fmtQty, parseQty, requireText } from './validation.js';

function decorateBalance(balance) {
  const sellable = parseDecimal(balance.sellable, QTY_SCALE);
  const reserved = parseDecimal(balance.reserved, QTY_SCALE);
  return {
    godown: balance.godown,
    sku: balance.sku,
    sellable: fmtQty(sellable),
    reserved: fmtQty(reserved),
    available: fmtQty(sellable - reserved),
    damaged: fmtQty(parseDecimal(balance.damaged, QTY_SCALE)),
    inTransit: fmtQty(parseDecimal(balance.inTransit, QTY_SCALE)),
    poPending: fmtQty(parseDecimal(balance.poPending ?? '0', QTY_SCALE)),
  };
}

async function applyDeltas(opsRepo, {
  companyId,
  godown,
  sku,
  eventKey,
  legNumber = 1,
  kind,
  actorRef,
  occurredAt,
  sellableDelta = 0n,
  reservedDelta = 0n,
  damagedDelta = 0n,
  inTransitDelta = 0n,
  poPendingDelta = 0n,
  note = null,
}) {
  const current = await opsRepo.getBalance(companyId, godown, sku);
  const next = {
    companyId,
    godown,
    sku,
    sellable: fmtQty(parseDecimal(current.sellable, QTY_SCALE) + sellableDelta),
    reserved: fmtQty(parseDecimal(current.reserved, QTY_SCALE) + reservedDelta),
    damaged: fmtQty(parseDecimal(current.damaged, QTY_SCALE) + damagedDelta),
    inTransit: fmtQty(parseDecimal(current.inTransit, QTY_SCALE) + inTransitDelta),
    poPending: fmtQty(parseDecimal(current.poPending ?? '0', QTY_SCALE) + poPendingDelta),
  };

  await opsRepo.setBalance(next);
  const movement = await opsRepo.appendMovement({
    companyId,
    godown,
    sku,
    eventKey,
    legNumber,
    kind,
    actorRef,
    occurredAt,
    sellableDelta: fmtQty(sellableDelta),
    reservedDelta: fmtQty(reservedDelta),
    damagedDelta: fmtQty(damagedDelta),
    inTransitDelta: fmtQty(inTransitDelta),
    poPendingDelta: fmtQty(poPendingDelta),
    note,
  });

  return { balance: decorateBalance(next), movement };
}

export function createInventoryService({ opsRepo, clock = () => new Date() }) {
  const nowIso = () => clock().toISOString();

  return {
    async listBalances({ companyId, godown, sku }) {
      const balances = await opsRepo.listBalances({ companyId, godown, sku });
      const items = balances.map(decorateBalance);
      return { items };
    },

    async listMovements({ companyId, godown, sku }) {
      const items = await opsRepo.listMovements({ companyId, godown, sku });
      return { items };
    },

    async recordOpening({ companyId, godown, sku, sellable, damaged = '0', reserved = '0', inTransit = '0', actorRef }) {
      const g = requireText(godown, 'godown');
      const s = requireText(sku, 'sku');
      const sellQty = parseQty(sellable, 'sellable', { allowZero: true });
      const dmgQty = parseQty(damaged, 'damaged', { allowZero: true });
      const resQty = parseQty(reserved, 'reserved', { allowZero: true });
      const trnQty = parseQty(inTransit, 'inTransit', { allowZero: true });

      return opsRepo.withCompanyLock(companyId, async () => {
        const eventKey = opsRepo.nextId('opening');
        const { balance, movement } = await applyDeltas(opsRepo, {
          companyId,
          godown: g,
          sku: s,
          eventKey,
          legNumber: 1,
          kind: 'OPENING',
          actorRef,
          occurredAt: nowIso(),
          sellableDelta: sellQty,
          damagedDelta: dmgQty,
          reservedDelta: resQty,
          inTransitDelta: trnQty,
        });
        return { balance, movement };
      });
    },

    async recordDamage({ companyId, godown, sku, qty, note = null, actorRef }) {
      const g = requireText(godown, 'godown');
      const s = requireText(sku, 'sku');
      const amount = parseQty(qty, 'qty');

      return opsRepo.withCompanyLock(companyId, async () => {
        const current = await opsRepo.getBalance(companyId, g, s);
        const available = parseDecimal(current.sellable, QTY_SCALE) - parseDecimal(current.reserved, QTY_SCALE);
        if (available < amount) {
          throw new AppError(409, 'INSUFFICIENT_STOCK', 'Insufficient available stock to mark damaged.');
        }
        const eventKey = opsRepo.nextId('damage');
        const { balance, movement } = await applyDeltas(opsRepo, {
          companyId,
          godown: g,
          sku: s,
          eventKey,
          legNumber: 1,
          kind: 'DAMAGE',
          actorRef,
          occurredAt: nowIso(),
          sellableDelta: -amount,
          damagedDelta: amount,
          note,
        });
        return { balance, movement };
      });
    },

    async disposeDamage({ companyId, godown, sku, qty, note = null, actorRef }) {
      const g = requireText(godown, 'godown');
      const s = requireText(sku, 'sku');
      const amount = parseQty(qty, 'qty');

      return opsRepo.withCompanyLock(companyId, async () => {
        const current = await opsRepo.getBalance(companyId, g, s);
        const damaged = parseDecimal(current.damaged, QTY_SCALE);
        if (damaged < amount) {
          throw new AppError(409, 'INSUFFICIENT_DAMAGED', 'Insufficient damaged stock to dispose.');
        }
        const eventKey = opsRepo.nextId('dispose');
        const { balance, movement } = await applyDeltas(opsRepo, {
          companyId,
          godown: g,
          sku: s,
          eventKey,
          legNumber: 1,
          kind: 'DAMAGE_DISPOSAL',
          actorRef,
          occurredAt: nowIso(),
          damagedDelta: -amount,
          note,
        });
        return { balance, movement };
      });
    },

    async rebuildCheck({ companyId }) {
      return opsRepo.withCompanyLock(companyId, async () => {
        const movs = await opsRepo.listMovements({ companyId });
        const rebuilt = new Map();

        for (const m of movs) {
          const key = `${m.godown}\0${m.sku}`;
          const cur = rebuilt.get(key) ?? {
            godown: m.godown,
            sku: m.sku,
            sellable: 0n,
            reserved: 0n,
            damaged: 0n,
            inTransit: 0n,
            poPending: 0n,
          };
          cur.sellable += parseDecimal(m.sellableDelta ?? '0', QTY_SCALE);
          cur.reserved += parseDecimal(m.reservedDelta ?? '0', QTY_SCALE);
          cur.damaged += parseDecimal(m.damagedDelta ?? '0', QTY_SCALE);
          cur.inTransit += parseDecimal(m.inTransitDelta ?? '0', QTY_SCALE);
          cur.poPending += parseDecimal(m.poPendingDelta ?? '0', QTY_SCALE);
          rebuilt.set(key, cur);
        }

        const stored = await opsRepo.listBalances({ companyId });
        const storedMap = new Map(stored.map((b) => [`${b.godown}\0${b.sku}`, b]));
        const allKeys = new Set([...rebuilt.keys(), ...storedMap.keys()]);
        const mismatches = [];

        for (const key of allKeys) {
          const expected = rebuilt.get(key) ?? {
            godown: key.split('\0')[0],
            sku: key.split('\0')[1],
            sellable: 0n,
            reserved: 0n,
            damaged: 0n,
            inTransit: 0n,
            poPending: 0n,
          };
          const actualRaw = storedMap.get(key);
          const actual = actualRaw
            ? {
                sellable: parseDecimal(actualRaw.sellable, QTY_SCALE),
                reserved: parseDecimal(actualRaw.reserved, QTY_SCALE),
                damaged: parseDecimal(actualRaw.damaged, QTY_SCALE),
                inTransit: parseDecimal(actualRaw.inTransit, QTY_SCALE),
                poPending: parseDecimal(actualRaw.poPending ?? '0', QTY_SCALE),
              }
            : { sellable: 0n, reserved: 0n, damaged: 0n, inTransit: 0n, poPending: 0n };

          if (
            expected.sellable !== actual.sellable ||
            expected.reserved !== actual.reserved ||
            expected.damaged !== actual.damaged ||
            expected.inTransit !== actual.inTransit ||
            expected.poPending !== actual.poPending
          ) {
            mismatches.push({
              godown: expected.godown,
              sku: expected.sku,
              expected: {
                sellable: fmtQty(expected.sellable),
                reserved: fmtQty(expected.reserved),
                damaged: fmtQty(expected.damaged),
                inTransit: fmtQty(expected.inTransit),
                poPending: fmtQty(expected.poPending),
              },
              actual: {
                sellable: fmtQty(actual.sellable),
                reserved: fmtQty(actual.reserved),
                damaged: fmtQty(actual.damaged),
                inTransit: fmtQty(actual.inTransit),
                poPending: fmtQty(actual.poPending),
              },
            });
          }
        }

        return {
          ok: mismatches.length === 0,
          checked: allKeys.size,
          mismatches,
        };
      });
    },

    async createPurchaseOrder({ companyId, godown, sku, orderedQty, supplier = null, actorRef }) {
      const g = requireText(godown, 'godown');
      const s = requireText(sku, 'sku');
      const ordered = parseQty(orderedQty, 'orderedQty');

      return opsRepo.withCompanyLock(companyId, async () => {
        const id = opsRepo.nextId('po');
        const po = {
          id,
          companyId,
          godown: g,
          sku: s,
          supplier,
          ordered: fmtQty(ordered),
          received: '0',
          damaged: '0',
          pending: fmtQty(ordered),
          status: 'OPEN',
          createdBy: actorRef,
          createdAt: nowIso(),
        };
        await opsRepo.savePurchaseOrder(po);

        await applyDeltas(opsRepo, {
          companyId,
          godown: g,
          sku: s,
          eventKey: id,
          legNumber: 1,
          kind: 'PO_ORDERED',
          actorRef,
          occurredAt: nowIso(),
          poPendingDelta: ordered,
        });

        return { purchaseOrder: po };
      });
    },

    async receivePurchaseOrder({ companyId, poId, supplierDoc, acceptedQty, damagedQty = '0', actorRef }) {
      const doc = requireText(supplierDoc, 'supplierDoc');
      const accepted = parseQty(acceptedQty, 'acceptedQty');
      const damaged = parseQty(damagedQty, 'damagedQty', { allowZero: true });

      if (damaged > accepted) {
        throw new AppError(400, 'INVALID_INPUT', 'damagedQty cannot exceed acceptedQty.');
      }

      return opsRepo.withCompanyLock(companyId, async () => {
        const po = await opsRepo.getPurchaseOrder(companyId, poId);
        if (!po) {
          throw new AppError(404, 'NOT_FOUND', 'Purchase order not found.');
        }

        const dup = await opsRepo.getReceipt(companyId, poId, doc);
        if (dup) {
          throw new AppError(409, 'DUPLICATE_RECEIPT', `Receipt document '${doc}' already recorded for this PO.`);
        }

        const ordered = parseDecimal(po.ordered, QTY_SCALE);
        const alreadyReceived = parseDecimal(po.received, QTY_SCALE);
        const alreadyDamaged = parseDecimal(po.damaged, QTY_SCALE);

        if (alreadyReceived + accepted > ordered) {
          throw new AppError(409, 'OVER_RECEIPT', 'Accepted quantity exceeds remaining PO quantity.');
        }

        const sellableDelta = accepted - damaged;
        const nextReceived = alreadyReceived + accepted;
        const nextDamaged = alreadyDamaged + damaged;
        const nextPending = ordered - nextReceived;

        const eventKey = opsRepo.nextId('grn');
        const { balance, movement } = await applyDeltas(opsRepo, {
          companyId,
          godown: po.godown,
          sku: po.sku,
          eventKey,
          legNumber: 1,
          kind: 'PO_RECEIPT',
          actorRef,
          occurredAt: nowIso(),
          sellableDelta,
          damagedDelta: damaged,
          poPendingDelta: -accepted,
          note: doc,
        });

        const updatedPo = await opsRepo.savePurchaseOrder({
          ...po,
          received: fmtQty(nextReceived),
          damaged: fmtQty(nextDamaged),
          pending: fmtQty(nextPending),
          status: nextPending === 0n ? 'CLOSED' : 'PARTIAL',
        });

        const receipt = await opsRepo.saveReceipt({
          id: eventKey,
          companyId,
          poId,
          supplierDoc: doc,
          accepted: fmtQty(accepted),
          damaged: fmtQty(damaged),
          sellable: fmtQty(sellableDelta),
          receivedBy: actorRef,
          receivedAt: nowIso(),
        });

        return { purchaseOrder: updatedPo, receipt, balance, movement };
      });
    },

    async createTransfer({ companyId, sourceGodown, destinationGodown, sku, qty, actorRef }) {
      const src = requireText(sourceGodown, 'sourceGodown');
      const dst = requireText(destinationGodown, 'destinationGodown');
      const s = requireText(sku, 'sku');
      const amount = parseQty(qty, 'qty');

      if (src === dst) {
        throw new AppError(400, 'INVALID_INPUT', 'Source and destination godowns must be different.');
      }

      return opsRepo.withCompanyLock(companyId, async () => {
        const id = opsRepo.nextId('trf');
        const transfer = await opsRepo.saveTransfer({
          id,
          companyId,
          sourceGodown: src,
          destinationGodown: dst,
          sku: s,
          qty: fmtQty(amount),
          shipped: '0',
          received: '0',
          damaged: '0',
          lossApproved: '0',
          inTransit: '0',
          status: 'CREATED',
          createdBy: actorRef,
          createdAt: nowIso(),
        });
        return { transfer };
      });
    },

    async shipTransfer({ companyId, transferId, qty, actorRef }) {
      return opsRepo.withCompanyLock(companyId, async () => {
        const trf = await opsRepo.getTransfer(companyId, transferId);
        if (!trf) {
          throw new AppError(404, 'NOT_FOUND', 'Transfer not found.');
        }

        const planned = parseDecimal(trf.qty, QTY_SCALE);
        const alreadyShipped = parseDecimal(trf.shipped, QTY_SCALE);
        const amount = qty !== undefined ? parseQty(qty, 'qty') : planned - alreadyShipped;

        if (amount <= 0n || alreadyShipped + amount > planned) {
          throw new AppError(409, 'INVALID_TRANSFER_QTY', 'Ship quantity exceeds remaining transfer quantity.');
        }

        const srcBal = await opsRepo.getBalance(companyId, trf.sourceGodown, trf.sku);
        const srcAvail = parseDecimal(srcBal.sellable, QTY_SCALE) - parseDecimal(srcBal.reserved, QTY_SCALE);
        if (srcAvail < amount) {
          throw new AppError(409, 'INSUFFICIENT_STOCK', 'Insufficient available stock in source godown.');
        }

        const eventKey = opsRepo.nextId('trf-ship');
        const occurredAt = nowIso();

        const srcResult = await applyDeltas(opsRepo, {
          companyId,
          godown: trf.sourceGodown,
          sku: trf.sku,
          eventKey,
          legNumber: 1,
          kind: 'TRANSFER_SHIP_OUT',
          actorRef,
          occurredAt,
          sellableDelta: -amount,
        });

        const dstResult = await applyDeltas(opsRepo, {
          companyId,
          godown: trf.destinationGodown,
          sku: trf.sku,
          eventKey,
          legNumber: 2,
          kind: 'TRANSFER_IN_TRANSIT',
          actorRef,
          occurredAt,
          inTransitDelta: amount,
        });

        const nextShipped = alreadyShipped + amount;
        const nextInTransit = parseDecimal(trf.inTransit, QTY_SCALE) + amount;
        const updated = await opsRepo.saveTransfer({
          ...trf,
          shipped: fmtQty(nextShipped),
          inTransit: fmtQty(nextInTransit),
          status: 'IN_TRANSIT',
        });

        return {
          transfer: updated,
          sourceBalance: srcResult.balance,
          destinationBalance: dstResult.balance,
        };
      });
    },

    async receiveTransfer({ companyId, transferId, receivedQty, damagedQty = '0', lossApprovedQty = '0', actorRef }) {
      const received = parseQty(receivedQty, 'receivedQty', { allowZero: true });
      const damaged = parseQty(damagedQty, 'damagedQty', { allowZero: true });
      const lossApproved = parseQty(lossApprovedQty, 'lossApprovedQty', { allowZero: true });

      if (damaged > received) {
        throw new AppError(400, 'INVALID_INPUT', 'damagedQty cannot exceed receivedQty.');
      }

      return opsRepo.withCompanyLock(companyId, async () => {
        const trf = await opsRepo.getTransfer(companyId, transferId);
        if (!trf) {
          throw new AppError(404, 'NOT_FOUND', 'Transfer not found.');
        }

        const shipped = parseDecimal(trf.shipped, QTY_SCALE);
        const alreadyReceived = parseDecimal(trf.received, QTY_SCALE);
        const alreadyDamaged = parseDecimal(trf.damaged, QTY_SCALE);
        const alreadyLoss = parseDecimal(trf.lossApproved, QTY_SCALE);

        if (alreadyReceived + received + alreadyLoss + lossApproved > shipped) {
          throw new AppError(409, 'OVER_RECEIPT', 'Received plus lossApproved cannot exceed shipped quantity.');
        }

        const sellableDelta = received - damaged;
        const transitClear = received + lossApproved;
        const eventKey = opsRepo.nextId('trf-rcv');

        const { balance, movement } = await applyDeltas(opsRepo, {
          companyId,
          godown: trf.destinationGodown,
          sku: trf.sku,
          eventKey,
          legNumber: 1,
          kind: 'TRANSFER_RECEIVE',
          actorRef,
          occurredAt: nowIso(),
          sellableDelta,
          damagedDelta: damaged,
          inTransitDelta: -transitClear,
        });

        const nextReceived = alreadyReceived + received;
        const nextDamaged = alreadyDamaged + damaged;
        const nextLoss = alreadyLoss + lossApproved;
        const nextInTransit = shipped - nextReceived - nextLoss;

        const updated = await opsRepo.saveTransfer({
          ...trf,
          received: fmtQty(nextReceived),
          damaged: fmtQty(nextDamaged),
          lossApproved: fmtQty(nextLoss),
          inTransit: fmtQty(nextInTransit),
          status: nextInTransit === 0n ? 'RECEIVED' : 'PARTIALLY_RECEIVED',
        });

        return { transfer: updated, destinationBalance: balance, movement };
      });
    },

    async createCount({ companyId, godown, sku, countedQty, note = null, actorRef }) {
      const g = requireText(godown, 'godown');
      const s = requireText(sku, 'sku');
      const counted = parseQty(countedQty, 'countedQty', { allowZero: true });

      return opsRepo.withCompanyLock(companyId, async () => {
        const current = await opsRepo.getBalance(companyId, g, s);
        const id = opsRepo.nextId('cnt');
        const count = await opsRepo.saveCount({
          id,
          companyId,
          godown: g,
          sku: s,
          systemSellable: current.sellable,
          countedQty: fmtQty(counted),
          note,
          status: 'PENDING',
          countedBy: actorRef,
          approvedBy: null,
          createdAt: nowIso(),
          approvedAt: null,
        });
        return { count };
      });
    },

    async approveCount({ companyId, countId, actorRef }) {
      return opsRepo.withCompanyLock(companyId, async () => {
        const count = await opsRepo.getCount(companyId, countId);
        if (!count) {
          throw new AppError(404, 'NOT_FOUND', 'Stock count not found.');
        }
        if (count.status !== 'PENDING') {
          throw new AppError(409, 'INVALID_STATE', 'Stock count is already processed.');
        }
        if (count.countedBy === actorRef) {
          throw new AppError(403, 'SELF_APPROVAL_FORBIDDEN', 'A different user must approve this stock count.');
        }

        const current = await opsRepo.getBalance(companyId, count.godown, count.sku);
        const delta = parseDecimal(count.countedQty, QTY_SCALE) - parseDecimal(current.sellable, QTY_SCALE);
        const eventKey = opsRepo.nextId('cnt-adj');

        let balance = decorateBalance(current);
        let movement = null;
        if (delta !== 0n) {
          const applied = await applyDeltas(opsRepo, {
            companyId,
            godown: count.godown,
            sku: count.sku,
            eventKey,
            legNumber: 1,
            kind: 'COUNT_ADJUSTMENT',
            actorRef,
            occurredAt: nowIso(),
            sellableDelta: delta,
            note: count.note,
          });
          balance = applied.balance;
          movement = applied.movement;
        }

        const updated = await opsRepo.saveCount({
          ...count,
          status: 'APPROVED',
          approvedBy: actorRef,
          approvedAt: nowIso(),
        });

        return { count: updated, balance, movement };
      });
    },
  };
}
