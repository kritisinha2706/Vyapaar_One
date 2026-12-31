import { formatDecimal, normalizeQuantity, parseDecimal } from './decimal.js';
import { QTY_SCALE } from './inventory.js';

const MONEY_SCALE = 2;
const QTY_DIVISOR = 10n ** BigInt(QTY_SCALE);

function fmtMoney(value) {
  return formatDecimal(value, MONEY_SCALE);
}

export function computeLineAmount({ qty, rate }) {
  const product = parseDecimal(qty, QTY_SCALE) * parseDecimal(rate, MONEY_SCALE);
  const negative = product < 0n;
  const abs = negative ? -product : product;
  const roundedAbs = (abs + QTY_DIVISOR / 2n) / QTY_DIVISOR;
  const rounded = negative && roundedAbs !== 0n ? -roundedAbs : roundedAbs;
  return fmtMoney(rounded);
}

export function computeCreditExposure({
  limit,
  postedOutstanding,
  approvedUnbilled,
  newCommitment,
}) {
  const limitVal = parseDecimal(limit, MONEY_SCALE);
  const outstandingVal = parseDecimal(postedOutstanding, MONEY_SCALE);
  const unbilledVal = parseDecimal(approvedUnbilled, MONEY_SCALE);
  const newVal = parseDecimal(newCommitment, MONEY_SCALE);

  const projectedVal = outstandingVal + unbilledVal + newVal;
  const diff = projectedVal - limitVal;
  const requiresOverride = diff > 0n;

  return {
    limit: fmtMoney(limitVal),
    postedOutstanding: fmtMoney(outstandingVal),
    approvedUnbilled: fmtMoney(unbilledVal),
    newCommitment: fmtMoney(newVal),
    projected: fmtMoney(projectedVal),
    excess: fmtMoney(requiresOverride ? diff : 0n),
    requiresOverride,
  };
}

export function computeRemainingQty({
  approvedQty,
  dispatchedQty = '0',
  cancelledQty = '0',
}) {
  const remaining =
    parseDecimal(approvedQty, QTY_SCALE) -
    parseDecimal(dispatchedQty, QTY_SCALE) -
    parseDecimal(cancelledQty, QTY_SCALE);

  if (remaining < 0n) {
    throw new RangeError('Remaining quantity cannot be negative');
  }

  return normalizeQuantity(formatDecimal(remaining, QTY_SCALE));
}

export function isQuoteFresh({
  orderQuoteVersion,
  currentPriceVersion,
  orderRate,
  currentRate,
}) {
  if (
    orderQuoteVersion === undefined ||
    currentPriceVersion === undefined ||
    orderQuoteVersion !== currentPriceVersion
  ) {
    return { fresh: false, reason: 'price_version_changed' };
  }
  if (
    orderRate !== undefined &&
    currentRate !== undefined &&
    parseDecimal(orderRate, MONEY_SCALE) !== parseDecimal(currentRate, MONEY_SCALE)
  ) {
    return { fresh: false, reason: 'rate_changed' };
  }
  return { fresh: true };
}
