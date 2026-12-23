import { AppError } from '../middleware/errorHandler.js';

export function balanceKey(companyId, godown, sku) {
  return `${companyId}:${godown}:${sku}`;
}

export function receiptKey(companyId, poId, supplierDoc) {
  return `${companyId}:${poId}:${supplierDoc}`;
}

export function idempotencyKey(companyId, actor, operation, key) {
  return `${companyId}:${actor}:${operation}:${key}`;
}

function emptyBalance(companyId, godown, sku) {
  return {
    companyId,
    godown,
    sku,
    sellable: '0',
    reserved: '0',
    damaged: '0',
    inTransit: '0',
    poPending: '0',
  };
}

function cloneBalance(b) {
  return { ...b };
}

function cloneOrder(o) {
  return {
    ...o,
    lines: o.lines.map((l) => ({ ...l })),
    reservations: o.reservations.map((r) => ({ ...r })),
    decisions: o.decisions.map((d) => ({ ...d })),
  };
}

// DEV/TEST ONLY: In-memory operations repo for Phase 3 (S07) and Phase 4 (S08).
// Does NOT prove PostgreSQL concurrency, row-locking, or isolation guarantees.
export function createMemoryOpsRepo() {
  const balances = new Map(); // companyId:godown:sku -> balance
  const movements = []; // append-only array
  const purchaseOrders = new Map(); // id -> po
  const receipts = new Map(); // companyId:poId:supplierDoc -> receipt
  const transfers = new Map(); // id -> transfer
  const counts = new Map(); // id -> count
  const prices = new Map(); // companyId:sku -> price
  const dealerTerms = new Map(); // companyId:partyCode -> terms
  const orders = new Map(); // id -> order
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

    getBalance(companyId, godown, sku) {
      const b = balances.get(balanceKey(companyId, godown, sku));
      return b ? cloneBalance(b) : emptyBalance(companyId, godown, sku);
    },

    setBalance(balance) {
      balances.set(balanceKey(balance.companyId, balance.godown, balance.sku), cloneBalance(balance));
    },

    listBalances({ companyId, godown, sku }) {
      const result = [];
      for (const b of balances.values()) {
        if (b.companyId !== companyId) continue;
        if (godown && b.godown !== godown) continue;
        if (sku && b.sku !== sku) continue;
        result.push(cloneBalance(b));
      }
      result.sort((a, b) => a.godown.localeCompare(b.godown) || a.sku.localeCompare(b.sku));
      return result;
    },

    appendMovement(movement) {
      const record = {
        id: nextId('mov'),
        ...movement,
      };
      movements.push(record);
      return { ...record };
    },

    listMovements({ companyId, godown, sku }) {
      return movements
        .filter((m) => {
          if (m.companyId !== companyId) return false;
          if (godown && m.godown !== godown) return false;
          if (sku && m.sku !== sku) return false;
          return true;
        })
        .map((m) => ({ ...m }));
    },

    savePurchaseOrder(po) {
      purchaseOrders.set(po.id, { ...po });
      return { ...po };
    },

    getPurchaseOrder(companyId, id) {
      const po = purchaseOrders.get(id);
      if (!po || po.companyId !== companyId) return null;
      return { ...po };
    },

    getReceipt(companyId, poId, supplierDoc) {
      const r = receipts.get(receiptKey(companyId, poId, supplierDoc));
      return r ? { ...r } : null;
    },

    saveReceipt(receipt) {
      receipts.set(receiptKey(receipt.companyId, receipt.poId, receipt.supplierDoc), { ...receipt });
      return { ...receipt };
    },

    saveTransfer(transfer) {
      transfers.set(transfer.id, { ...transfer });
      return { ...transfer };
    },

    getTransfer(companyId, id) {
      const t = transfers.get(id);
      if (!t || t.companyId !== companyId) return null;
      return { ...t };
    },

    saveCount(count) {
      counts.set(count.id, { ...count });
      return { ...count };
    },

    getCount(companyId, id) {
      const c = counts.get(id);
      if (!c || c.companyId !== companyId) return null;
      return { ...c };
    },

    getPrice(companyId, sku) {
      const p = prices.get(`${companyId}:${sku}`);
      return p ? { ...p } : null;
    },

    setPrice(price) {
      prices.set(`${price.companyId}:${price.sku}`, { ...price });
      return { ...price };
    },

    getDealerTerms(companyId, partyCode) {
      const t = dealerTerms.get(`${companyId}:${partyCode}`);
      if (t) return { ...t };
      return {
        companyId,
        partyCode,
        creditLimit: '100000.00',
        defaulted: true,
      };
    },

    setDealerTerms(terms) {
      dealerTerms.set(`${terms.companyId}:${terms.partyCode}`, { ...terms, defaulted: false });
      return { ...terms, defaulted: false };
    },

    saveOrder(order) {
      orders.set(order.id, cloneOrder(order));
      return cloneOrder(order);
    },

    getOrder(companyId, id) {
      const o = orders.get(id);
      if (!o || o.companyId !== companyId) return null;
      return cloneOrder(o);
    },

    listOrders({ companyId, partyCode, status }) {
      const result = [];
      for (const o of orders.values()) {
        if (o.companyId !== companyId) continue;
        if (partyCode && o.partyCode !== partyCode) continue;
        if (status && o.status !== status) continue;
        result.push(cloneOrder(o));
      }
      return result;
    },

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
  return async function pgOpsUnavailable() {
    // Requires live PostgreSQL schema verification for migration 0002_inventory_and_orders.
    throw new AppError(
      503,
      'DEPENDENCY_UNAVAILABLE',
      `PostgreSQL ops repo method '${method}' requires live schema verification (0002_inventory_and_orders).`
    );
  };
}

// Skeleton PostgreSQL ops repository mirroring createMemoryOpsRepo().
// All methods currently throw 503 until migration 0002_inventory_and_orders is verified live.
export function createPgOpsRepo(_pool) {
  return {
    nextId: () => {
      throw new AppError(
        503,
        'DEPENDENCY_UNAVAILABLE',
        'PostgreSQL ops repo requires live schema verification (0002_inventory_and_orders).'
      );
    },
    withCompanyLock: unavailable('withCompanyLock'),
    getBalance: unavailable('getBalance'),
    setBalance: unavailable('setBalance'),
    listBalances: unavailable('listBalances'),
    appendMovement: unavailable('appendMovement'),
    listMovements: unavailable('listMovements'),
    savePurchaseOrder: unavailable('savePurchaseOrder'),
    getPurchaseOrder: unavailable('getPurchaseOrder'),
    getReceipt: unavailable('getReceipt'),
    saveReceipt: unavailable('saveReceipt'),
    saveTransfer: unavailable('saveTransfer'),
    getTransfer: unavailable('getTransfer'),
    saveCount: unavailable('saveCount'),
    getCount: unavailable('getCount'),
    getPrice: unavailable('getPrice'),
    setPrice: unavailable('setPrice'),
    getDealerTerms: unavailable('getDealerTerms'),
    setDealerTerms: unavailable('setDealerTerms'),
    saveOrder: unavailable('saveOrder'),
    getOrder: unavailable('getOrder'),
    listOrders: unavailable('listOrders'),
    getIdempotency: unavailable('getIdempotency'),
    saveIdempotency: unavailable('saveIdempotency'),
  };
}
