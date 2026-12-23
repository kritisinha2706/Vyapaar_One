import { formatDecimal, normalizeQuantity, parseDecimal } from './decimal.js';

export const QTY_SCALE = 6;

function fmtQty(value) {
  return normalizeQuantity(formatDecimal(value, QTY_SCALE));
}

function parseQty(value) {
  return parseDecimal(value, QTY_SCALE);
}

export function computeAvailable({ physical, damaged, reserved }) {
  const raw = parseQty(physical) - parseQty(damaged) - parseQty(reserved);
  const hasShortage = raw < 0n;
  return {
    rawAvailable: fmtQty(raw),
    available: hasShortage ? '0' : fmtQty(raw),
    shortage: hasShortage ? fmtQty(-raw) : '0',
    hasShortage,
  };
}

export function applyInventoryDeltas(
  balance,
  { physicalDelta = '0', damagedDelta = '0', reservedDelta = '0' } = {},
) {
  const physical = parseQty(balance.physical) + parseQty(physicalDelta);
  const damaged = parseQty(balance.damaged) + parseQty(damagedDelta);
  const reserved = parseQty(balance.reserved) + parseQty(reservedDelta);

  if (physical < 0n) {
    throw new RangeError(`Physical balance cannot be negative: ${fmtQty(physical)}`);
  }
  if (damaged < 0n) {
    throw new RangeError(`Damaged balance cannot be negative: ${fmtQty(damaged)}`);
  }
  if (damaged > physical) {
    throw new RangeError(
      `Damaged balance (${fmtQty(damaged)}) cannot exceed physical (${fmtQty(physical)})`,
    );
  }
  if (reserved < 0n) {
    throw new RangeError(`Reserved balance cannot be negative: ${fmtQty(reserved)}`);
  }

  const physStr = fmtQty(physical);
  const dmgStr = fmtQty(damaged);
  const resStr = fmtQty(reserved);
  return {
    physical: physStr,
    damaged: dmgStr,
    reserved: resStr,
    ...computeAvailable({ physical: physStr, damaged: dmgStr, reserved: resStr }),
  };
}

export function validateReceiptLine({
  ordered,
  alreadyAccepted = '0',
  accepted,
  damaged = '0',
  rejected = '0',
  allowOverReceipt = false,
}) {
  const orderedQty = parseQty(ordered);
  const alreadyAcceptedQty = parseQty(alreadyAccepted);
  const acceptedQty = parseQty(accepted);
  const damagedQty = parseQty(damaged);
  const rejectedQty = parseQty(rejected);

  const sellableQty = acceptedQty - damagedQty;
  const rawOutstanding = orderedQty - (alreadyAcceptedQty + acceptedQty);
  const result = {
    sellable: fmtQty(sellableQty < 0n ? 0n : sellableQty),
    damaged: fmtQty(damagedQty),
    rejected: fmtQty(rejectedQty),
    outstanding: fmtQty(rawOutstanding < 0n ? 0n : rawOutstanding),
  };

  if (
    orderedQty < 0n ||
    alreadyAcceptedQty < 0n ||
    acceptedQty < 0n ||
    damagedQty < 0n ||
    rejectedQty < 0n
  ) {
    return { ok: false, ...result, error: 'Receipt quantities must be non-negative' };
  }
  if (damagedQty > acceptedQty) {
    return { ok: false, ...result, error: 'Damaged quantity cannot exceed accepted quantity' };
  }
  if (!allowOverReceipt && alreadyAcceptedQty + acceptedQty > orderedQty) {
    return { ok: false, ...result, error: 'Total accepted quantity exceeds ordered quantity' };
  }

  return { ok: true, ...result };
}

export function validateTransferLine({ shipped, received, lossApproved = '0' }) {
  const shippedQty = parseQty(shipped);
  const receivedQty = parseQty(received);
  const lossQty = parseQty(lossApproved);
  const inTransitQty = shippedQty - receivedQty - lossQty;
  const inTransit = fmtQty(inTransitQty < 0n ? 0n : inTransitQty);

  if (shippedQty < 0n || receivedQty < 0n || lossQty < 0n) {
    return { ok: false, inTransit, error: 'Transfer quantities must be non-negative' };
  }
  if (receivedQty + lossQty > shippedQty) {
    return {
      ok: false,
      inTransit,
      error: 'Received plus approved loss cannot exceed shipped quantity',
    };
  }

  return { ok: true, inTransit };
}

export function rebuildBalanceFromMovements(movements) {
  let physical = 0n;
  let damaged = 0n;
  let reserved = 0n;

  for (const m of movements) {
    physical += parseQty(m.physicalDelta ?? '0');
    damaged += parseQty(m.damagedDelta ?? '0');
    reserved += parseQty(m.reservedDelta ?? '0');
  }

  const physStr = fmtQty(physical);
  const dmgStr = fmtQty(damaged);
  const resStr = fmtQty(reserved);
  return {
    physical: physStr,
    damaged: dmgStr,
    reserved: resStr,
    ...computeAvailable({ physical: physStr, damaged: dmgStr, reserved: resStr }),
  };
}
