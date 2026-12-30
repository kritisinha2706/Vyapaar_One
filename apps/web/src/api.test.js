import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, createIdempotencyKey, requestJson } from './api.js';

function mockFetch(impl) {
  const original = globalThis.fetch;
  globalThis.fetch = impl;
  return () => {
    globalThis.fetch = original;
  };
}

test('requestJson maps top-level { code, message, requestId } errors into ApiError', async () => {
  const restore = mockFetch(async () => ({
    ok: false,
    status: 409,
    headers: new Headers({ 'x-request-id': 'hdr-1' }),
    json: async () => ({
      code: 'NO_SNAPSHOT',
      message: 'Waiting for import.',
      requestId: 'req-top-1',
    }),
  }));

  try {
    await assert.rejects(
      () => requestJson('/v1/dashboard?company=VYAPAAR-01', { token: 'fixture-owner' }),
      (err) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.status, 409);
        assert.equal(err.code, 'NO_SNAPSHOT');
        assert.equal(err.message, 'Waiting for import.');
        assert.equal(err.requestId, 'req-top-1');
        return true;
      }
    );
  } finally {
    restore();
  }
});

test('requestJson maps nested { error: { code, message } } errors and header requestId', async () => {
  const restore = mockFetch(async () => ({
    ok: false,
    status: 422,
    headers: new Headers({ 'x-request-id': 'hdr-nested-2' }),
    json: async () => ({
      error: {
        code: 'INVALID_QTY',
        message: 'Quantity must be positive.',
      },
    }),
  }));

  try {
    await assert.rejects(
      () => requestJson('/v1/orders', { method: 'POST', token: 'fixture-owner', body: { qty: '0' } }),
      (err) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.status, 422);
        assert.equal(err.code, 'INVALID_QTY');
        assert.equal(err.message, 'Quantity must be positive.');
        assert.equal(err.requestId, 'hdr-nested-2');
        return true;
      }
    );
  } finally {
    restore();
  }
});

test('requestJson passes caller-provided Idempotency-Key through verbatim', async () => {
  let seenHeaders = null;
  const restore = mockFetch(async (_url, init) => {
    seenHeaders = init.headers;
    return {
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => ({ ok: true }),
    };
  });

  try {
    const res = await requestJson('/v1/orders', {
      method: 'POST',
      token: 'fixture-owner',
      body: { company: 'VYAPAAR-01' },
      idempotencyKey: 'retry-key-123',
    });
    assert.deepEqual(res, { ok: true });
    assert.equal(seenHeaders['Idempotency-Key'], 'retry-key-123');
    assert.equal(seenHeaders.Authorization, 'Bearer fixture-owner');
    assert.equal(seenHeaders['Content-Type'], 'application/json');
  } finally {
    restore();
  }
});

test('createIdempotencyKey falls back safely when crypto.randomUUID is absent', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', {
    value: {},
    configurable: true,
  });

  try {
    const key = createIdempotencyKey();
    assert.equal(typeof key, 'string');
    assert.ok(key.startsWith('idem-'));
    assert.ok(key.length > 10);
  } finally {
    if (descriptor) {
      Object.defineProperty(globalThis, 'crypto', descriptor);
    }
  }
});
