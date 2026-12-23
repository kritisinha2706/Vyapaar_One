import { createHash } from 'node:crypto';
import {
  canonicalJson,
  formatDecimal,
  normalizeQuantity,
  parseDecimal,
} from '@vyapaar/domain';
import { AppError } from '../middleware/errorHandler.js';

export const QTY_SCALE = 6;
export const MONEY_SCALE = 2;
const SCALE_DIV = 1000000n;

export function parseQty(value, fieldName = 'qty', { allowZero = false, allowNegative = false } = {}) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new AppError(400, 'INVALID_INPUT', `${fieldName} must be a decimal string.`);
  }
  let parsed;
  try {
    parsed = parseDecimal(value.trim(), QTY_SCALE);
  } catch {
    throw new AppError(400, 'INVALID_INPUT', `${fieldName} is not a valid decimal string.`);
  }
  if (!allowNegative && parsed < 0n) {
    throw new AppError(400, 'INVALID_INPUT', `${fieldName} cannot be negative.`);
  }
  if (!allowZero && parsed === 0n) {
    throw new AppError(400, 'INVALID_INPUT', `${fieldName} must be greater than zero.`);
  }
  return parsed;
}

export function parseMoney(value, fieldName = 'amount', { allowZero = false } = {}) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new AppError(400, 'INVALID_INPUT', `${fieldName} must be a decimal string.`);
  }
  let parsed;
  try {
    parsed = parseDecimal(value.trim(), MONEY_SCALE);
  } catch {
    throw new AppError(400, 'INVALID_INPUT', `${fieldName} is not a valid money string.`);
  }
  if (parsed < 0n || (!allowZero && parsed === 0n)) {
    throw new AppError(400, 'INVALID_INPUT', `${fieldName} must be positive.`);
  }
  return parsed;
}

export function fmtQty(value) {
  return normalizeQuantity(formatDecimal(value, QTY_SCALE));
}

export function fmtMoney(value) {
  return formatDecimal(value, MONEY_SCALE);
}

// Exact qty (scale 6) * rate (scale 2) -> rounded half-up to scale 2.
export function computeLineAmountBig(qtyBig, rateBig) {
  const raw = qtyBig * rateBig;
  const abs = raw < 0n ? -raw : raw;
  const rounded = (abs + SCALE_DIV / 2n) / SCALE_DIV;
  return raw < 0n ? -rounded : rounded;
}

export function requireText(value, fieldName) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new AppError(400, 'INVALID_INPUT', `${fieldName} is required.`);
  }
  return value.trim();
}

export function requireExpectedVersion(expectedVersion) {
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
    throw new AppError(400, 'INVALID_INPUT', 'expectedVersion must be a positive integer.');
  }
  return expectedVersion;
}

export function payloadDigest(value) {
  return createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex');
}
