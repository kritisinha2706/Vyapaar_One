import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { requestIdMiddleware } from '../src/middleware/requestId.js';
import { createAuthMiddleware } from '../src/middleware/auth.js';
import { AppError, errorHandler } from '../src/middleware/errorHandler.js';
import { createMemoryIdentityRepo } from '../src/repositories/identityRepo.js';
import { createMemoryOpsRepo } from '../src/repositories/opsRepo.js';
import { createInventoryService } from '../src/services/inventoryService.js';
import { createOrdersService } from '../src/services/ordersService.js';
import { createOpsRouter } from '../src/routes/ops.js';

async function startTestServer() {
  const identityRepo = createMemoryIdentityRepo();
  const opsRepo = createMemoryOpsRepo();
  const inventoryService = createInventoryService({ opsRepo });
  const ordersService = createOrdersService({ opsRepo });

  const app = express();
  app.use(express.json());
  app.use(requestIdMiddleware);
  app.use(
    '/v1',
    createAuthMiddleware({ authMode: 'fixture', identityRepo }),
    createOpsRouter({ identityRepo, inventoryService, ordersService })
  );
  app.use((_req, _res, next) => next(new AppError(404, 'NOT_FOUND', 'Route not found.')));
  app.use(errorHandler);

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function req(method, path, { token = 'fixture-owner', body, headers = {} } = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = await res.json();
    return { status: res.status, body: json };
  }

  return { server, req, close: () => new Promise((r) => server.close(r)) };
}

test('T13: PO receipt splits damaged/available, tracks pending, and rejects duplicate supplierDoc', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  const po = await srv.req('POST', '/v1/purchase-orders?company=VYAPAAR-01', {
    body: { godown: 'A', sku: 'C50', orderedQty: '500', supplier: 'S01' },
  });
  assert.equal(po.status, 201);
  const poId = po.body.purchaseOrder.id;

  const rcv = await srv.req('POST', `/v1/purchase-orders/${poId}/receipts?company=VYAPAAR-01`, {
    body: { supplierDoc: 'INV-1001', acceptedQty: '495', damagedQty: '10' },
  });
  assert.equal(rcv.status, 201);
  assert.equal(rcv.body.balance.available, '485');
  assert.equal(rcv.body.balance.damaged, '10');
  assert.equal(rcv.body.purchaseOrder.pending, '5');

  const movsBefore = await srv.req('GET', '/v1/inventory/movements?company=VYAPAAR-01&sku=C50');
  const dup = await srv.req('POST', `/v1/purchase-orders/${poId}/receipts?company=VYAPAAR-01`, {
    body: { supplierDoc: 'INV-1001', acceptedQty: '495', damagedQty: '10' },
  });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.code, 'DUPLICATE_RECEIPT');

  const movsAfter = await srv.req('GET', '/v1/inventory/movements?company=VYAPAAR-01&sku=C50');
  assert.equal(movsAfter.body.items.length, movsBefore.body.items.length);
});

test('T14: Transfer ship and partial damaged receipt leaves 95 sellable, 3 damaged, 2 in transit', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  await srv.req('POST', '/v1/inventory/opening?company=VYAPAAR-01', {
    body: { godown: 'A', sku: 'SHEET-1', sellable: '100' },
  });

  const trf = await srv.req('POST', '/v1/transfers?company=VYAPAAR-01', {
    body: { sourceGodown: 'A', destinationGodown: 'B', sku: 'SHEET-1', qty: '100' },
  });
  assert.equal(trf.status, 201);
  const trfId = trf.body.transfer.id;

  const ship = await srv.req('POST', `/v1/transfers/${trfId}/ship?company=VYAPAAR-01`, {
    body: { qty: '100' },
  });
  assert.equal(ship.status, 200);
  assert.equal(ship.body.sourceBalance.sellable, '0');
  assert.equal(ship.body.destinationBalance.inTransit, '100');

  const rcv = await srv.req('POST', `/v1/transfers/${trfId}/receive?company=VYAPAAR-01`, {
    body: { receivedQty: '98', damagedQty: '3' },
  });
  assert.equal(rcv.status, 200);
  assert.equal(rcv.body.destinationBalance.sellable, '95');
  assert.equal(rcv.body.destinationBalance.damaged, '3');
  assert.equal(rcv.body.destinationBalance.inTransit, '2');
});

