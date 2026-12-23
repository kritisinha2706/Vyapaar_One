import { Decimal } from "decimal.js";

/**
 * Configures high-precision decimal arithmetic for INR amounts (scale 2)
 * and physical quantities/rates (scale up to 6) without IEEE-754 float drift.
 */
Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP
});

const DECIMAL_STRING_RE = /^-?[0-9]+(\.[0-9]+)?$/;

/**
 * Parses a strict decimal string into a Decimal instance.
 * Rejects numbers, NaN, Infinity, or malformed strings.
 */
export function parseDecimal(value: string): Decimal {
  if (!DECIMAL_STRING_RE.test(value)) {
    throw new Error(`Invalid decimal string: "${value}"`);
  }
  return new Decimal(value);
}

/**
 * Adds an array of decimal strings exactly and returns the raw Decimal.
 */
export function sumDecimals(values: readonly string[]): Decimal {
  return values.reduce((acc, v) => acc.plus(parseDecimal(v)), new Decimal(0));
}

/**
 * Formats an exact decimal value as INR string with 2 decimal places (numeric(20,2)).
 */
export function formatInr(value: Decimal | string): string {
  const dec = typeof value === "string" ? parseDecimal(value) : value;
  return dec.toFixed(2);
}

/**
 * Formats an exact quantity string up to 6 decimal places, trimming trailing zeros
 * after the decimal point (numeric(20,6) compatible).
 */
export function formatQuantity(value: Decimal | string): string {
  const dec = typeof value === "string" ? parseDecimal(value) : value;
  return dec.toDecimalPlaces(6).toFixed();
}

/**
 * Computes available stock using Rules.md invariant:
 * available = physical - damaged - reserved
 */
export function computeAvailableStock(input: {
  physical: string;
  damaged: string;
  reserved: string;
}): string {
  const physical = parseDecimal(input.physical);
  const damaged = parseDecimal(input.damaged);
  const reserved = parseDecimal(input.reserved);
  return formatQuantity(physical.minus(damaged).minus(reserved));
}
