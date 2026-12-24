const envApiBaseUrl = import.meta.env?.VITE_API_BASE_URL?.trim();
if (import.meta.env?.PROD && !envApiBaseUrl) {
  console.warn(
    '[vyapaar-web] VITE_API_BASE_URL is not set in production build; falling back to http://localhost:3000.'
  );
}

const API_BASE_URL = (envApiBaseUrl || 'http://localhost:3000').replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(status, code, message, requestId) {
    super(message || 'Request failed');
    this.name = 'ApiError';
    this.status = status;
    this.code = code || 'UNKNOWN_ERROR';
    this.requestId = requestId || null;
  }
}

export function createIdempotencyKey() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const rand = Math.random().toString(36).slice(2, 12);
  return `idem-${Date.now().toString(36)}-${rand}`;
}

export async function requestJson(
  path,
  { method = 'GET', token, body, idempotencyKey, signal } = {}
) {
  const headers = { Accept: 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (method !== 'GET') {
    headers['Content-Type'] = 'application/json';
    headers['Idempotency-Key'] = idempotencyKey || createIdempotencyKey();
  }

  let res;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: method !== 'GET' ? JSON.stringify(body ?? {}) : undefined,
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the API server.');
  }

  let data = null;
  let rawText = '';
  if (typeof res.text === 'function') {
    try {
      rawText = await res.text();
      data = rawText ? JSON.parse(rawText) : null;
    } catch {
      data = null;
    }
  } else if (typeof res.json === 'function') {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const textFallback = rawText ? rawText.trim().slice(0, 200) : '';
    throw new ApiError(
      res.status,
      data?.code || data?.error?.code || `HTTP_${res.status}`,
      data?.message ||
        data?.error?.message ||
        textFallback ||
        res.statusText ||
        `Request failed (${res.status})`,
      data?.requestId || data?.error?.requestId || res.headers?.get('x-request-id')
    );
  }

  return data;
}

export function getSyncStatus({ token, company, signal }) {
  const qs = new URLSearchParams({ company });
  return requestJson(`/v1/sync/status?${qs}`, { token, signal });
}

export function getSyncAttempts({ token, company, signal }) {
  const qs = new URLSearchParams({ company });
  return requestJson(`/v1/sync/attempts?${qs}`, { token, signal });
}

export function getDashboard({ token, company, signal }) {
  const qs = new URLSearchParams({ company });
  return requestJson(`/v1/dashboard?${qs}`, { token, signal });
}

export function getStock({ token, company, yard, sku, signal }) {
  const qs = new URLSearchParams({ company });
  if (yard && yard.trim()) qs.set('yard', yard.trim());
  if (sku && sku.trim()) qs.set('sku', sku.trim());
  return requestJson(`/v1/stock?${qs}`, { token, signal });
}

export function getOpenBills({ token, company, party, signal }) {
  const safeParty = encodeURIComponent(party.trim());
  const qs = new URLSearchParams({ company });
  return requestJson(`/v1/parties/${safeParty}/open-bills?${qs}`, { token, signal });
}
