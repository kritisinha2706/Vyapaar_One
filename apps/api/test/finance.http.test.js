import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { requestIdMiddleware } from '../src/middleware/requestId.js';
import { createAuthMiddleware } from '../src/middleware/auth.js';
import { AppError, errorHandler } from '../src/middleware/errorHandler.js';
import { createMemoryIdentityRepo } from '../src/repositories/identityRepo.js';
import { createMemoryOpsRepo } from '../src/repositories/opsRepo.js';
import { createMemoryFinanceRepo } from '../src/repositories/financeRepo.js';
import { createInventoryService } from '../src/services/inventoryService.js';
import { createOrdersService } from '../src/services/ordersService.js';
import { createDispatchService } from '../src/services/dispatchService.js';
import { createAccountingService } from '../src/services/accountingService.js';
import { createOpsRouter } from '../src/routes/ops.js';
import { createFinanceRouter } from '../src/routes/finance.js';

function createFakePostingWriter({ onSubmit, onFind } = {}) {
  const vouchers = new Map(); // correlationRef -> array of voucher records
  let submitCount = 0;

  return {
    vouchers,
    get submitCount() {
      return submitCount;
    },
    seedVoucher(record) {
      const list = vouchers.get(record.correlationRef) ?? [];
      list.push(record);
      vouchers.set(record.correlationRef, list);
    },
    async submit(job) {
      submitCount += 1;
      if (onSubmit) {
        return onSubmit(job, vouchers, submitCount);
      }
      const ref = `TALLY-${submitCount}`;
      const list = vouchers.get(job.correlationRef) ?? [];
      list.push({
        ref,
        correlationRef: job.correlationRef,
        voucherType: job.voucherType,
        partyCode: job.partyCode,
        amount: job.amount,
      });
      vouchers.set(job.correlationRef, list);
      return { confirmedRef: ref };
    },
    async findByCorrelation(correlationRef) {
      if (onFind) {
        return onFind(correlationRef, vouchers);
      }
      return [...(vouchers.get(correlationRef) ?? [])];
    },
  };
}

async function startTestServer({ postingWriter = null, postingEnabled = false } = {}) {
  const identityRepo = createMemoryIdentityRepo();
  const opsRepo = createMemoryOpsRepo();
  const financeRepo = createMemoryFinanceRepo();
  const inventoryService = createInventoryService({ opsRepo });
  const ordersService = createOrdersService({ opsRepo });
  const dispatchService = createDispatchService({ financeRepo, opsRepo });
  const accountingService = createAccountingService({
    financeRepo,
    postingWriter,
    postingEnabled,
  });

  const app = express();
  app.use(express.json());
  app.use(requestIdMiddleware);
  const auth = createAuthMiddleware({ authMode: 'fixture', identityRepo });
  app.use('/v1', auth, createOpsRouter({ identityRepo, inventoryService, ordersService }));
  app.use('/v1', auth, createFinanceRouter({ identityRepo, dispatchService, accountingService }));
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

  return { server, req, opsRepo, financeRepo, close: () => new Promise((r) => server.close(r)) };
}

async function seedApprovedOrder(srv, { openingQty = '1000', orderQty = '500', sku = 'T12', rate = '100.00' } = {}) {
  await srv.req('POST', '/v1/inventory/opening?company=VYAPAAR-01', {
    body: { godown: 'A', sku, sellable: openingQty },
  });
  await srv.req('POST', '/v1/pricing?company=VYAPAAR-01', {
    body: { sku, rate, unit: 'kg' },
  });
  await srv.req('POST', '/v1/dealer-terms?company=VYAPAAR-01', {
    body: { partyCode: 'D01', creditLimit: '500000.00' },
  });

  const created = await srv.req('POST', '/v1/orders?company=VYAPAAR-01', {
    body: { partyCode: 'D01', godown: 'A', lines: [{ sku, qty: orderQty }] },
  });
  assert.equal(created.status, 201);
  const orderId = created.body.order.id;

  const submitted = await srv.req('POST', `/v1/orders/${orderId}/submit?company=VYAPAAR-01`, {
    body: { expectedVersion: created.body.order.version },
  });
  assert.equal(submitted.status, 200);

  const approved = await srv.req('POST', `/v1/orders/${orderId}/approve?company=VYAPAAR-01`, {
    body: { expectedVersion: submitted.body.order.version },
  });
  assert.equal(approved.status, 200);
  return approved.body.order;
}

