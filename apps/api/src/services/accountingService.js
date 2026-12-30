import { parseDecimal } from '@vyapaar/domain';
import { AppError } from '../middleware/errorHandler.js';
import {
  MONEY_SCALE,
  QTY_SCALE,
  computeLineAmountBig,
  fmtMoney,
  fmtQty,
  parseMoney,
  parseQty,
  payloadDigest,
  requireExpectedVersion,
  requireText,
} from './validation.js';

export function createAccountingService({
  financeRepo,
  postingWriter = null,
  postingEnabled = false,
  clock = () => new Date(),
}) {
  const nowIso = () => clock().toISOString();

  return {
    // --- Invoices ---
    async listInvoices({ companyId, partyCode, status }) {
      return { items: await financeRepo.listInvoices({ companyId, partyCode, status }) };
    },

    async createInvoice({ companyId, partyCode, invoiceNo, lines, actorRef }) {
      const party = requireText(partyCode, 'partyCode');
      const number = requireText(invoiceNo, 'invoiceNo');
      if (!Array.isArray(lines) || lines.length === 0) {
        throw new AppError(400, 'INVALID_INPUT', 'Invoice must include at least one line.');
      }

      const builtLines = [];
      let totalBig = 0n;

      for (const raw of lines) {
        const sku = requireText(raw?.sku, 'line.sku');
        const qtyBig = parseQty(raw?.qty, 'line.qty');
        let amountBig;
        let rateStr = null;

        if (raw?.amount !== undefined) {
          amountBig = parseMoney(raw.amount, 'line.amount');
          rateStr =
            raw?.rate !== undefined && raw?.rate !== null
              ? fmtMoney(parseMoney(raw.rate, 'line.rate', { allowZero: true }))
              : null;
        } else {
          const rateBig = parseMoney(raw?.rate, 'line.rate');
          rateStr = fmtMoney(rateBig);
          amountBig = computeLineAmountBig(qtyBig, rateBig);
        }

        totalBig += amountBig;
        builtLines.push({
          sku,
          qty: fmtQty(qtyBig),
          rate: rateStr,
          amount: fmtMoney(amountBig),
        });
      }

      return financeRepo.withCompanyLock(companyId, async () => {
        const now = nowIso();
        const invoice = await financeRepo.saveInvoice({
          id: financeRepo.nextId('inv'),
          companyId,
          partyCode: party,
          invoiceNo: number,
          lines: builtLines,
          links: [],
          totalAmount: fmtMoney(totalBig),
          allocatedAmount: '0.00',
          outstandingAmount: fmtMoney(totalBig),
          status: 'ISSUED',
          version: 1,
          createdBy: actorRef,
          createdAt: now,
          updatedAt: now,
        });
        return { invoice };
      });
    },

    // Links billed quantity to a dispatch line; NEVER deducts physical stock again.
    async linkInvoiceToDispatch({ companyId, invoiceId, tripId, dispatchLineId, qty, actorRef }) {
      const tId = requireText(tripId, 'tripId');
      const dlId = requireText(dispatchLineId, 'dispatchLineId');
      const qtyBig = parseQty(qty, 'qty');

      return financeRepo.withCompanyLock(companyId, async () => {
        const invoice = await financeRepo.getInvoice(companyId, invoiceId);
        if (!invoice) {
          throw new AppError(404, 'NOT_FOUND', 'Invoice not found.');
        }
        const trip = await financeRepo.getTrip(companyId, tId);
        if (!trip) {
          throw new AppError(404, 'NOT_FOUND', 'Dispatch trip not found.');
        }
        const dl = trip.dispatchLines.find((item) => item.id === dlId);
        if (!dl) {
          throw new AppError(404, 'NOT_FOUND', `Dispatch line '${dlId}' not found on trip '${tId}'.`);
        }

        const dispatched = parseDecimal(dl.qty, QTY_SCALE);
        const alreadyInvoiced = parseDecimal(dl.invoicedQty ?? '0', QTY_SCALE);
        if (alreadyInvoiced + qtyBig > dispatched) {
          throw new AppError(
            409,
            'OVER_ALLOCATION',
            `Invoiced qty exceeds dispatched qty ${fmtQty(dispatched)} for dispatch line '${dlId}'.`
          );
        }

        const now = nowIso();
        dl.invoicedQty = fmtQty(alreadyInvoiced + qtyBig);

        const updatedTrip = await financeRepo.saveTrip({
          ...trip,
          version: trip.version + 1,
        });

        const link = {
          id: financeRepo.nextId('inv-lnk'),
          tripId: tId,
          dispatchLineId: dlId,
          sku: dl.sku,
          qty: fmtQty(qtyBig),
          linkedBy: actorRef,
          linkedAt: now,
        };

        const updatedInvoice = await financeRepo.saveInvoice({
          ...invoice,
          links: [...invoice.links, link],
          version: invoice.version + 1,
          updatedAt: now,
        });

        return { invoice: updatedInvoice, trip: updatedTrip, link };
      });
    },

    // --- Payments ---
    async listPayments({ companyId, partyCode }) {
      return { items: await financeRepo.listPayments({ companyId, partyCode }) };
    },

    async recordPayment({ companyId, partyCode, amount, reference = null, mode = 'BANK', actorRef, idempotencyKey }) {
      const party = requireText(partyCode, 'partyCode');
      const amtBig = parseMoney(amount, 'amount');
      const paymentMode = requireText(mode, 'mode');
      const payload = { partyCode: party, amount: fmtMoney(amtBig), reference, mode: paymentMode };

      return financeRepo.withCompanyLock(companyId, async () => {
        let digest = null;
        if (idempotencyKey) {
          digest = payloadDigest(payload);
          const existing = await financeRepo.getIdempotency(companyId, actorRef, 'payment.record', idempotencyKey);
          if (existing) {
            if (existing.digest !== digest) {
              throw new AppError(409, 'KEY_REUSED', 'Idempotency-Key already used with a different payload.');
            }
            return { ...existing.body, replayed: true };
          }
        }

        const now = nowIso();
        const payment = await financeRepo.savePayment({
          id: financeRepo.nextId('pay'),
          companyId,
          partyCode: party,
          amount: fmtMoney(amtBig),
          allocatedAmount: '0.00',
          unappliedAmount: fmtMoney(amtBig),
          reference: typeof reference === 'string' && reference.trim() ? reference.trim() : null,
          mode: paymentMode,
          allocations: [],
          version: 1,
          recordedBy: actorRef,
          recordedAt: now,
        });

        const result = { payment };
        if (idempotencyKey) {
          await financeRepo.saveIdempotency(companyId, actorRef, 'payment.record', idempotencyKey, {
            digest,
            status: 201,
            body: result,
          });
        }
        return result;
      });
    },

    // T26: Tracks unapplied remainder and rejects concurrent over-allocation.
    async allocatePayment({ companyId, paymentId, invoiceId, amount, expectedPaymentVersion, actorRef }) {
      const amtBig = parseMoney(amount, 'amount');
      const invId = requireText(invoiceId, 'invoiceId');

      return financeRepo.withCompanyLock(companyId, async () => {
        const payment = await financeRepo.getPayment(companyId, paymentId);
        if (!payment) {
          throw new AppError(404, 'NOT_FOUND', 'Payment not found.');
        }
        if (expectedPaymentVersion !== undefined) {
          if (!Number.isSafeInteger(expectedPaymentVersion) || expectedPaymentVersion < 1) {
            throw new AppError(400, 'INVALID_INPUT', 'expectedPaymentVersion must be a positive integer.');
          }
          if (payment.version !== expectedPaymentVersion) {
            throw new AppError(409, 'VERSION_CONFLICT', 'Payment version has changed.');
          }
        }

        const invoice = await financeRepo.getInvoice(companyId, invId);
        if (!invoice) {
          throw new AppError(404, 'NOT_FOUND', 'Invoice not found.');
        }
        if (payment.partyCode !== invoice.partyCode) {
          throw new AppError(
            409,
            'PARTY_MISMATCH',
            `Cannot allocate payment for party '${payment.partyCode}' to invoice for party '${invoice.partyCode}'.`
          );
        }

        const unapplied = parseDecimal(payment.unappliedAmount, MONEY_SCALE);
        if (amtBig > unapplied) {
          throw new AppError(
            409,
            'OVER_ALLOCATION',
            `Allocation ${fmtMoney(amtBig)} exceeds unapplied payment balance ${fmtMoney(unapplied)}.`
          );
        }

        const outstanding = parseDecimal(invoice.outstandingAmount, MONEY_SCALE);
        if (amtBig > outstanding) {
          throw new AppError(
            409,
            'OVER_ALLOCATION',
            `Allocation ${fmtMoney(amtBig)} exceeds invoice outstanding amount ${fmtMoney(outstanding)}.`
          );
        }

        const now = nowIso();
        const nextPayAllocated = parseDecimal(payment.allocatedAmount, MONEY_SCALE) + amtBig;
        const nextPayUnapplied = unapplied - amtBig;

        const allocation = {
          id: financeRepo.nextId('alloc'),
          invoiceId: invId,
          amount: fmtMoney(amtBig),
          allocatedBy: actorRef,
          allocatedAt: now,
        };

        const updatedPayment = await financeRepo.savePayment({
          ...payment,
          allocatedAmount: fmtMoney(nextPayAllocated),
          unappliedAmount: fmtMoney(nextPayUnapplied),
          allocations: [...payment.allocations, allocation],
          version: payment.version + 1,
        });

        const nextInvAllocated = parseDecimal(invoice.allocatedAmount, MONEY_SCALE) + amtBig;
        const nextInvOutstanding = outstanding - amtBig;

        const updatedInvoice = await financeRepo.saveInvoice({
          ...invoice,
          allocatedAmount: fmtMoney(nextInvAllocated),
          outstandingAmount: fmtMoney(nextInvOutstanding),
          status: nextInvOutstanding === 0n ? 'PAID' : 'PARTIAL',
          version: invoice.version + 1,
          updatedAt: now,
        });

        return { payment: updatedPayment, invoice: updatedInvoice, allocation };
      });
    },

    // --- Controlled Posting (S10) ---
    async listPostingJobs({ companyId, state }) {
      return { items: await financeRepo.listPostingJobs({ companyId, state }) };
    },

    async preparePostingJob({
      companyId,
      voucherType,
      partyCode,
      amount,
      correlationRef = null,
      payload,
      actorRef,
    }) {
      const vType = requireText(voucherType, 'voucherType');
      const party = requireText(partyCode, 'partyCode');
      const amtBig = parseMoney(amount, 'amount');
      if (!payload || typeof payload !== 'object') {
        throw new AppError(400, 'INVALID_INPUT', 'payload object is required.');
      }

      const canonical = {
        ...payload,
        voucherType: vType,
        partyCode: party,
        amount: fmtMoney(amtBig),
      };
      const digest = payloadDigest(canonical);

      return financeRepo.withCompanyLock(companyId, async () => {
        const now = nowIso();
        const ref =
          typeof correlationRef === 'string' && correlationRef.trim()
            ? correlationRef.trim()
            : financeRepo.nextId('corr');

        const job = await financeRepo.savePostingJob({
          id: financeRepo.nextId('pjob'),
          companyId,
          voucherType: vType,
          partyCode: party,
          amount: fmtMoney(amtBig),
          correlationRef: ref,
          payload: canonical,
          digest,
          state: 'prepared',
          preparedBy: actorRef,
          approvedBy: null,
          attempts: 0,
          confirmedRef: null,
          lastError: null,
          conflictReason: null,
          candidates: null,
          version: 1,
          preparedAt: now,
          approvedAt: null,
          submittedAt: null,
          reconciledAt: null,
        });

        return { postingJob: job };
      });
    },

    // T27: Maker-checker enforcement — preparedBy cannot approve own posting job.
    async approvePostingJob({ companyId, jobId, expectedVersion, actorRef }) {
      return financeRepo.withCompanyLock(companyId, async () => {
        const job = await financeRepo.getPostingJob(companyId, jobId);
        if (!job) {
          throw new AppError(404, 'NOT_FOUND', 'Posting job not found.');
        }
        if (expectedVersion !== undefined) {
          if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
            throw new AppError(400, 'INVALID_INPUT', 'expectedVersion must be a positive integer.');
          }
          if (job.version !== expectedVersion) {
            throw new AppError(409, 'VERSION_CONFLICT', 'Posting job version has changed.');
          }
        }
        if (job.state !== 'prepared') {
          throw new AppError(409, 'INVALID_STATE', `Cannot approve posting job in state '${job.state}'.`);
        }
        if (job.preparedBy === actorRef) {
          throw new AppError(
            403,
            'SELF_APPROVAL_FORBIDDEN',
            'A different user must approve this posting job.'
          );
        }

        const updated = await financeRepo.savePostingJob({
          ...job,
          state: 'reviewed',
          approvedBy: actorRef,
          approvedAt: nowIso(),
          version: job.version + 1,
        });

        return { postingJob: updated };
      });
    },

    // T24: Submits through injectable writer; timeout/drop moves job to 'unknown' and NEVER auto-retries.
    async submitPostingJob({ companyId, jobId, expectedVersion, actorRef }) {
      if (!postingWriter) {
        const msg = postingEnabled
          ? 'Posting writer is not configured.'
          : 'Live Tally posting is disabled (POSTING_ENABLED=false).';
        throw new AppError(503, 'POSTING_DISABLED', msg);
      }

      const submittedJob = await financeRepo.withCompanyLock(companyId, async () => {
        const job = await financeRepo.getPostingJob(companyId, jobId);
        if (!job) {
          throw new AppError(404, 'NOT_FOUND', 'Posting job not found.');
        }
        if (expectedVersion !== undefined) {
          requireExpectedVersion(expectedVersion);
          if (job.version !== expectedVersion) {
            throw new AppError(409, 'VERSION_CONFLICT', 'Posting job version has changed.');
          }
        }
        if (job.state !== 'reviewed') {
          throw new AppError(
            409,
            'INVALID_STATE',
            `Cannot submit posting job in state '${job.state}'. Unknown or conflicted jobs must be reconciled.`
          );
        }

        return financeRepo.savePostingJob({
          ...job,
          state: 'submitted',
          attempts: job.attempts + 1,
          submittedBy: actorRef,
          submittedAt: nowIso(),
          version: job.version + 1,
        });
      });

      try {
        const outcome = await postingWriter.submit({
          id: submittedJob.id,
          companyId,
          correlationRef: submittedJob.correlationRef,
          voucherType: submittedJob.voucherType,
          partyCode: submittedJob.partyCode,
          amount: submittedJob.amount,
          digest: submittedJob.digest,
          payload: submittedJob.payload,
        });

        return financeRepo.withCompanyLock(companyId, async () => {
          const latest = await financeRepo.getPostingJob(companyId, jobId);
          const updated = await financeRepo.savePostingJob({
            ...latest,
            state: 'confirmed',
            confirmedRef: outcome?.confirmedRef ?? submittedJob.correlationRef,
            lastError: null,
            reconciledAt: nowIso(),
            version: latest.version + 1,
          });
          return { postingJob: updated };
        });
      } catch (err) {
        return financeRepo.withCompanyLock(companyId, async () => {
          const latest = await financeRepo.getPostingJob(companyId, jobId);
          const updated = await financeRepo.savePostingJob({
            ...latest,
            state: 'unknown',
            lastError: err?.message ?? 'Transport failure during posting submit.',
            version: latest.version + 1,
          });
          return { postingJob: updated };
        });
      }
    },

    // T24 & T25: Reconcile by correlationRef — never auto-reposts.
    async reconcilePostingJob({ companyId, jobId, actorRef }) {
      if (!postingWriter) {
        throw new AppError(503, 'POSTING_DISABLED', 'Posting writer is not configured for reconciliation.');
      }

      const job = await financeRepo.withCompanyLock(companyId, async () => {
        const current = await financeRepo.getPostingJob(companyId, jobId);
        if (!current) {
          throw new AppError(404, 'NOT_FOUND', 'Posting job not found.');
        }
        if (current.state !== 'unknown' && current.state !== 'submitted') {
          throw new AppError(
            409,
            'INVALID_STATE',
            `Cannot reconcile posting job in state '${current.state}'.`
          );
        }
        return current;
      });

      const candidates = await postingWriter.findByCorrelation(job.correlationRef);
      const list = Array.isArray(candidates) ? candidates : [];

      return financeRepo.withCompanyLock(companyId, async () => {
        const latest = await financeRepo.getPostingJob(companyId, jobId);
        const now = nowIso();

        if (list.length === 0) {
          // Remains unknown; do not auto-retry.
          return { postingJob: latest, outcome: 'still_unknown', matchCount: 0 };
        }

        if (list.length > 1) {
          const updated = await financeRepo.savePostingJob({
            ...latest,
            state: 'conflict',
            conflictReason: `Found ${list.length} candidate vouchers for correlation '${latest.correlationRef}'.`,
            candidates: list,
            reconciledBy: actorRef,
            reconciledAt: now,
            version: latest.version + 1,
          });
          return { postingJob: updated, outcome: 'conflict', matchCount: list.length };
        }

        const match = list[0];
        const partyOk = match.partyCode === latest.partyCode;
        let amountOk = false;
        try {
          amountOk = parseDecimal(String(match.amount), MONEY_SCALE) === parseDecimal(latest.amount, MONEY_SCALE);
        } catch {
          amountOk = false;
        }
        const typeOk = !match.voucherType || match.voucherType === latest.voucherType;

        if (!partyOk || !amountOk || !typeOk) {
          const updated = await financeRepo.savePostingJob({
            ...latest,
            state: 'conflict',
            conflictReason: 'Single candidate voucher does not match party, amount, or voucher type.',
            candidates: list,
            reconciledBy: actorRef,
            reconciledAt: now,
            version: latest.version + 1,
          });
          return { postingJob: updated, outcome: 'conflict', matchCount: 1 };
        }

        const updated = await financeRepo.savePostingJob({
          ...latest,
          state: 'confirmed',
          confirmedRef: match.ref ?? match.confirmedRef ?? latest.correlationRef,
          lastError: null,
          conflictReason: null,
          candidates: list,
          reconciledBy: actorRef,
          reconciledAt: now,
          version: latest.version + 1,
        });
        return { postingJob: updated, outcome: 'confirmed', matchCount: 1 };
      });
    },
  };
}
