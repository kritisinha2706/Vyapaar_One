import { requestJson } from './api.js';

export function fetchInventoryBalances({ token, company, godown, sku, signal }) {
  const qs = new URLSearchParams({ company });
  if (godown && godown.trim()) qs.set('godown', godown.trim());
  if (sku && sku.trim()) qs.set('sku', sku.trim());
  return requestJson(`/v1/inventory/balances?${qs}`, { token, signal });
}

export function runRebuildCheck({ token, company, idempotencyKey, signal }) {
  return requestJson('/v1/inventory/rebuild-check', {
    method: 'POST',
    token,
    body: { company },
    idempotencyKey,
    signal,
  });
}

export function recordOpeningStock({ token, company, payload, idempotencyKey, signal }) {
  return requestJson('/v1/inventory/opening', {
    method: 'POST',
    token,
    body: { company, ...payload },
    idempotencyKey,
    signal,
  });
}

export function createPurchaseOrder({ token, company, payload, idempotencyKey, signal }) {
  return requestJson('/v1/purchase-orders', {
    method: 'POST',
    token,
    body: { company, ...payload },
    idempotencyKey,
    signal,
  });
}

export function receivePurchaseOrder({ token, company, poId, payload, idempotencyKey, signal }) {
  const safeId = encodeURIComponent(String(poId).trim());
  return requestJson(`/v1/purchase-orders/${safeId}/receipts`, {
    method: 'POST',
    token,
    body: { company, ...payload },
    idempotencyKey,
    signal,
  });
}

export function fetchOrders({ token, company, signal }) {
  const qs = new URLSearchParams({ company });
  return requestJson(`/v1/orders?${qs}`, { token, signal });
}

export function createOrder({ token, company, payload, idempotencyKey, signal }) {
  return requestJson('/v1/orders', {
    method: 'POST',
    token,
    body: { company, ...payload },
    idempotencyKey,
    signal,
  });
}

export function submitOrder({ token, company, orderId, expectedVersion, idempotencyKey, signal }) {
  const safeId = encodeURIComponent(String(orderId).trim());
  return requestJson(`/v1/orders/${safeId}/submit`, {
    method: 'POST',
    token,
    body: { company, expectedVersion },
    idempotencyKey,
    signal,
  });
}

export function approveOrder({
  token,
  company,
  orderId,
  expectedVersion,
  exceptionReason,
  idempotencyKey,
  signal,
}) {
  const safeId = encodeURIComponent(String(orderId).trim());
  const body = { company, expectedVersion };
  if (exceptionReason && exceptionReason.trim()) {
    body.exceptionReason = exceptionReason.trim();
  }
  return requestJson(`/v1/orders/${safeId}/approve`, {
    method: 'POST',
    token,
    body,
    idempotencyKey,
    signal,
  });
}

export function cancelOrderRemainder({
  token,
  company,
  orderId,
  expectedVersion,
  reason,
  idempotencyKey,
  signal,
}) {
  const safeId = encodeURIComponent(String(orderId).trim());
  const body = { company, expectedVersion };
  if (reason && reason.trim()) {
    body.reason = reason.trim();
  }
  return requestJson(`/v1/orders/${safeId}/cancel-remainder`, {
    method: 'POST',
    token,
    body,
    idempotencyKey,
    signal,
  });
}