test('T15: 7-event inventory sequence passes rebuild-check with zero mismatches', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  // 1. Opening
  await srv.req('POST', '/v1/inventory/opening?company=VYAPAAR-01', {
    body: { godown: 'A', sku: 'T12', sellable: '500' },
  });
  // 2. PO created
  const po = await srv.req('POST', '/v1/purchase-orders?company=VYAPAAR-01', {
    body: { godown: 'A', sku: 'T12', orderedQty: '200' },
  });
  // 3. PO received with damage
  await srv.req('POST', `/v1/purchase-orders/${po.body.purchaseOrder.id}/receipts?company=VYAPAAR-01`, {
    body: { supplierDoc: 'GRN-7', acceptedQty: '190', damagedQty: '10' },
  });
  // 4. Mark additional damage
  await srv.req('POST', '/v1/inventory/damage?company=VYAPAAR-01', {
    body: { godown: 'A', sku: 'T12', qty: '5' },
  });
  // 5. Dispose part of damaged stock
  await srv.req('POST', '/v1/inventory/dispose-damage?company=VYAPAAR-01', {
    body: { godown: 'A', sku: 'T12', qty: '4' },
  });
  // 6. Transfer out from A -> B
  const trf = await srv.req('POST', '/v1/transfers?company=VYAPAAR-01', {
    body: { sourceGodown: 'A', destinationGodown: 'B', sku: 'T12', qty: '50' },
  });
  await srv.req('POST', `/v1/transfers/${trf.body.transfer.id}/ship?company=VYAPAAR-01`, {
    body: { qty: '50' },
  });
  // 7. Receive transfer at B
  await srv.req('POST', `/v1/transfers/${trf.body.transfer.id}/receive?company=VYAPAAR-01`, {
    body: { receivedQty: '48', damagedQty: '2' },
  });

  const check = await srv.req('POST', '/v1/inventory/rebuild-check?company=VYAPAAR-01');
  assert.equal(check.status, 200);
  assert.equal(check.body.ok, true);
  assert.deepEqual(check.body.mismatches, []);
});

test('Stock count denies self-approval and accepts approval by a different user', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  await srv.req('POST', '/v1/inventory/opening?company=VYAPAAR-01', {
    body: { godown: 'A', sku: 'T12', sellable: '100' },
  });

  const cnt = await srv.req('POST', '/v1/counts?company=VYAPAAR-01', {
    token: 'fixture-accountant',
    body: { godown: 'A', sku: 'T12', countedQty: '97' },
  });
  assert.equal(cnt.status, 201);
  const countId = cnt.body.count.id;

  const selfApprove = await srv.req('POST', `/v1/counts/${countId}/approve?company=VYAPAAR-01`, {
    token: 'fixture-accountant',
  });
  assert.equal(selfApprove.status, 403);
  assert.equal(selfApprove.body.code, 'SELF_APPROVAL_FORBIDDEN');

  const otherApprove = await srv.req('POST', `/v1/counts/${countId}/approve?company=VYAPAAR-01`, {
    token: 'fixture-owner',
  });
  assert.equal(otherApprove.status, 200);
  assert.equal(otherApprove.body.balance.sellable, '97');
});

test('T16: Concurrent approvals competing for last 100 kg let exactly one succeed', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  await srv.req('POST', '/v1/inventory/opening?company=VYAPAAR-01', {
    body: { godown: 'A', sku: 'T12', sellable: '100' },
  });
  await srv.req('POST', '/v1/pricing?company=VYAPAAR-01', {
    body: { sku: 'T12', rate: '60.00', unit: 'kg' },
  });

  const o1 = await srv.req('POST', '/v1/orders?company=VYAPAAR-01', {
    body: { partyCode: 'D01', godown: 'A', lines: [{ sku: 'T12', qty: '100' }] },
  });
  const o2 = await srv.req('POST', '/v1/orders?company=VYAPAAR-01', {
    body: { partyCode: 'D01', godown: 'A', lines: [{ sku: 'T12', qty: '100' }] },
  });

  const s1 = await srv.req('POST', `/v1/orders/${o1.body.order.id}/submit?company=VYAPAAR-01`, {
    body: { expectedVersion: o1.body.order.version },
  });
  const s2 = await srv.req('POST', `/v1/orders/${o2.body.order.id}/submit?company=VYAPAAR-01`, {
    body: { expectedVersion: o2.body.order.version },
  });

  const [a1, a2] = await Promise.all([
    srv.req('POST', `/v1/orders/${o1.body.order.id}/approve?company=VYAPAAR-01`, {
      body: { expectedVersion: s1.body.order.version },
    }),
    srv.req('POST', `/v1/orders/${o2.body.order.id}/approve?company=VYAPAAR-01`, {
      body: { expectedVersion: s2.body.order.version },
    }),
  ]);

  const statuses = [a1.status, a2.status].sort();
  assert.deepEqual(statuses, [200, 409]);
  const failed = a1.status === 409 ? a1 : a2;
  assert.equal(failed.body.code, 'INSUFFICIENT_STOCK');
});

