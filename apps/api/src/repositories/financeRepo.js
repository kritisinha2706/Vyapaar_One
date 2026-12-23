import { AppError } from '../middleware/errorHandler.js';

export function idempotencyKey(companyId, actor, operation, key) {
  return `${companyId}:${actor}:${operation}:${key}`;
}

function cloneTrip(t) {
  return {
    ...t,
    dispatchLines: t.dispatchLines.map((l) => ({ ...l })),
    proofs: t.proofs.map((p) => ({ ...p })),
  };
}

function cloneDelivery(d) {
  return {
    ...d,
    lines: d.lines.map((l) => ({ ...l })),
  };
}

function cloneInvoice(inv) {
  return {
    ...inv,
    lines: inv.lines.map((l) => ({ ...l })),
    links: inv.links.map((l) => ({ ...l })),
  };
}

function clonePayment(p) {
  return {
    ...p,
    allocations: p.allocations.map((a) => ({ ...a })),
  };
}

function clonePostingJob(job) {
  return {
    ...job,
    payload: structuredClone(job.payload),
    ...(job.candidates ? { candidates: structuredClone(job.candidates) } : {}),
  };
}

// DEV/TEST ONLY: In-memory finance repo for Phase 5 (S09) and Phase 6 (S10).
// Does NOT prove PostgreSQL concurrency, row-locking, or isolation guarantees.
export function createMemoryFinanceRepo() {
  const trips = new Map(); // id -> trip
  const deliveries = []; // append-only delivery acknowledgments
  const invoices = new Map(); // id -> invoice
  const payments = new Map(); // id -> payment
  const postingJobs = new Map(); // id -> postingJob
  const idempotencyResults = new Map(); // companyId:actor:operation:key -> { digest, status, body }
  const companyLocks = new Map(); // companyId -> Promise chain

  let seq = 0;
  function nextId(prefix) {
    seq += 1;
    return `${prefix}-${seq}`;
  }

  return {
    nextId,

    async withCompanyLock(companyId, fn) {
      const prev = companyLocks.get(companyId) ?? Promise.resolve();
      let release;
      const gate = new Promise((resolve) => {
        release = resolve;
      });
      const current = prev.then(() => gate);
      companyLocks.set(companyId, current);
      await prev;
      try {
        return await fn();
      } finally {
        release();
        if (companyLocks.get(companyId) === current) {
          companyLocks.delete(companyId);
        }
      }
    },

    // --- Trips & Dispatch ---
    saveTrip(trip) {
      trips.set(trip.id, cloneTrip(trip));
      return cloneTrip(trip);
    },

    getTrip(companyId, id) {
      const t = trips.get(id);
      if (!t || t.companyId !== companyId) return null;
      return cloneTrip(t);
    },

    listTrips({ companyId, orderId, status } = {}) {
      const result = [];
      for (const t of trips.values()) {
        if (t.companyId !== companyId) continue;
        if (orderId && t.orderId !== orderId && !t.dispatchLines.some((l) => l.orderId === orderId)) {
          continue;
        }
        if (status && t.status !== status) continue;
        result.push(cloneTrip(t));
      }
      return result;
    },

    // --- Deliveries ---
    saveDelivery(delivery) {
      const record = cloneDelivery(delivery);
      deliveries.push(record);
      return cloneDelivery(record);
    },

    listDeliveries({ companyId, tripId } = {}) {
      return deliveries
        .filter((d) => {
          if (d.companyId !== companyId) return false;
          if (tripId && d.tripId !== tripId) return false;
          return true;
        })
        .map(cloneDelivery);
    },

    // --- Invoices ---
    saveInvoice(invoice) {
      invoices.set(invoice.id, cloneInvoice(invoice));
      return cloneInvoice(invoice);
    },

    getInvoice(companyId, id) {
      const inv = invoices.get(id);
      if (!inv || inv.companyId !== companyId) return null;
      return cloneInvoice(inv);
    },

    listInvoices({ companyId, partyCode, status } = {}) {
      const result = [];
      for (const inv of invoices.values()) {
        if (inv.companyId !== companyId) continue;
        if (partyCode && inv.partyCode !== partyCode) continue;
        if (status && inv.status !== status) continue;
        result.push(cloneInvoice(inv));
      }
      return result;
    },

    // --- Payments ---
    savePayment(payment) {
      payments.set(payment.id, clonePayment(payment));
      return clonePayment(payment);
    },

    getPayment(companyId, id) {
      const p = payments.get(id);
      if (!p || p.companyId !== companyId) return null;
      return clonePayment(p);
    },

    listPayments({ companyId, partyCode } = {}) {
      const result = [];
      for (const p of payments.values()) {
        if (p.companyId !== companyId) continue;
        if (partyCode && p.partyCode !== partyCode) continue;
        result.push(clonePayment(p));
      }
      return result;
    },

    // --- Posting Jobs ---
    savePostingJob(job) {
      postingJobs.set(job.id, clonePostingJob(job));
      return clonePostingJob(job);
    },

    getPostingJob(companyId, id) {
      const job = postingJobs.get(id);
      if (!job || job.companyId !== companyId) return null;
      return clonePostingJob(job);
    },

    listPostingJobs({ companyId, state } = {}) {
      const result = [];
      for (const job of postingJobs.values()) {
        if (job.companyId !== companyId) continue;
        if (state && job.state !== state) continue;
        result.push(clonePostingJob(job));
      }
      return result;
    },

    // --- Idempotency ---
    getIdempotency(companyId, actor, operation, key) {
      const entry = idempotencyResults.get(idempotencyKey(companyId, actor, operation, key));
      return entry ? { ...entry, body: structuredClone(entry.body) } : null;
    },

    saveIdempotency(companyId, actor, operation, key, { digest, status, body }) {
      idempotencyResults.set(idempotencyKey(companyId, actor, operation, key), {
        digest,
        status,
        body: structuredClone(body),
      });
    },
  };
}

function unavailable(method) {
  return async function pgFinanceUnavailable() {
    // Requires live PostgreSQL schema verification for migration 0003_accounting_and_reliability.
    throw new AppError(
      503,
      'DEPENDENCY_UNAVAILABLE',
      `PostgreSQL finance repo method '${method}' requires live schema verification (0003_accounting_and_reliability).`
    );
  };
}

// Skeleton PostgreSQL finance repository mirroring createMemoryFinanceRepo().
// All methods currently throw 503 until migration 0003_accounting_and_reliability is verified live.
export function createPgFinanceRepo(_pool) {
  return {
    nextId: () => {
      throw new AppError(
        503,
        'DEPENDENCY_UNAVAILABLE',
        'PostgreSQL finance repo requires live schema verification (0003_accounting_and_reliability).'
      );
    },
    withCompanyLock: unavailable('withCompanyLock'),
    saveTrip: unavailable('saveTrip'),
    getTrip: unavailable('getTrip'),
    listTrips: unavailable('listTrips'),
    saveDelivery: unavailable('saveDelivery'),
    listDeliveries: unavailable('listDeliveries'),
    saveInvoice: unavailable('saveInvoice'),
    getInvoice: unavailable('getInvoice'),
    listInvoices: unavailable('listInvoices'),
    savePayment: unavailable('savePayment'),
    getPayment: unavailable('getPayment'),
    listPayments: unavailable('listPayments'),
    savePostingJob: unavailable('savePostingJob'),
    getPostingJob: unavailable('getPostingJob'),
    listPostingJobs: unavailable('listPostingJobs'),
    getIdempotency: unavailable('getIdempotency'),
    saveIdempotency: unavailable('saveIdempotency'),
  };
}
