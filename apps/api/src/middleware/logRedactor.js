const REDACTED = '[REDACTED]';

const SENSITIVE_KEYS = new Set([
  'authorization',
  'token',
  'password',
  'secret',
  'databaseurl',
  'database_url',
  'credential',
  'xml',
  'rawxml',
  'address',
  'shiptosnapshot',
  'payload',
  'immutablepayload',
  'cookie',
  'set-cookie',
  'x-api-key',
  'apikey',
  'api_key',
  'access_token',
  'refresh_token',
  'id_token',
  'gstin',
  'phone',
]);

function redactString(value) {
  return value
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, `Bearer ${REDACTED}`)
    .replace(/(postgres(?:ql)?:\/\/[^:\s/]+:)([^@\s/]+)(@)/gi, `$1${REDACTED}$3`);
}

function redactValue(value, seen) {
  if (typeof value === 'string') return redactString(value);
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return value;
  if (seen.has(value)) return '[CIRCULAR]';
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, seen));
  }

  const out = {};
  for (const [key, val] of Object.entries(value)) {
    out[key] = SENSITIVE_KEYS.has(key.toLowerCase()) ? REDACTED : redactValue(val, seen);
  }
  return out;
}

export function redactForLog(obj) {
  return redactValue(obj, new WeakSet());
}