test('T19: mixed-load weight mismatch returns 422 showing 50 kg unallocated', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  const res = await srv.req('POST', '/v1/dispatches?company=VYAPAAR-01', {
    body: {
      godown: 'A',
      vehicleNo: 'OD-02-AB-1234',
      grossKg: '12850',
      tareKg: '8500',
      lines: [
        { sku: 'T12', qty: '2300' },
        { sku: 'C50', qty: '2000' },
      ],
    },
  });

  assert.equal(res.status, 422);
  assert.equal(res.body.code, 'WEIGHT_ALLOCATION_MISMATCH');
  assert.match(res.body.message, /50 kg unallocated/);
});

test('T20: idempotent dispatch replay creates 1 movement only; stale order version returns 409', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  const order = await seedApprovedOrder(srv, { openingQty: '1000', orderQty: '500' });
  const dispatchPayload = {
    orderId: order.id,
    godown: 'A',
    vehicleNo: 'OD-02-XY-9999',
    grossKg: '8800',
    tareKg: '8500',
    expectedOrderVersion: order.version,
    lines: [{ sku: 'T12', qty: '300' }],
    proofs: [
      {
        storageKey: 'proofs/slip-1.jpg',
        digest: 'sha256:abc123',
        mediaType: 'image/jpeg',
      },
    ],
  };

  const first = await srv.req('POST', '/v1/dispatches?company=VYAPAAR-01', {
    headers: { 'Idempotency-Key': 'dsp-key-1' },
    body: dispatchPayload,
  });
  assert.equal(first.status, 201);
  assert.equal(first.body.trip.netKg, '300');
  assert.equal(first.body.trip.proofs.length, 1);

  const replay = await srv.req('POST', '/v1/dispatches?company=VYAPAAR-01', {
    headers: { 'Idempotency-Key': 'dsp-key-1' },
    body: dispatchPayload,
  });
  assert.equal(replay.status, 200);
  assert.equal(replay.body.replayed, true);
  assert.equal(replay.body.trip.id, first.body.trip.id);

  // Only one DISPATCH movement recorded.
  const movs = await srv.req('GET', '/v1/inventory/movements?company=VYAPAAR-01&sku=T12');
  const dispatchMovs = movs.body.items.filter((m) => m.kind === 'DISPATCH');
  assert.equal(dispatchMovs.length, 1);

  // Same key with different payload -> 409 KEY_REUSED.
  const reused = await srv.req('POST', '/v1/dispatches?company=VYAPAAR-01', {
    headers: { 'Idempotency-Key': 'dsp-key-1' },
    body: { ...dispatchPayload, vehicleNo: 'OD-02-ZZ-0000' },
  });
  assert.equal(reused.status, 409);
  assert.equal(reused.body.code, 'KEY_REUSED');

  // Different key with stale expectedOrderVersion -> 409 VERSION_CONFLICT.
  const stale = await srv.req('POST', '/v1/dispatches?company=VYAPAAR-01', {
    headers: { 'Idempotency-Key': 'dsp-key-2' },
    body: {
      ...dispatchPayload,
      grossKg: '8600',
      lines: [{ sku: 'T12', qty: '100' }],
    },
  });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.code, 'VERSION_CONFLICT');
});

test('T21: excess load over approved order qty returns 409 EXCESS_LOAD_HOLD', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  const order = await seedApprovedOrder(srv, { openingQty: '1000', orderQty: '500' });

  const res = await srv.req('POST', '/v1/dispatches?company=VYAPAAR-01', {
    body: {
      orderId: order.id,
      godown: 'A',
      vehicleNo: 'OD-02-EX-0512',
      grossKg: '9012',
      tareKg: '8500',
      lines: [{ sku: 'T12', qty: '512' }],
    },
  });

  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'EXCESS_LOAD_HOLD');
});

