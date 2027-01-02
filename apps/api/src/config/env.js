const APP_ENVS = new Set(['development', 'test', 'production']);
const AUTH_MODES = new Set(['fixture', 'verified']);
const IMPORT_MODES = new Set(['fixture', 'disabled', 'approved_reader']);

function parsePositiveInt(raw, name, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
  const str = String(raw ?? '').trim();
  if (!/^[0-9]+$/.test(str)) {
    throw new Error(`Invalid ${name}: must be a positive integer.`);
  }
  const value = Number.parseInt(str, 10);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`Invalid ${name}: must be an integer between ${min} and ${max}.`);
  }
  return value;
}

// Error messages name the variable only: the value may contain credentials.
function requireAuthUrl(raw, name, appEnv) {
  if (raw.length === 0) {
    throw new Error(`Invalid ${name}: required when AUTH_MODE=verified.`);
  }
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`Invalid ${name}: must be an absolute https URL.`);
  }
  const localHttp = appEnv !== 'production'
    && url.protocol === 'http:'
    && ['localhost', '127.0.0.1'].includes(url.hostname);
  if (url.protocol !== 'https:' && !localHttp) {
    throw new Error(`Invalid ${name}: must use https.`);
  }
  if (url.username || url.password || url.hash) {
    throw new Error(`Invalid ${name}: must not contain credentials or a fragment.`);
  }
}

export function loadConfig(env = process.env) {
  const appEnv = String(env.APP_ENV ?? 'development').trim();
  if (!APP_ENVS.has(appEnv)) {
    throw new Error(`Invalid APP_ENV: expected one of development, test, production.`);
  }

  const port = env.PORT === undefined || String(env.PORT).trim() === ''
    ? 3000
    : parsePositiveInt(env.PORT, 'PORT', { min: 1, max: 65535 });

  const databaseUrl = String(env.DATABASE_URL ?? '').trim();
  if (appEnv === 'production' && databaseUrl.length === 0) {
    throw new Error('Invalid DATABASE_URL: required in production.');
  }

  const authMode = String(env.AUTH_MODE ?? 'verified').trim();
  if (!AUTH_MODES.has(authMode)) {
    throw new Error('Invalid AUTH_MODE: expected fixture or verified.');
  }
  if (authMode === 'fixture' && appEnv !== 'development' && appEnv !== 'test') {
    throw new Error('Invalid AUTH_MODE: fixture mode is only allowed in development or test.');
  }

  const importMode = String(env.IMPORT_MODE ?? 'disabled').trim();
  if (!IMPORT_MODES.has(importMode)) {
    throw new Error('Invalid IMPORT_MODE: expected fixture, disabled, or approved_reader.');
  }
  if (importMode === 'fixture' && appEnv !== 'development' && appEnv !== 'test') {
    throw new Error('Invalid IMPORT_MODE: fixture mode is only allowed in development or test.');
  }

  const rawPosting = String(env.POSTING_ENABLED ?? 'false').trim();
  if (rawPosting !== 'true' && rawPosting !== 'false') {
    throw new Error('Invalid POSTING_ENABLED: expected true or false.');
  }
  const postingEnabled = rawPosting === 'true';

  if (env.STALE_AFTER_SECONDS === undefined || String(env.STALE_AFTER_SECONDS).trim() === '') {
    throw new Error('Invalid STALE_AFTER_SECONDS: required positive integer.');
  }
  const staleAfterSeconds = parsePositiveInt(env.STALE_AFTER_SECONDS, 'STALE_AFTER_SECONDS');

  const allowedOrigins = String(env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const neonAuthBaseUrl = String(env.NEON_AUTH_BASE_URL ?? '').trim();
  const neonAuthJwksUrl = String(env.NEON_AUTH_JWKS_URL ?? '').trim();

  if (authMode === 'verified') {
    requireAuthUrl(neonAuthBaseUrl, 'NEON_AUTH_BASE_URL', appEnv);
    requireAuthUrl(neonAuthJwksUrl, 'NEON_AUTH_JWKS_URL', appEnv);
  }

  return Object.freeze({
    appEnv,
    port,
    databaseUrl,
    authMode,
    importMode,
    postingEnabled,
    staleAfterSeconds,
    allowedOrigins: Object.freeze(allowedOrigins),
    neonAuthBaseUrl,
    neonAuthJwksUrl
  });
}