test('T17: Concurrent orders of 70,000 against 100,000 limit allow at most one without OWNER override', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  await srv.req('POST', '/v1/inventory/opening?company=VYAPAAR-01', {
    body: { godown: 'A', sku: 'T12', sellable: '1000' },
  });
  await srv.req('POST', '/v1/pricing?company=VYAPAAR-01', {
    body: { sku: 'T12', rate: '70.00', unit: 'kg' },
  });
  await srv.req('POST', '/v1/dealer-terms?company=VYAPAAR-01', {
    body: { partyCode: 'D01', creditLimit: '100000.00' },
  });

  const o1 = await srv.req('POST', '/v1/orders?company=VYAPAAR-01', {
    body: { partyCode: 'D01', godown: 'A', lines: [{ sku: 'T12', qty: '1000' }] },
  });
  await srv.req('POST', '/v1/inventory/opening?company=VYAPAAR-01', {
    body: { godown: 'A', sku: 'T12', sellable: '1000' },
  });
  const o2 = await srv.req('POST', '/v1/orders?company=VYAPAAR-01', {
    body: { partyCode: 'D01', godown: 'A', lines: [{ sku: 'T12', qty: '1000' }] },
  });

  const s1 = await srv.req('POST', `/v1/orders/${o1.body.order.id}/submit?company=VYAPAAR-01`, {
    body: { expectedVersion: o1.body.order.version },
  });
  const s2 = await srv.req('POST', `/v1/orders/${o2.body.order.id}/submit?company=VYAPAAR-01`, {
    body: { expectedVersion: o2.body.order.version },
  });

  const [a1, a2] = await Promise.all([
    srv.req('POST', `/v1/orders/${o1.body.order.id}/approve?company=VYAPAAR-01`, {
      token: 'fixture-accountant',
      body: { expectedVersion: s1.body.order.version },
    }),
    srv.req('POST', `/v1/orders/${o2.body.order.id}/approve?company=VYAPAAR-01`, {
      token: 'fixture-accountant',
      body: { expectedVersion: s2.body.order.version },
    }),
  ]);

  const statuses = [a1.status, a2.status].sort();
  assert.deepEqual(statuses, [200, 409]);
  const failed = a1.status === 409 ? a1 : a2;
  assert.equal(failed.body.code, 'CREDIT_LIMIT_EXCEEDED');

  // OWNER can explicitly override with a reason.
  const failedId = a1.status === 409 ? o1.body.order.id : o2.body.order.id;
  const failedVer = a1.status === 409 ? s1.body.order.version : s2.body.order.version;
  const override = await srv.req('POST', `/v1/orders/${failedId}/approve?company=VYAPAAR-01`, {
    token: 'fixture-owner',
    body: { expectedVersion: failedVer, exceptionDecision: { reason: 'Festival dispatch approved' } },
  });
  assert.equal(override.status, 200);
});

test('T18: Changing rate after draft creation causes submit to fail with STALE_QUOTE', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  await srv.req('POST', '/v1/pricing?company=VYAPAAR-01', {
    body: { sku: 'T12', rate: '60.00', unit: 'kg' },
  });

  const o = await srv.req('POST', '/v1/orders?company=VYAPAAR-01', {
    body: { partyCode: 'D01', godown: 'A', lines: [{ sku: 'T12', qty: '10' }] },
  });
  assert.equal(o.status, 201);
  assert.equal(o.body.order.totalAmount, '600.00');

  await srv.req('POST', '/v1/pricing?company=VYAPAAR-01', {
    body: { sku: 'T12', rate: '65.00', unit: 'kg' },
  });

  const sub = await srv.req('POST', `/v1/orders/${o.body.order.id}/submit?company=VYAPAAR-01`, {
    body: { expectedVersion: o.body.order.version },
  });
  assert.equal(sub.status, 409);
  assert.equal(sub.body.code, 'STALE_QUOTE');
});

