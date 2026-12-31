import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { createMemoryIdentityRepo } from '../src/repositories/identityRepo.js';
import { createMemoryPilotRepo } from '../src/repositories/pilotRepo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixturePath = path.resolve(__dirname, '../../../fixtures/batch.json');

async function loadFixtureBatch() {
  return JSON.parse(await readFile(fixturePath, 'utf8'));
}

async function startTestServer({
  importMode = 'fixture',
  authMode = 'fixture',
  checkReady = async () => true,
  initialNow = '2026-12-23T05:05:00Z',
  rateLimitMax
} = {}) {
  let currentNow = initialNow;
  const identityRepo = createMemoryIdentityRepo();
  const pilotRepo = createMemoryPilotRepo();
  const config = Object.freeze({
    appEnv: 'test',
    port: 0,
    databaseUrl: '',
    authMode,
    importMode,
    postingEnabled: false,
    staleAfterSeconds: 900
  });

  const app = createApp({
    config,
    identityRepo,
    pilotRepo,
    checkReady,
    rateLimitMax,
    clock: () => new Date(currentNow)
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    identityRepo,
    pilotRepo,
    setNow(iso) {
      currentNow = iso;
    },
    async close() {
      await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    }
  };
}

function authHeader(token) {
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json'
  };
}

