import { createHash } from 'node:crypto';

export function canonicalJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? 'null' : canonicalJson(item))).join(',')}]`;
  }
  if (value instanceof Date) {
    return JSON.stringify(value.toISOString());
  }
  if (value !== null && typeof value === 'object') {
    const keys = Object.keys(value).sort().filter((key) => value[key] !== undefined);
    const entries = keys.map(
      (key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`,
    );
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value);
}

export function computeBatchDigest(batch) {
  return createHash('sha256').update(canonicalJson(batch), 'utf8').digest('hex');
}
