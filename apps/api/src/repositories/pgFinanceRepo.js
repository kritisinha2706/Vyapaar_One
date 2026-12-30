import { randomUUID } from 'node:crypto';
import { formatDecimal } from '@vyapaar/domain';
import { AppError } from '../middleware/errorHandler.js';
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

const INVOICE_STATE_TO_DB = {
  DRAFT: 'draft',
  ISSUED: 'issued',
  POSTED: 'posted',
  PAID: 'posted',
  PARTIAL: 'issued',
  VOID: 'void',
  CANCELLED: 'cancelled',
};
const INVOICE_STATE_FROM_DB = {
  draft: 'DRAFT',
  issued: 'ISSUED',
  posted: 'POSTED',
  void: 'VOID',
  cancelled: 'CANCELLED',
};
function mapInvoiceStateToDb(status) {
  if (!status) return 'issued';
  return INVOICE_STATE_TO_DB[status] ?? INVOICE_STATE_TO_DB[String(status).toUpperCase()] ?? String(status).toLowerCase();
}
function mapInvoiceStateFromDb(state) {
  return INVOICE_STATE_FROM_DB[state] ?? String(state).toUpperCase();
}

const TRIP_INCLUDE = {
  godown: true,
  confirmer: { include: { user: true } },
  dispatchLines: {
    include: {
      reservation: { include: { orderLine: { include: { variant: true } } } },
      invoiceLinks: true,
      deliveryLines: true,
    },
  },
};

function mapTripRow(row) {
  const grossKg = row.grossKg !== null && row.grossKg !== undefined ? decStr(row.grossKg, 6) : null;
  const tareKg = row.tareKg !== null && row.tareKg !== undefined ? decStr(row.tareKg, 6) : null;
  const netKg = grossKg !== null && tareKg !== null
    ? formatDecimal(toBig(row.grossKg, 6) - toBig(row.tareKg, 6), 6)
    : null;
  return {
    id: row.id,
    companyId: row.companyId,
    godown: row.godown?.code ?? 'A',
    vehicle: row.vehicleNo,
    vehicleNo: row.vehicleNo,
    grossKg,
    tareKg,
    netKg,
    driverRef: row.driverRef ?? null,
    status: row.status,
    dispatchedAt: row.dispatchedAt.toISOString(),
    confirmedBy: row.confirmer?.user?.authSubject ?? null,
    dispatchedBy: row.confirmer?.user?.authSubject ?? null,
    version: row.version,
    dispatchLines: (row.dispatchLines ?? []).map((dl) => {
      let linkedQtyBig = 0n;
      for (const l of dl.invoiceLinks ?? []) {
        linkedQtyBig += toBig(l.allocatedQty, 6);
      }
      let acceptedQtyBig = 0n;
      let disputedQtyBig = 0n;
      for (const del of dl.deliveryLines ?? []) {
        acceptedQtyBig += toBig(del.accepted, 6);
        disputedQtyBig += toBig(del.disputed, 6);
      }
      const linkedStr = formatDecimal(linkedQtyBig, 6);
      return {
        id: dl.id,
        orderId: dl.reservation?.orderLine?.orderId ?? null,
        godown: row.godown?.code ?? 'A',
        sku: dl.reservation?.orderLine?.variant?.sku ?? '',
        qty: decStr(dl.qtyBase, 6),
        measuredKg: dl.measuredKg !== null ? decStr(dl.measuredKg, 6) : null,
        unit: dl.unit,
        linkedQty: linkedStr,
        invoicedQty: linkedStr,
        acceptedQty: formatDecimal(acceptedQtyBig, 6),
        disputedQty: formatDecimal(disputedQtyBig, 6),
      };
    }),
    proofs: [],
  };
}

function mapDeliveryRow(row) {
  return {
    id: row.id,
    companyId: row.companyId,
    tripId: row.tripId,
    recipientRef: row.recipientRef,
    confirmedAt: row.confirmedAt.toISOString(),
    lines: (row.lines ?? []).map((l) => ({
      dispatchLineId: l.dispatchLineId,
      acceptedQty: decStr(l.accepted, 6),
      disputedQty: decStr(l.disputed, 6),
      reason: l.reason ?? null,
    })),
  };
}