test('Cancel remainder releases reserved stock and idempotency key replays or rejects mismatch', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  await srv.req('POST', '/v1/inventory/opening?company=VYAPAAR-01', {
    body: { godown: 'A', sku: 'T12', sellable: '100' },
  });
  await srv.req('POST', '/v1/pricing?company=VYAPAAR-01', {
    body: { sku: 'T12', rate: '50.00', unit: 'kg' },
  });

  const o1 = await srv.req('POST', '/v1/orders?company=VYAPAAR-01', {
    headers: { 'Idempotency-Key': 'ord-key-1' },
    body: { partyCode: 'D01', godown: 'A', lines: [{ sku: 'T12', qty: '40' }] },
  });
  assert.equal(o1.status, 201);

  const replay = await srv.req('POST', '/v1/orders?company=VYAPAAR-01', {
    headers: { 'Idempotency-Key': 'ord-key-1' },
    body: { partyCode: 'D01', godown: 'A', lines: [{ sku: 'T12', qty: '40' }] },
  });
  assert.equal(replay.status, 200);
  assert.equal(replay.body.replayed, true);
  assert.equal(replay.body.order.id, o1.body.order.id);

  const mismatch = await srv.req('POST', '/v1/orders?company=VYAPAAR-01', {
    headers: { 'Idempotency-Key': 'ord-key-1' },
    body: { partyCode: 'D01', godown: 'A', lines: [{ sku: 'T12', qty: '41' }] },
  });
  assert.equal(mismatch.status, 409);
  assert.equal(mismatch.body.code, 'KEY_REUSED');

  const sub = await srv.req('POST', `/v1/orders/${o1.body.order.id}/submit?company=VYAPAAR-01`, {
    body: { expectedVersion: o1.body.order.version },
  });
  const app = await srv.req('POST', `/v1/orders/${o1.body.order.id}/approve?company=VYAPAAR-01`, {
    body: { expectedVersion: sub.body.order.version },
  });
  assert.equal(app.status, 200);

  const balBefore = await srv.req('GET', '/v1/inventory/balances?company=VYAPAAR-01&godown=A&sku=T12');
  assert.equal(balBefore.body.items[0].reserved, '40');
  assert.equal(balBefore.body.items[0].available, '60');

  const cancel = await srv.req('POST', `/v1/orders/${o1.body.order.id}/cancel-remainder?company=VYAPAAR-01`, {
    body: { expectedVersion: app.body.order.version, reason: 'Dealer cancelled' },
  });
  assert.equal(cancel.status, 200);
  assert.equal(cancel.body.order.status, 'CANCELLED');
  assert.equal(cancel.body.order.exposureAmount, '0.00');

  const balAfter = await srv.req('GET', '/v1/inventory/balances?company=VYAPAAR-01&godown=A&sku=T12');
  assert.equal(balAfter.body.items[0].reserved, '0');
  assert.equal(balAfter.body.items[0].available, '100');
});

test('Cross-company isolation, disabled user, and fixture-importer are denied with 403', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  const other = await srv.req('GET', '/v1/inventory/balances?company=VYAPAAR-01', {
    token: 'fixture-other-owner',
  });
  assert.equal(other.status, 403);

  const disabled = await srv.req('GET', '/v1/orders?company=VYAPAAR-01', {
    token: 'fixture-disabled',
  });
  assert.equal(disabled.status, 403);

  const importer = await srv.req('GET', '/v1/inventory/balances?company=VYAPAAR-01', {
    token: 'fixture-importer',
  });
  assert.equal(importer.status, 403);
});

test('Mass assignment of companyId/actorRef in ops body is ignored and order metadata is persisted', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  const opening = await srv.req('POST', '/v1/inventory/opening?company=VYAPAAR-01', {
    token: 'fixture-accountant',
    body: {
      godown: 'A',
      sku: 'T12',
      sellable: '50',
      companyId: '00000000-0000-4000-8000-000000000002',
      actorRef: 'spoofed-user',
    },
  });
  assert.equal(opening.status, 201);
  assert.equal(opening.body.movement.companyId, '00000000-0000-4000-8000-000000000001');
  assert.equal(opening.body.movement.actorRef, 'fixture-accountant');

  await srv.req('POST', '/v1/pricing?company=VYAPAAR-01', {
    body: { sku: 'T12', rate: '60.00', unit: 'kg' },
  });

  const order = await srv.req('POST', '/v1/orders?company=VYAPAAR-01', {
    body: {
      partyCode: 'D01',
      godown: 'A',
      lines: [{ sku: 'T12', qty: '5' }],
      shipToAddress: 'Plot 12, Bhubaneswar',
      requestedDate: '2026-05-01',
      freightPayer: 'DEALER',
      companyId: '00000000-0000-4000-8000-000000000002',
      actorRef: 'spoofed-user',
    },
  });
  assert.equal(order.status, 201);
  assert.equal(order.body.order.companyId, '00000000-0000-4000-8000-000000000001');
  assert.equal(order.body.order.createdBy, 'fixture-owner');
  assert.equal(order.body.order.shipToAddress, 'Plot 12, Bhubaneswar');
  assert.equal(order.body.order.requestedDate, '2026-05-01');
  assert.equal(order.body.order.freightPayer, 'DEALER');
});
