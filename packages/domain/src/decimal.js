const DECIMAL_RE = /^-?[0-9]+(?:\.[0-9]+)?$/;

function assertScale(scale) {
  if (!Number.isSafeInteger(scale) || scale < 0) {
    throw new RangeError(`Invalid decimal scale: ${scale}`);
  }
}

export function parseDecimal(str, scale) {
  assertScale(scale);
  if (typeof str !== 'string') {
    throw new TypeError('Decimal value must be a string');
  }
  if (!DECIMAL_RE.test(str)) {
    throw new RangeError(`Invalid decimal string: ${JSON.stringify(str)}`);
  }

  const negative = str.startsWith('-');
  const unsigned = negative ? str.slice(1) : str;
  const dotIndex = unsigned.indexOf('.');
  const intPart = dotIndex === -1 ? unsigned : unsigned.slice(0, dotIndex);
  const fracPart = dotIndex === -1 ? '' : unsigned.slice(dotIndex + 1);

  if (fracPart.length > scale) {
    throw new RangeError(
      `Decimal ${JSON.stringify(str)} exceeds maximum scale ${scale}`,
    );
  }

  const paddedFrac = fracPart.padEnd(scale, '0');
  const scaled = BigInt(intPart + paddedFrac);
  return negative && scaled !== 0n ? -scaled : scaled;
}

export function formatDecimal(value, scale) {
  assertScale(scale);
  if (typeof value !== 'bigint') {
    throw new TypeError('Decimal value must be a BigInt');
  }

  const negative = value < 0n;
  const abs = negative ? -value : value;
  const sign = negative ? '-' : '';

  if (scale === 0) {
    return `${sign}${abs.toString()}`;
  }

  const digits = abs.toString().padStart(scale + 1, '0');
  const splitAt = digits.length - scale;
  return `${sign}${digits.slice(0, splitAt)}.${digits.slice(splitAt)}`;
}

export function addMoney(a, b) {
  return formatDecimal(parseDecimal(a, 2) + parseDecimal(b, 2), 2);
}

export function sumMoney(values) {
  let total = 0n;
  for (const value of values) {
    total += parseDecimal(value, 2);
  }
  return formatDecimal(total, 2);
}

export function normalizeQuantity(str) {
  const formatted = formatDecimal(parseDecimal(str, 6), 6);
  return formatted.replace(/\.?0+$/, '') || '0';
}