test('T22 & no double stock deduction: dispute leaves stock unchanged and invoice link does not re-deduct', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  const order = await seedApprovedOrder(srv, { openingQty: '1000', orderQty: '500' });

  const dsp = await srv.req('POST', '/v1/dispatches?company=VYAPAAR-01', {
    body: {
      orderId: order.id,
      godown: 'A',
      vehicleNo: 'OD-02-DL-0300',
      grossKg: '8800',
      tareKg: '8500',
      lines: [{ sku: 'T12', qty: '300' }],
    },
  });
  assert.equal(dsp.status, 201);
  const tripId = dsp.body.trip.id;
  const dispatchLineId = dsp.body.trip.dispatchLines[0].id;

  const balAfterDispatch = await srv.req('GET', '/v1/inventory/balances?company=VYAPAAR-01&sku=T12');
  assert.equal(balAfterDispatch.body.items[0].sellable, '700');
  assert.equal(balAfterDispatch.body.items[0].reserved, '200');

  // T22: deliver 290 accepted, 10 disputed -> physical stock unchanged at 700.
  const del = await srv.req('POST', `/v1/dispatches/${tripId}/deliveries?company=VYAPAAR-01`, {
    body: {
      lines: [{ dispatchLineId, acceptedQty: '290', disputedQty: '10', reason: 'Short bundle' }],
    },
  });
  assert.equal(del.status, 201);
  assert.equal(del.body.trip.status, 'DISPUTED');
  assert.equal(del.body.trip.dispatchLines[0].acceptedQty, '290');
  assert.equal(del.body.trip.dispatchLines[0].disputedQty, '10');

  const balAfterDelivery = await srv.req('GET', '/v1/inventory/balances?company=VYAPAAR-01&sku=T12');
  assert.equal(balAfterDelivery.body.items[0].sellable, '700');

  // Invoice link does NOT deduct physical stock again.
  const inv = await srv.req('POST', '/v1/invoices?company=VYAPAAR-01', {
    body: {
      partyCode: 'D01',
      invoiceNo: 'INV-5001',
      lines: [{ sku: 'T12', qty: '300', rate: '100.00' }],
    },
  });
  assert.equal(inv.status, 201);

  const link = await srv.req('POST', `/v1/invoices/${inv.body.invoice.id}/links?company=VYAPAAR-01`, {
    body: { tripId, dispatchLineId, qty: '300' },
  });
  assert.equal(link.status, 201);

  const balAfterLink = await srv.req('GET', '/v1/inventory/balances?company=VYAPAAR-01&sku=T12');
  assert.equal(balAfterLink.body.items[0].sellable, '700');

  // Over-linking rejected with 409.
  const overLink = await srv.req('POST', `/v1/invoices/${inv.body.invoice.id}/links?company=VYAPAAR-01`, {
    body: { tripId, dispatchLineId, qty: '1' },
  });
  assert.equal(overLink.status, 409);
  assert.equal(overLink.body.code, 'OVER_ALLOCATION');
});

test('T24: dropped response after accept moves job to unknown; reconcile confirms without second submit', async (t) => {
  const writer = createFakePostingWriter({
    async onSubmit(job, vouchers) {
      // Simulate external system accepting voucher before dropping HTTP response.
      const list = vouchers.get(job.correlationRef) ?? [];
      list.push({
        ref: 'TALLY-DROP-1',
        correlationRef: job.correlationRef,
        voucherType: job.voucherType,
        partyCode: job.partyCode,
        amount: job.amount,
      });
      vouchers.set(job.correlationRef, list);
      throw new Error('ETIMEDOUT: connection dropped after accept');
    },
  });

  const srv = await startTestServer({ postingWriter: writer, postingEnabled: true });
  t.after(srv.close);

  const prep = await srv.req('POST', '/v1/posting-jobs?company=VYAPAAR-01', {
    token: 'fixture-accountant',
    body: {
      voucherType: 'SALES',
      partyCode: 'D01',
      amount: '30000.00',
      correlationRef: 'CORR-T24-1',
      payload: { invoiceNo: 'INV-5001' },
    },
  });
  assert.equal(prep.status, 201);
  const jobId = prep.body.postingJob.id;

  const approve = await srv.req('POST', `/v1/posting-jobs/${jobId}/approve?company=VYAPAAR-01`, {
    token: 'fixture-owner',
    body: { expectedVersion: prep.body.postingJob.version },
  });
  assert.equal(approve.status, 200);
  assert.equal(approve.body.postingJob.state, 'reviewed');

  const submit = await srv.req('POST', `/v1/posting-jobs/${jobId}/submit?company=VYAPAAR-01`, {
    token: 'fixture-owner',
    body: { expectedVersion: approve.body.postingJob.version },
  });
  assert.equal(submit.status, 200);
  assert.equal(submit.body.postingJob.state, 'unknown');
  assert.equal(writer.submitCount, 1);

  // Cannot auto-resubmit an unknown job.
  const retry = await srv.req('POST', `/v1/posting-jobs/${jobId}/submit?company=VYAPAAR-01`, {
    token: 'fixture-owner',
    body: {},
  });
  assert.equal(retry.status, 409);
  assert.equal(writer.submitCount, 1);

  // Reconcile finds 1 exact match -> confirmed without second submit.
  const rec = await srv.req('POST', `/v1/posting-jobs/${jobId}/reconcile?company=VYAPAAR-01`, {
    token: 'fixture-owner',
  });
  assert.equal(rec.status, 200);
  assert.equal(rec.body.postingJob.state, 'confirmed');
  assert.equal(rec.body.postingJob.confirmedRef, 'TALLY-DROP-1');
  assert.equal(writer.submitCount, 1);
});

