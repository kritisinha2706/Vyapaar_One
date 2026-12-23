import { formatDecimal, normalizeQuantity, parseDecimal } from './decimal.js';

const WEIGHT_SCALE = 6;

function parseQty(value) {
  return parseDecimal(value, WEIGHT_SCALE);
}

function fmtQty(value) {
  return normalizeQuantity(formatDecimal(value, WEIGHT_SCALE));
}

export function computeNetWeight({ grossKg, tareKg }) {
  const gross = parseQty(grossKg);
  const tare = parseQty(tareKg);

  if (gross < 0n || tare < 0n) {
    throw new RangeError('Weights must be non-negative');
  }
  if (gross <= tare) {
    throw new RangeError('Gross weight must be greater than tare weight');
  }

  return fmtQty(gross - tare);
}

export function validateMixedLoad({ netKg, allocations }) {
  const net = parseQty(netKg);
  let allocated = 0n;

  for (const item of allocations) {
    const qty = parseQty(typeof item === 'string' ? item : item.qty);
    if (qty < 0n) {
      return {
        ok: false,
        netKg: fmtQty(net),
        allocatedKg: fmtQty(allocated),
        unallocatedKg: fmtQty(net - allocated),
        error: 'Allocation quantity must be non-negative',
      };
    }
    allocated += qty;
  }

  const unallocated = net - allocated;
  const result = {
    netKg: fmtQty(net),
    allocatedKg: fmtQty(allocated),
    unallocatedKg: fmtQty(unallocated),
  };

  if (net < 0n) {
    return { ok: false, ...result, error: 'Net weight must be non-negative' };
  }
  if (unallocated !== 0n) {
    return {
      ok: false,
      ...result,
      error:
        unallocated > 0n
          ? `Unallocated weight remains: ${result.unallocatedKg}`
          : `Allocated weight exceeds net weight by ${fmtQty(-unallocated)}`,
    };
  }

  return { ok: true, ...result };
}

export function validateDispatchQuantity({
  remainingQty,
  requestedQty,
  allowExcess = false,
}) {
  const remaining = parseQty(remainingQty);
  const requested = parseQty(requestedQty);

  if (remaining < 0n || requested <= 0n) {
    return {
      ok: false,
      code: 'INVALID_QUANTITY',
      message: 'Remaining quantity must be non-negative and requested quantity must be positive',
    };
  }

  const excess = requested - remaining;
  if (excess > 0n && !allowExcess) {
    const excessQty = fmtQty(excess);
    return {
      ok: false,
      code: 'EXCESS_LOAD_HOLD',
      excessQty,
      message: `Requested quantity exceeds remaining quantity by ${excessQty}`,
    };
  }

  return {
    ok: true,
    excessQty: excess > 0n ? fmtQty(excess) : '0',
  };
}

export function validateDeliverySplit({ dispatchedQty, acceptedQty, disputedQty }) {
  const dispatched = parseQty(dispatchedQty);
  const accepted = parseQty(acceptedQty);
  const disputed = parseQty(disputedQty);
  const rawPending = dispatched - accepted - disputed;

  const base = {
    pendingQty: fmtQty(rawPending < 0n ? 0n : rawPending),
    disputedQty: fmtQty(disputed),
    autoStockReturn: false,
  };

  if (dispatched < 0n || accepted < 0n || disputed < 0n) {
    return { ok: false, ...base, error: 'Delivery quantities must be non-negative' };
  }
  if (rawPending < 0n) {
    return {
      ok: false,
      ...base,
      error: 'Accepted plus disputed quantity cannot exceed dispatched quantity',
    };
  }

  return { ok: true, ...base };
}