function mapInvoiceRow(row) {
  let allocatedBig = 0n;
  for (const p of row.paymentAllocations ?? []) {
    allocatedBig += toBig(p.amount, 2);
  }
  const links = [];
  for (const line of row.lines ?? []) {
    for (const lnk of line.links ?? []) {
      links.push({
        id: lnk.id,
        invoiceLineId: lnk.invoiceLineId,
        dispatchLineId: lnk.dispatchLineId,
        qty: decStr(lnk.allocatedQty, 6),
      });
    }
  }
  const totalBig = toBig(row.total, 2);
  const outstandingBig = totalBig - allocatedBig;
  let status = mapInvoiceStateFromDb(row.state);
  if (row.state === 'issued' || row.state === 'posted') {
    if (totalBig > 0n && allocatedBig >= totalBig) {
      status = 'PAID';
    } else if (allocatedBig > 0n && allocatedBig < totalBig) {
      status = 'PARTIAL';
    }
  }
  return {
    id: row.id,
    companyId: row.companyId,
    partyCode: row.party.code,
    number: row.number,
    invoiceNo: row.number,
    totalAmount: decStr(row.total, 2),
    allocatedAmount: formatDecimal(allocatedBig, 2),
    outstandingAmount: formatDecimal(outstandingBig > 0n ? outstandingBig : 0n, 2),
    status,
    issuedOn: row.issuedOn.toISOString().slice(0, 10),
    dueOn: row.dueOn ? row.dueOn.toISOString().slice(0, 10) : null,
    version: row.version,
    lines: (row.lines ?? []).map((l) => ({
      id: l.id,
      sku: l.variant.sku,
      qty: decStr(l.quantity, 6),
      unit: l.unit,
      rate: decStr(l.rate, 6),
      amount: decStr(l.amount, 2),
    })),
    links,
  };
}

function mapPaymentRow(row) {
  let allocatedBig = 0n;
  for (const p of row.allocations ?? []) {
    allocatedBig += toBig(p.amount, 2);
  }
  const unappliedBig = toBig(row.amount, 2) - allocatedBig;
  return {
    id: row.id,
    companyId: row.companyId,
    partyCode: row.party.code,
    amount: decStr(row.amount, 2),
    allocatedAmount: formatDecimal(allocatedBig, 2),
    unappliedAmount: formatDecimal(unappliedBig > 0n ? unappliedBig : 0n, 2),
    method: row.method,
    mode: row.method,
    receivedOn: row.receivedOn.toISOString().slice(0, 10),
    externalRef: row.externalRef ?? null,
    reference: row.externalRef ?? null,
    status: row.state,
    version: row.version,
    allocations: (row.allocations ?? []).map((a) => ({
      id: a.id,
      invoiceId: a.invoiceId,
      amount: decStr(a.amount, 2),
      createdAt: a.createdAt.toISOString(),
    })),
  };
}