test('T25: reconcile with 2 candidates or mismatched amount moves job to conflict', async (t) => {
  const writer = createFakePostingWriter({
    async onSubmit() {
      throw new Error('ECONNRESET: dropped');
    },
  });

  const srv = await startTestServer({ postingWriter: writer, postingEnabled: true });
  t.after(srv.close);

  // Case 1: 2 candidates.
  const p1 = await srv.req('POST', '/v1/posting-jobs?company=VYAPAAR-01', {
    token: 'fixture-accountant',
    body: {
      voucherType: 'SALES',
      partyCode: 'D01',
      amount: '10000.00',
      correlationRef: 'CORR-DUP',
      payload: { invoiceNo: 'INV-DUP' },
    },
  });
  await srv.req('POST', `/v1/posting-jobs/${p1.body.postingJob.id}/approve?company=VYAPAAR-01`, {
    token: 'fixture-owner',
  });
  await srv.req('POST', `/v1/posting-jobs/${p1.body.postingJob.id}/submit?company=VYAPAAR-01`, {
    token: 'fixture-owner',
  });
  writer.seedVoucher({
    ref: 'T-A',
    correlationRef: 'CORR-DUP',
    voucherType: 'SALES',
    partyCode: 'D01',
    amount: '10000.00',
  });
  writer.seedVoucher({
    ref: 'T-B',
    correlationRef: 'CORR-DUP',
    voucherType: 'SALES',
    partyCode: 'D01',
    amount: '10000.00',
  });
  const r1 = await srv.req('POST', `/v1/posting-jobs/${p1.body.postingJob.id}/reconcile?company=VYAPAAR-01`, {
    token: 'fixture-owner',
  });
  assert.equal(r1.status, 200);
  assert.equal(r1.body.postingJob.state, 'conflict');
  assert.equal(r1.body.matchCount, 2);

  // Case 2: 1 candidate with mismatched amount.
  const p2 = await srv.req('POST', '/v1/posting-jobs?company=VYAPAAR-01', {
    token: 'fixture-accountant',
    body: {
      voucherType: 'SALES',
      partyCode: 'D01',
      amount: '25000.00',
      correlationRef: 'CORR-MISMATCH',
      payload: { invoiceNo: 'INV-MIS' },
    },
  });
  await srv.req('POST', `/v1/posting-jobs/${p2.body.postingJob.id}/approve?company=VYAPAAR-01`, {
    token: 'fixture-owner',
  });
  await srv.req('POST', `/v1/posting-jobs/${p2.body.postingJob.id}/submit?company=VYAPAAR-01`, {
    token: 'fixture-owner',
  });
  writer.seedVoucher({
    ref: 'T-MIS',
    correlationRef: 'CORR-MISMATCH',
    voucherType: 'SALES',
    partyCode: 'D01',
    amount: '24000.00',
  });
  const r2 = await srv.req('POST', `/v1/posting-jobs/${p2.body.postingJob.id}/reconcile?company=VYAPAAR-01`, {
    token: 'fixture-owner',
  });
  assert.equal(r2.status, 200);
  assert.equal(r2.body.postingJob.state, 'conflict');
  assert.equal(r2.body.matchCount, 1);

  // Neither conflict job can be resubmitted.
  const res1 = await srv.req('POST', `/v1/posting-jobs/${p1.body.postingJob.id}/submit?company=VYAPAAR-01`, {
    token: 'fixture-owner',
  });
  const res2 = await srv.req('POST', `/v1/posting-jobs/${p2.body.postingJob.id}/submit?company=VYAPAAR-01`, {
    token: 'fixture-owner',
  });
  assert.equal(res1.status, 409);
  assert.equal(res2.status, 409);
});