describe('pilot HTTP API', () => {
  it('serves /health/live and /health/ready (200 and 503)', async () => {
    const okCtx = await startTestServer({ checkReady: async () => true });
    try {
      const liveRes = await fetch(`${okCtx.baseUrl}/health/live`);
      assert.equal(liveRes.status, 200);
      assert.deepEqual(await liveRes.json(), { status: 'ok' });

      const readyRes = await fetch(`${okCtx.baseUrl}/health/ready`);
      assert.equal(readyRes.status, 200);
      assert.deepEqual(await readyRes.json(), { status: 'ready' });
    } finally {
      await okCtx.close();
    }

    const downCtx = await startTestServer({ checkReady: async () => false });
    try {
      const readyRes = await fetch(`${downCtx.baseUrl}/health/ready`);
      assert.equal(readyRes.status, 503);
      assert.deepEqual(await readyRes.json(), { status: 'unavailable' });
    } finally {
      await downCtx.close();
    }
  });

  it('T01: returns 409 NO_SNAPSHOT before any batch is published', async () => {
    const ctx = await startTestServer();
    try {
      const res = await fetch(`${ctx.baseUrl}/v1/dashboard?company=VYAPAAR-01`, {
        headers: authHeader('fixture-owner')
      });
      assert.equal(res.status, 409);
      const body = await res.json();
      assert.equal(body.code, 'NO_SNAPSHOT');
      assert.ok(body.requestId);
    } finally {
      await ctx.close();
    }
  });

  it('T02: publishes fixture batch and returns exact Api.md dashboard payload', async () => {
    const ctx = await startTestServer();
    const batch = await loadFixtureBatch();
    try {
      const pubRes = await fetch(`${ctx.baseUrl}/v1/fixture/batches?company=VYAPAAR-01`, {
        method: 'POST',
        headers: authHeader('fixture-importer'),
        body: JSON.stringify(batch)
      });
      assert.equal(pubRes.status, 200);
      assert.deepEqual(await pubRes.json(), { batch: 'INPROD-001', status: 'published' });

      const dashRes = await fetch(`${ctx.baseUrl}/v1/dashboard?company=VYAPAAR-01`, {
        headers: authHeader('fixture-owner')
      });
      assert.equal(dashRes.status, 200);
      assert.deepEqual(await dashRes.json(), {
        meta: {
          company: 'VYAPAAR-01',
          batch: 'INPROD-001',
          cutoff: '2026-12-23T05:00:00Z',
          date: '2026-12-23',
          stale: false,
          fixture: true
        },
        sales: '180000.00',
        purchases: '125000.00',
        outstanding: '120000.00',
        overdue: '60000.00',
        unknownDue: '20000.00'
      });

      const stockRes = await fetch(`${ctx.baseUrl}/v1/stock?company=VYAPAAR-01`, {
        headers: authHeader('fixture-owner')
      });
      assert.equal(stockRes.status, 200);
      const stockBody = await stockRes.json();
      assert.equal(stockBody.items.length, 2);
      assert.equal(stockBody.items[0].sku, 'C50');
      assert.equal(stockBody.items[1].sku, 'T12');

      const billsRes = await fetch(`${ctx.baseUrl}/v1/parties/D01/open-bills?company=VYAPAAR-01`, {
        headers: authHeader('fixture-owner')
      });
      assert.equal(billsRes.status, 200);
      const billsBody = await billsRes.json();
      assert.equal(billsBody.items.length, 3);
      assert.equal(billsBody.items[2].due, null);
    } finally {
      await ctx.close();
    }
  });

  it('T03: replays identical batch idempotently', async () => {
    const ctx = await startTestServer();
    const batch = await loadFixtureBatch();
    try {
      const r1 = await fetch(`${ctx.baseUrl}/v1/fixture/batches?company=VYAPAAR-01`, {
        method: 'POST',
        headers: authHeader('fixture-importer'),
        body: JSON.stringify(batch)
      });
      const r2 = await fetch(`${ctx.baseUrl}/v1/fixture/batches?company=VYAPAAR-01`, {
        method: 'POST',
        headers: authHeader('fixture-importer'),
        body: JSON.stringify(batch)
      });
      assert.equal(r1.status, 200);
      assert.equal(r2.status, 200);
      assert.deepEqual(await r2.json(), { batch: 'INPROD-001', status: 'published' });
    } finally {
      await ctx.close();
    }
  });

  it('T04: rejects changed content under same batch key with 409 KEY_REUSED', async () => {
    const ctx = await startTestServer();
    const batch = await loadFixtureBatch();
    try {
      await fetch(`${ctx.baseUrl}/v1/fixture/batches?company=VYAPAAR-01`, {
        method: 'POST',
        headers: authHeader('fixture-importer'),
        body: JSON.stringify(batch)
      });

      const tampered = structuredClone(batch);
      tampered.stock[0].quantity = '999';
      const res = await fetch(`${ctx.baseUrl}/v1/fixture/batches?company=VYAPAAR-01`, {
        method: 'POST',
        headers: authHeader('fixture-importer'),
        body: JSON.stringify(tampered)
      });
      assert.equal(res.status, 409);
      assert.equal((await res.json()).code, 'KEY_REUSED');

      const stockRes = await fetch(`${ctx.baseUrl}/v1/stock?company=VYAPAAR-01&sku=T12`, {
        headers: authHeader('fixture-owner')
      });
      const stockBody = await stockRes.json();
      assert.equal(stockBody.items[0].quantity, '1000');
    } finally {
      await ctx.close();
    }
  });

  it('T05: rejects unknown SKU with 422 UNKNOWN_MAPPING and keeps prior snapshot', async () => {
    const ctx = await startTestServer();
    const batch = await loadFixtureBatch();
    try {
      await fetch(`${ctx.baseUrl}/v1/fixture/batches?company=VYAPAAR-01`, {
        method: 'POST',
        headers: authHeader('fixture-importer'),
        body: JSON.stringify(batch)
      });

      const badBatch = structuredClone(batch);
      badBatch.batch = 'INPROD-002';
      badBatch.cutoff = '2026-12-23T05:02:00Z';
      badBatch.stock[0].sku = 'UNKNOWN-SKU';

      const res = await fetch(`${ctx.baseUrl}/v1/fixture/batches?company=VYAPAAR-01`, {
        method: 'POST',
        headers: authHeader('fixture-importer'),
        body: JSON.stringify(badBatch)
      });
      assert.equal(res.status, 422);
      assert.equal((await res.json()).code, 'UNKNOWN_MAPPING');

      const statusRes = await fetch(`${ctx.baseUrl}/v1/sync/status?company=VYAPAAR-01`, {
        headers: authHeader('fixture-owner')
      });
      assert.equal(statusRes.status, 200);
      const statusBody = await statusRes.json();
      assert.equal(statusBody.meta.batch, 'INPROD-001');
      assert.equal(statusBody.lastAttempt, 'rejected');
    } finally {
      await ctx.close();
    }
  });

  it('T07: marks snapshot stale after 16 minutes without changing monetary totals', async () => {
    const ctx = await startTestServer();
    const batch = await loadFixtureBatch();
    try {
      await fetch(`${ctx.baseUrl}/v1/fixture/batches?company=VYAPAAR-01`, {
        method: 'POST',
        headers: authHeader('fixture-importer'),
        body: JSON.stringify(batch)
      });

      ctx.setNow('2026-12-23T05:16:00Z');
      const dashRes = await fetch(`${ctx.baseUrl}/v1/dashboard?company=VYAPAAR-01`, {
        headers: authHeader('fixture-owner')
      });
      assert.equal(dashRes.status, 200);
      const body = await dashRes.json();
      assert.equal(body.meta.stale, true);
      assert.equal(body.sales, '180000.00');
      assert.equal(body.outstanding, '120000.00');
    } finally {
      await ctx.close();
    }
  });

  it('T08: rejects older distinct batch from replacing current pointer', async () => {
    const ctx = await startTestServer();
    const batch = await loadFixtureBatch();
    try {
      await fetch(`${ctx.baseUrl}/v1/fixture/batches?company=VYAPAAR-01`, {
        method: 'POST',
        headers: authHeader('fixture-importer'),
        body: JSON.stringify(batch)
      });

      const older = structuredClone(batch);
      older.batch = 'INPROD-000';
      older.cutoff = '2026-12-23T04:00:00Z';

      const res = await fetch(`${ctx.baseUrl}/v1/fixture/batches?company=VYAPAAR-01`, {
        method: 'POST',
        headers: authHeader('fixture-importer'),
        body: JSON.stringify(older)
      });
      assert.equal(res.status, 409);
      assert.equal((await res.json()).code, 'STALE_CUTOFF');

      const dashRes = await fetch(`${ctx.baseUrl}/v1/dashboard?company=VYAPAAR-01`, {
        headers: authHeader('fixture-owner')
      });
      const body = await dashRes.json();
      assert.equal(body.meta.batch, 'INPROD-001');
    } finally {
      await ctx.close();
    }
  });

  it('T10 & T11 & role isolation: denies cross-company, disabled, importer-on-dashboard, and owner-on-fixture', async () => {
    const ctx = await startTestServer();
    const batch = await loadFixtureBatch();
    try {
      await fetch(`${ctx.baseUrl}/v1/fixture/batches?company=VYAPAAR-01`, {
        method: 'POST',
        headers: authHeader('fixture-importer'),
        body: JSON.stringify(batch)
      });

      const crossRes = await fetch(`${ctx.baseUrl}/v1/stock?company=VYAPAAR-01`, {
        headers: authHeader('fixture-other-owner')
      });
      assert.equal(crossRes.status, 403);
      assert.equal((await crossRes.json()).code, 'FORBIDDEN');

      const disabledRes = await fetch(`${ctx.baseUrl}/v1/dashboard?company=VYAPAAR-01`, {
        headers: authHeader('fixture-disabled')
      });
      assert.equal(disabledRes.status, 403);
      assert.equal((await disabledRes.json()).code, 'FORBIDDEN');

      const importerDashRes = await fetch(`${ctx.baseUrl}/v1/dashboard?company=VYAPAAR-01`, {
        headers: authHeader('fixture-importer')
      });
      assert.equal(importerDashRes.status, 403);
      assert.equal((await importerDashRes.json()).code, 'FORBIDDEN');

      const ownerImportRes = await fetch(`${ctx.baseUrl}/v1/fixture/batches?company=VYAPAAR-01`, {
        method: 'POST',
        headers: authHeader('fixture-owner'),
        body: JSON.stringify(batch)
      });
      assert.equal(ownerImportRes.status, 403);
      assert.equal((await ownerImportRes.json()).code, 'FORBIDDEN');

      const unauthRes = await fetch(`${ctx.baseUrl}/v1/dashboard?company=VYAPAAR-01`);
      assert.equal(unauthRes.status, 401);
      assert.equal((await unauthRes.json()).code, 'UNAUTHENTICATED');
    } finally {
      await ctx.close();
    }
  });

  it('hides /v1/fixture/batches when importMode is disabled', async () => {
    const ctx = await startTestServer({ importMode: 'disabled' });
    const batch = await loadFixtureBatch();
    try {
      const res = await fetch(`${ctx.baseUrl}/v1/fixture/batches?company=VYAPAAR-01`, {
        method: 'POST',
        headers: authHeader('fixture-importer'),
        body: JSON.stringify(batch)
      });
      assert.equal(res.status, 404);
      assert.equal((await res.json()).code, 'NOT_FOUND');
    } finally {
      await ctx.close();
    }
  });

  it('lists sync attempts with safe mapping issues and enforces access control', async () => {
    const ctx = await startTestServer();
    const batch = await loadFixtureBatch();
    try {
      const okRes = await fetch(`${ctx.baseUrl}/v1/fixture/batches?company=VYAPAAR-01`, {
        method: 'POST',
        headers: authHeader('fixture-importer'),
        body: JSON.stringify(batch)
      });
      assert.equal(okRes.status, 200);

      const badBatch = structuredClone(batch);
      badBatch.batch = 'INPROD-002';
      badBatch.cutoff = '2026-12-23T05:02:00Z';
      badBatch.stock[0].sku = 'UNKNOWN-SKU';

      const badRes = await fetch(`${ctx.baseUrl}/v1/fixture/batches?company=VYAPAAR-01`, {
        method: 'POST',
        headers: authHeader('fixture-importer'),
        body: JSON.stringify(badBatch)
      });
      assert.equal(badRes.status, 422);

      const attemptsRes = await fetch(`${ctx.baseUrl}/v1/sync/attempts?company=VYAPAAR-01`, {
        headers: authHeader('fixture-owner')
      });
      assert.equal(attemptsRes.status, 200);
      const body = await attemptsRes.json();
      assert.equal(body.company, 'VYAPAAR-01');
      assert.equal(body.items.length, 2);
      assert.equal(body.items[0].batch, 'INPROD-002');
      assert.equal(body.items[0].status, 'rejected');
      assert.equal(body.items[0].failureCode, 'UNKNOWN_MAPPING');
      assert.equal(body.items[0].publishedAt, null);
      assert.ok(body.items[0].createdAt);
      assert.equal(body.items[0].issues.length, 1);
      assert.equal(body.items[0].issues[0].code, 'UNKNOWN_MAPPING');
      assert.equal(body.items[0].issues[0].externalKey, 'UNKNOWN-SKU');
      assert.match(body.items[0].issues[0].safeDetail, /UNKNOWN-SKU/);

      assert.equal(body.items[1].batch, 'INPROD-001');
      assert.equal(body.items[1].status, 'published');
      assert.equal(body.items[1].failureCode, null);
      assert.ok(body.items[1].publishedAt);
      assert.deepEqual(body.items[1].issues, []);

      for (const token of ['fixture-other-owner', 'fixture-importer', 'fixture-disabled']) {
        const deniedRes = await fetch(`${ctx.baseUrl}/v1/sync/attempts?company=VYAPAAR-01`, {
          headers: authHeader(token)
        });
        assert.equal(deniedRes.status, 403);
        assert.equal((await deniedRes.json()).code, 'FORBIDDEN');
      }
    } finally {
      await ctx.close();
    }
  });

  it('handles dev/test CORS preflight only for localhost and 127.0.0.1 origins', async () => {
    const ctx = await startTestServer();
    try {
      const allowed = await fetch(`${ctx.baseUrl}/v1/sync/attempts?company=VYAPAAR-01`, {
        method: 'OPTIONS',
        headers: {
          Origin: 'http://127.0.0.1:5173',
          'Access-Control-Request-Method': 'GET',
          'Access-Control-Request-Headers': 'Authorization, Content-Type, X-Request-Id'
        }
      });
      assert.equal(allowed.status, 204);
      assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://127.0.0.1:5173');
      assert.equal(allowed.headers.get('access-control-allow-methods'), 'GET, POST, PATCH, DELETE, OPTIONS');
      assert.equal(
        allowed.headers.get('access-control-allow-headers'),
        'Authorization, Content-Type, X-Request-Id, Idempotency-Key'
      );

      const disallowed = await fetch(`${ctx.baseUrl}/v1/sync/attempts?company=VYAPAAR-01`, {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://evil.example.com',
          'Access-Control-Request-Method': 'GET'
        }
      });
      assert.equal(disallowed.headers.get('access-control-allow-origin'), null);
    } finally {
      await ctx.close();
    }
  });

  it('sets security headers and rate-limits /v1 requests', async () => {
    const ctx = await startTestServer({ rateLimitMax: 2 });
    try {
      const r1 = await fetch(`${ctx.baseUrl}/v1/dashboard?company=VYAPAAR-01`, {
        headers: authHeader('fixture-owner')
      });
      assert.equal(r1.status, 409);
      assert.equal(r1.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(r1.headers.get('x-frame-options'), 'DENY');
      assert.equal(r1.headers.get('referrer-policy'), 'no-referrer');
      assert.equal(r1.headers.get('x-powered-by'), null);

      const r2 = await fetch(`${ctx.baseUrl}/v1/dashboard?company=VYAPAAR-01`, {
        headers: authHeader('fixture-owner')
      });
      assert.equal(r2.status, 409);

      const r3 = await fetch(`${ctx.baseUrl}/v1/dashboard?company=VYAPAAR-01`, {
        headers: authHeader('fixture-owner')
      });
      assert.equal(r3.status, 429);
      assert.equal((await r3.json()).code, 'RATE_LIMITED');
    } finally {
      await ctx.close();
    }
  });
});