function mapPostingJobRow(row) {
  const payload = typeof row.immutablePayload === 'object' && row.immutablePayload ? row.immutablePayload : {};
  return {
    id: row.id,
    companyId: row.companyId,
    entityKind: row.entityKind,
    entityId: row.entityId,
    voucherType: payload.voucherType ?? row.entityKind,
    partyCode: payload.partyCode ?? null,
    amount: payload.amount ?? '0.00',
    correlationRef: row.correlationRef,
    payload,
    digest: row.digest,
    state: row.state,
    attempts: row.attempts,
    confirmedRef: row.confirmedRef ?? null,
    preparedBy: row.preparer?.user?.authSubject ?? null,
    approvedBy: row.approver?.user?.authSubject ?? null,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function createPgFinanceRepo(prisma) {
  const db = () => getDbClient(prisma);

  return {
    nextId: () => randomUUID(),

    withCompanyLock: (companyId, fn) => runWithCompanyLock(prisma, companyId, fn),

    async saveTrip(trip) {
      const client = db();
      const godown = await resolveGodown(client, trip.companyId, trip.godown ?? trip.dispatchLines?.[0]?.godown ?? 'A');
      const confirmedBy = await getRequiredActorMembershipId(
        client,
        trip.companyId,
        trip.confirmedBy ?? trip.dispatchedBy
      );

      const existing = await client.trip.findUnique({
        where: { companyId_id: { companyId: trip.companyId, id: trip.id } },
      });

      if (existing) {
        const updated = await client.trip.update({
          where: { companyId_id: { companyId: trip.companyId, id: trip.id } },
          data: { status: trip.status, version: { increment: 1 } },
          include: TRIP_INCLUDE,
        });
        return mapTripRow(updated);
      }

      const lineCreates = [];
      for (const dl of trip.dispatchLines ?? []) {
        if (!dl.orderId) {
          throw new AppError(
            400,
            'ORDER_REQUIRED',
            'orderId is required for each dispatch line in PostgreSQL mode.'
          );
        }
        const variant = await resolveVariant(client, trip.companyId, dl.sku);
        const reservation = await client.reservation.findFirst({
          where: {
            companyId: trip.companyId,
            orderLine: { orderId: dl.orderId, variantId: variant.id },
          },
        });
        if (!reservation) {
          throw new AppError(
            409,
            'RESERVATION_MISSING',
            `Active reservation not found for order ${dl.orderId} and sku ${dl.sku}.`
          );
        }
        lineCreates.push({
          id: dl.id ?? randomUUID(),
          companyId: trip.companyId,
          reservationId: reservation.id,
          qtyBase: decStr(dl.qty, 6),
          measuredKg: dl.measuredKg !== undefined && dl.measuredKg !== null ? decStr(dl.measuredKg, 6) : null,
          unit: dl.unit ?? 'MT',
        });
      }

      const created = await client.trip.create({
        data: {
          id: trip.id,
          companyId: trip.companyId,
          godownId: godown.id,
          vehicleNo: trip.vehicle ?? trip.vehicleNo ?? 'UNKNOWN',
          driverRef: trip.driverRef ?? null,
          grossKg: trip.grossKg !== undefined && trip.grossKg !== null ? decStr(trip.grossKg, 6) : null,
          tareKg: trip.tareKg !== undefined && trip.tareKg !== null ? decStr(trip.tareKg, 6) : null,
          dispatchedAt: new Date(trip.dispatchedAt ?? Date.now()),
          confirmedBy,
          status: trip.status,
          dispatchLines: { create: lineCreates },
        },
        include: TRIP_INCLUDE,
      });
      return mapTripRow(created);
    },

    async getTrip(companyId, tripId) {
      const client = db();
      const row = await client.trip.findUnique({
        where: { companyId_id: { companyId, id: tripId } },
        include: TRIP_INCLUDE,
      });
      return row ? mapTripRow(row) : null;
    },

    async listTrips({ companyId, orderId, status }) {
      const client = db();
      const rows = await client.trip.findMany({
        where: {
          companyId,
          ...(status ? { status } : {}),
          ...(orderId ? { dispatchLines: { some: { reservation: { orderLine: { orderId } } } } } : {}),
        },
        include: TRIP_INCLUDE,
        orderBy: { createdAt: 'desc' },
      });
      return rows.map(mapTripRow);
    },

    async saveDelivery(delivery) {
      const client = db();
      const created = await client.delivery.create({
        data: {
          id: delivery.id ?? randomUUID(),
          companyId: delivery.companyId,
          tripId: delivery.tripId,
          confirmedAt: new Date(delivery.confirmedAt ?? delivery.recordedAt ?? Date.now()),
          recipientRef: delivery.recipientRef ?? delivery.recordedBy ?? 'recipient',
          lines: {
            create: (delivery.lines ?? []).map((l) => ({
              companyId: delivery.companyId,
              dispatchLineId: l.dispatchLineId,
              accepted: decStr(l.acceptedQty ?? 0, 6),
              disputed: decStr(l.disputedQty ?? 0, 6),
              reason: l.reason ?? null,
            })),
          },
        },
        include: { lines: true },
      });
      return mapDeliveryRow(created);
    },

    async listDeliveries({ companyId, tripId }) {
      const client = db();
      const rows = await client.delivery.findMany({
        where: { companyId, ...(tripId ? { tripId } : {}) },
        include: { lines: true },
        orderBy: { createdAt: 'desc' },
      });
      return rows.map(mapDeliveryRow);
    },

    async saveInvoice(inv) {
      const client = db();
      const party = await resolveParty(client, inv.companyId, inv.partyCode);

      const existing = await client.invoice.findUnique({
        where: { companyId_id: { companyId: inv.companyId, id: inv.id } },
        include: { lines: { include: { variant: true, links: true } } },
      });

      const dbState = mapInvoiceStateToDb(inv.status);
      if (!existing) {
        const lineCreates = [];
        for (const l of inv.lines ?? []) {
          const variant = await resolveVariant(client, inv.companyId, l.sku);
          lineCreates.push({
            id: l.id ?? randomUUID(),
            companyId: inv.companyId,
            variantId: variant.id,
            quantity: decStr(l.qty, 6),
            unit: l.unit ?? 'MT',
            rate: decStr(l.rate ?? 0, 6),
            amount: decStr(l.amount, 2),
          });
        }
        const created = await client.invoice.create({
          data: {
            id: inv.id,
            companyId: inv.companyId,
            partyId: party.id,
            number: inv.number ?? inv.invoiceNo ?? inv.id,
            total: decStr(inv.totalAmount, 2),
            state: dbState,
            issuedOn: new Date(inv.issuedOn ?? Date.now()),
            dueOn: inv.dueOn ? new Date(inv.dueOn) : null,
            lines: { create: lineCreates },
          },
          include: {
            party: true,
            lines: { include: { variant: true, links: true } },
            paymentAllocations: true,
          },
        });
        return mapInvoiceRow(created);
      }

      await client.invoice.update({
        where: { companyId_id: { companyId: inv.companyId, id: inv.id } },
        data: { state: dbState, version: { increment: 1 } },
      });

      const defaultLineId = existing.lines[0]?.id;
      for (const lnk of inv.links ?? []) {
        const exists = existing.lines.some((line) => line.links.some((el) => el.id === lnk.id));
        const matchedLineId =
          lnk.invoiceLineId ||
          (lnk.sku ? existing.lines.find((line) => line.variant?.sku === lnk.sku)?.id : undefined) ||
          defaultLineId;
        if (!exists && matchedLineId) {
          await client.invoiceLink.create({
            data: {
              id: lnk.id ?? randomUUID(),
              companyId: inv.companyId,
              invoiceLineId: matchedLineId,
              dispatchLineId: lnk.dispatchLineId,
              allocatedQty: decStr(lnk.qty, 6),
            },
          });
        }
      }

      const reloaded = await client.invoice.findUnique({
        where: { companyId_id: { companyId: inv.companyId, id: inv.id } },
        include: {
          party: true,
          lines: { include: { variant: true, links: true } },
          paymentAllocations: true,
        },
      });
      return mapInvoiceRow(reloaded);
    },

    async getInvoice(companyId, invoiceId) {
      const client = db();
      const row = await client.invoice.findUnique({
        where: { companyId_id: { companyId, id: invoiceId } },
        include: {
          party: true,
          lines: { include: { variant: true, links: true } },
          paymentAllocations: true,
        },
      });
      return row ? mapInvoiceRow(row) : null;
    },

    async listInvoices({ companyId, partyCode, status }) {
      const client = db();
      const upperStatus = status ? String(status).toUpperCase() : null;
      const isComputedStatus = upperStatus === 'PAID' || upperStatus === 'PARTIAL';
      const rows = await client.invoice.findMany({
        where: {
          companyId,
          ...(partyCode ? { party: { code: partyCode } } : {}),
          ...(status && !isComputedStatus ? { state: mapInvoiceStateToDb(status) } : {}),
        },
        include: {
          party: true,
          lines: { include: { variant: true, links: true } },
          paymentAllocations: true,
        },
        orderBy: { createdAt: 'desc' },
      });
      const mapped = rows.map(mapInvoiceRow);
      return isComputedStatus ? mapped.filter((inv) => inv.status === upperStatus) : mapped;
    },

    async savePayment(payment) {
      const client = db();
      const party = await resolveParty(client, payment.companyId, payment.partyCode);

      const existing = await client.payment.findUnique({
        where: { companyId_id: { companyId: payment.companyId, id: payment.id } },
        include: { allocations: true },
      });

      const dbState = payment.status
        ? String(payment.status).toLowerCase()
        : (payment.allocations?.length > 0 ? 'allocated' : 'recorded');
      if (!existing) {
        const created = await client.payment.create({
          data: {
            id: payment.id,
            companyId: payment.companyId,
            partyId: party.id,
            amount: decStr(payment.amount, 2),
            method: payment.method ?? payment.mode ?? 'NEFT',
            receivedOn: new Date(payment.receivedOn ?? payment.recordedAt ?? Date.now()),
            externalRef: payment.externalRef ?? payment.reference ?? null,
            state: dbState,
          },
          include: { party: true, allocations: true },
        });
        return mapPaymentRow(created);
      }

      await client.payment.update({
        where: { companyId_id: { companyId: payment.companyId, id: payment.id } },
        data: { state: dbState, version: { increment: 1 } },
      });

      for (const alloc of payment.allocations ?? []) {
        const exists = existing.allocations.some((ea) => ea.id === alloc.id);
        if (!exists) {
          await client.paymentAllocation.create({
            data: {
              id: alloc.id ?? randomUUID(),
              companyId: payment.companyId,
              paymentId: payment.id,
              invoiceId: alloc.invoiceId,
              amount: decStr(alloc.amount, 2),
            },
          });
        }
      }

      const reloaded = await client.payment.findUnique({
        where: { companyId_id: { companyId: payment.companyId, id: payment.id } },
        include: { party: true, allocations: true },
      });
      return mapPaymentRow(reloaded);
    },

    async getPayment(companyId, paymentId) {
      const client = db();
      const row = await client.payment.findUnique({
        where: { companyId_id: { companyId, id: paymentId } },
        include: { party: true, allocations: true },
      });
      return row ? mapPaymentRow(row) : null;
    },

    async listPayments({ companyId, partyCode }) {
      const client = db();
      const rows = await client.payment.findMany({
        where: {
          companyId,
          ...(partyCode ? { party: { code: partyCode } } : {}),
        },
        include: { party: true, allocations: true },
        orderBy: { createdAt: 'desc' },
      });
      return rows.map(mapPaymentRow);
    },

    async savePostingJob(job) {
      const client = db();
      const existing = await client.postingJob.findUnique({
        where: { companyId_id: { companyId: job.companyId, id: job.id } },
      });

      if (existing) {
        const approvedBy = job.approvedBy
          ? await getRequiredActorMembershipId(client, job.companyId, job.approvedBy)
          : existing.approvedBy;
        const updated = await client.postingJob.update({
          where: { companyId_id: { companyId: job.companyId, id: job.id } },
          data: {
            state: job.state,
            attempts: job.attempts ?? existing.attempts,
            confirmedRef: job.confirmedRef ?? existing.confirmedRef,
            approvedBy,
            version: { increment: 1 },
          },
          include: {
            preparer: { include: { user: true } },
            approver: { include: { user: true } },
          },
        });
        return mapPostingJobRow(updated);
      }

      const preparedBy = await getRequiredActorMembershipId(client, job.companyId, job.preparedBy);
      const created = await client.postingJob.create({
        data: {
          id: job.id,
          companyId: job.companyId,
          entityKind: job.entityKind ?? job.voucherType ?? 'VOUCHER',
          entityId: job.entityId ?? randomUUID(),
          revision: job.revision ?? 1,
          correlationRef: job.correlationRef,
          immutablePayload: job.payload ?? {},
          digest: job.digest ?? '',
          state: job.state,
          attempts: job.attempts ?? 0,
          confirmedRef: job.confirmedRef ?? null,
          preparedBy,
        },
        include: {
          preparer: { include: { user: true } },
          approver: { include: { user: true } },
        },
      });
      return mapPostingJobRow(created);
    },

    async getPostingJob(companyId, jobId) {
      const client = db();
      const row = await client.postingJob.findUnique({
        where: { companyId_id: { companyId, id: jobId } },
        include: {
          preparer: { include: { user: true } },
          approver: { include: { user: true } },
        },
      });
      return row ? mapPostingJobRow(row) : null;
    },

    async listPostingJobs({ companyId, state }) {
      const client = db();
      const rows = await client.postingJob.findMany({
        where: { companyId, ...(state ? { state } : {}) },
        include: {
          preparer: { include: { user: true } },
          approver: { include: { user: true } },
        },
        orderBy: { createdAt: 'desc' },
      });
      return rows.map(mapPostingJobRow);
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