test('T26: 70,000 receipt allocates 50,000 leaving 20,000 unapplied; concurrent over-allocation fails 409', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  const inv1 = await srv.req('POST', '/v1/invoices?company=VYAPAAR-01', {
    body: {
      partyCode: 'D01',
      invoiceNo: 'INV-A',
      lines: [{ sku: 'T12', qty: '500', rate: '100.00' }],
    },
  });
  const inv2 = await srv.req('POST', '/v1/invoices?company=VYAPAAR-01', {
    body: {
      partyCode: 'D01',
      invoiceNo: 'INV-B',
      lines: [{ sku: 'T12', qty: '250', rate: '100.00' }],
    },
  });

  const pay = await srv.req('POST', '/v1/payments?company=VYAPAAR-01', {
    body: { partyCode: 'D01', amount: '70000.00', reference: 'UTR-1' },
  });
  assert.equal(pay.status, 201);
  const payId = pay.body.payment.id;

  const alloc1 = await srv.req('POST', `/v1/payments/${payId}/allocations?company=VYAPAAR-01`, {
    body: { invoiceId: inv1.body.invoice.id, amount: '50000.00' },
  });
  assert.equal(alloc1.status, 201);
  assert.equal(alloc1.body.payment.unappliedAmount, '20000.00');
  assert.equal(alloc1.body.invoice.status, 'PAID');

  // Two concurrent allocations of 15,000 against 20,000 unapplied: exactly one succeeds, one fails 409.
  const [c1, c2] = await Promise.all([
    srv.req('POST', `/v1/payments/${payId}/allocations?company=VYAPAAR-01`, {
      body: { invoiceId: inv2.body.invoice.id, amount: '15000.00' },
    }),
    srv.req('POST', `/v1/payments/${payId}/allocations?company=VYAPAAR-01`, {
      body: { invoiceId: inv2.body.invoice.id, amount: '15000.00' },
    }),
  ]);
  const statuses = [c1.status, c2.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [201, 409]);

  const list = await srv.req('GET', '/v1/payments?company=VYAPAAR-01');
  assert.equal(list.body.items[0].unappliedAmount, '5000.00');
});

test('T27: maker cannot approve own posting job (403 SELF_APPROVAL_FORBIDDEN)', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  const prep = await srv.req('POST', '/v1/posting-jobs?company=VYAPAAR-01', {
    token: 'fixture-owner',
    body: {
      voucherType: 'RECEIPT',
      partyCode: 'D01',
      amount: '50000.00',
      payload: { reference: 'UTR-1' },
    },
  });
  assert.equal(prep.status, 201);

  const selfApprove = await srv.req(
    'POST',
    `/v1/posting-jobs/${prep.body.postingJob.id}/approve?company=VYAPAAR-01`,
    { token: 'fixture-owner' }
  );
  assert.equal(selfApprove.status, 403);
  assert.equal(selfApprove.body.code, 'SELF_APPROVAL_FORBIDDEN');

  // Default runtime has posting disabled (503 POSTING_DISABLED).
  const otherApprove = await srv.req(
    'POST',
    `/v1/posting-jobs/${prep.body.postingJob.id}/approve?company=VYAPAAR-01`,
    { token: 'fixture-accountant' }
  );
  assert.equal(otherApprove.status, 200);

  const disabledSubmit = await srv.req(
    'POST',
    `/v1/posting-jobs/${prep.body.postingJob.id}/submit?company=VYAPAAR-01`,
    { token: 'fixture-owner' }
  );
  assert.equal(disabledSubmit.status, 503);
  assert.equal(disabledSubmit.body.code, 'POSTING_DISABLED');
});

test('cross-company, disabled, unauth, and importer identities are denied with 403', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  const deniedTokens = [
    'fixture-other-owner',
    'fixture-disabled',
    'fixture-unauth',
    'fixture-importer',
  ];

  for (const token of deniedTokens) {
    const dsp = await srv.req('GET', '/v1/dispatches?company=VYAPAAR-01', { token });
    assert.equal(dsp.status, 403, `Expected 403 on GET /dispatches for ${token}`);

    const inv = await srv.req('GET', '/v1/invoices?company=VYAPAAR-01', { token });
    assert.equal(inv.status, 403, `Expected 403 on GET /invoices for ${token}`);

    const pay = await srv.req('GET', '/v1/payments?company=VYAPAAR-01', { token });
    assert.equal(pay.status, 403, `Expected 403 on GET /payments for ${token}`);

    const jobs = await srv.req('GET', '/v1/posting-jobs?company=VYAPAAR-01', { token });
    assert.equal(jobs.status, 403, `Expected 403 on GET /posting-jobs for ${token}`);
  }
});

test('preparePostingJob payload cannot overwrite validated voucherType, partyCode, or amount', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  const prep = await srv.req('POST', '/v1/posting-jobs?company=VYAPAAR-01', {
    token: 'fixture-accountant',
    body: {
      voucherType: 'SALES',
      partyCode: 'D01',
      amount: '15000.00',
      payload: {
        voucherType: 'CREDIT_NOTE',
        partyCode: 'EVIL',
        amount: '1.00',
        invoiceNo: 'INV-SAFE-1',
      },
    },
  });

  assert.equal(prep.status, 201);
  const job = prep.body.postingJob;
  assert.equal(job.voucherType, 'SALES');
  assert.equal(job.partyCode, 'D01');
  assert.equal(job.amount, '15000.00');
  assert.equal(job.payload.voucherType, 'SALES');
  assert.equal(job.payload.partyCode, 'D01');
  assert.equal(job.payload.amount, '15000.00');
  assert.equal(job.payload.invoiceNo, 'INV-SAFE-1');
});

test('submitPostingJob rejects malformed expectedVersion with 400 INVALID_INPUT', async (t) => {
  const writer = createFakePostingWriter();
  const srv = await startTestServer({ postingWriter: writer, postingEnabled: true });
  t.after(srv.close);

  const prep = await srv.req('POST', '/v1/posting-jobs?company=VYAPAAR-01', {
    token: 'fixture-accountant',
    body: {
      voucherType: 'SALES',
      partyCode: 'D01',
      amount: '5000.00',
      payload: { invoiceNo: 'INV-VER-1' },
    },
  });
  const jobId = prep.body.postingJob.id;
  await srv.req('POST', `/v1/posting-jobs/${jobId}/approve?company=VYAPAAR-01`, {
    token: 'fixture-owner',
    body: { expectedVersion: prep.body.postingJob.version },
  });

  for (const bad of ['1', 0, -2, 1.5]) {
    const res = await srv.req('POST', `/v1/posting-jobs/${jobId}/submit?company=VYAPAAR-01`, {
      token: 'fixture-owner',
      body: { expectedVersion: bad },
    });
    assert.equal(res.status, 400, `Expected 400 for expectedVersion=${JSON.stringify(bad)}`);
    assert.equal(res.body.code, 'INVALID_INPUT');
  }
  assert.equal(writer.submitCount, 0);
});

test('allowExcess requires OWNER (403 for non-OWNER) and cross-party payment allocation returns 409', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  const order = await seedApprovedOrder(srv, { openingQty: '1000', orderQty: '100' });

  const nonOwnerExcess = await srv.req('POST', '/v1/dispatches?company=VYAPAAR-01', {
    token: 'fixture-accountant',
    body: {
      orderId: order.id,
      godown: 'A',
      vehicleNo: 'OD-02-EX-0120',
      grossKg: '8620',
      tareKg: '8500',
      allowExcess: true,
      lines: [{ sku: 'T12', qty: '120' }],
    },
  });
  assert.equal(nonOwnerExcess.status, 403);
  assert.equal(nonOwnerExcess.body.code, 'FORBIDDEN');

  const ownerExcess = await srv.req('POST', '/v1/dispatches?company=VYAPAAR-01', {
    token: 'fixture-owner',
    body: {
      orderId: order.id,
      godown: 'A',
      vehicleNo: 'OD-02-EX-0120',
      grossKg: '8620',
      tareKg: '8500',
      allowExcess: true,
      lines: [{ sku: 'T12', qty: '120' }],
    },
  });
  assert.equal(ownerExcess.status, 201);

  const invD02 = await srv.req('POST', '/v1/invoices?company=VYAPAAR-01', {
    body: {
      partyCode: 'D02',
      invoiceNo: 'INV-D02',
      lines: [{ sku: 'T12', qty: '10', rate: '100.00' }],
    },
  });
  const payD01 = await srv.req('POST', '/v1/payments?company=VYAPAAR-01', {
    body: { partyCode: 'D01', amount: '1000.00' },
  });
  assert.equal(payD01.body.payment.companyId, '00000000-0000-4000-8000-000000000001');

  const mismatchAlloc = await srv.req(
    'POST',
    `/v1/payments/${payD01.body.payment.id}/allocations?company=VYAPAAR-01`,
    {
      body: {
        invoiceId: invD02.body.invoice.id,
        amount: '500.00',
        companyId: '00000000-0000-4000-8000-000000000002',
        paymentId: 'spoofed-pay',
      },
    }
  );
  assert.equal(mismatchAlloc.status, 409);
  assert.equal(mismatchAlloc.body.code, 'PARTY_MISMATCH');
});
