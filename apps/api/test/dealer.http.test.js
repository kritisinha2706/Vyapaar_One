import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { requestIdMiddleware } from '../src/middleware/requestId.js';
import { createAuthMiddleware } from '../src/middleware/auth.js';
import { AppError, errorHandler } from '../src/middleware/errorHandler.js';
import { createApp } from '../src/app.js';
import { createMemoryPilotRepo } from '../src/repositories/pilotRepo.js';
import { createMemoryOpsRepo } from '../src/repositories/opsRepo.js';
import { createOrdersService } from '../src/services/ordersService.js';
import {
  createDealerAccessStore,
  createDealerRouter,
} from '../src/routes/dealer.js';

const COMPANY_A = {
  id: '00000000-0000-4000-8000-000000000001',
  code: 'VYAPAAR-01',
  displayName: 'VyapaarOne',
  timeZone: 'Asia/Kolkata',
  currency: 'INR',
  active: true,
};

const COMPANY_B = {
  id: '00000000-0000-4000-8000-000000000002',
  code: 'MERIDIAN-02',
  displayName: 'Meridian Retail',
  timeZone: 'Asia/Kolkata',
  currency: 'INR',
  active: true,
};

function createTestIdentityRepo() {
  const companies = [COMPANY_A, COMPANY_B];
  const variants = [
    { id: 'v1', companyId: COMPANY_A.id, sku: 'T12', brand: 'VyapaarOne Core', category: 'TMT', baseUnit: 'kg', active: true },
    { id: 'v2', companyId: COMPANY_A.id, sku: 'C50', brand: 'VyapaarOne Supply', category: 'Cement', baseUnit: 'bag', active: true },
  ];
  const parties = [
    { id: 'p1', companyId: COMPANY_A.id, code: 'D01', legalName: 'Dealer A', kind: 'customer', active: true },
    { id: 'p2', companyId: COMPANY_A.id, code: 'D02', legalName: 'Dealer B', kind: 'customer', active: true },
  ];
  const memberships = new Map([
    [`${COMPANY_A.code}:owner-a`, { role: 'OWNER', active: true }],
    [`${COMPANY_A.code}:sales-1`, { role: 'SALES', active: true }],
    [`${COMPANY_A.code}:dealer-member`, { role: 'DEALER', active: true }],
    [`${COMPANY_B.code}:other-owner`, { role: 'OWNER', active: true }],
  ]);

  return {
    async resolveMembership({ authSubject, companyCode }) {
      const m = memberships.get(`${companyCode}:${authSubject}`);
      const company = companies.find((c) => c.code === companyCode && c.active);
      if (!m || !m.active || !company) return null;
      return {
        user: { id: authSubject, authSubject, displayName: authSubject, disabledAt: null },
        company,
        membership: { id: `m-${authSubject}`, companyId: company.id, userId: authSubject, role: m.role, active: true, allLocations: true },
        godownIds: [],
      };
    },
    async listCompanyContext({ companyCode }) {
      const company = companies.find((c) => c.code === companyCode);
      if (!company) return null;
      return {
        company,
        godowns: [],
        variants: variants.filter((v) => v.companyId === company.id),
        parties: parties.filter((p) => p.companyId === company.id),
      };
    },
  };
}

async function startTestServer() {
  const identityRepo = createTestIdentityRepo();
  const opsRepo = createMemoryOpsRepo();
  const ordersService = createOrdersService({ opsRepo });
  const dealerStore = createDealerAccessStore();

  const tokenMap = new Map([
    ['owner-a', { subject: 'owner-a', isImporter: false }],
    ['sales-1', { subject: 'sales-1', isImporter: false }],
    ['dealer-a', { subject: 'dealer-a', isImporter: false }],
    ['dealer-b', { subject: 'dealer-b', isImporter: false }],
    ['dealer-member', { subject: 'dealer-member', isImporter: false }],
    ['other-owner', { subject: 'other-owner', isImporter: false }],
    ['fixture-importer', { subject: 'fixture-importer', isImporter: true }],
  ]);

  const app = express();
  app.use(express.json());
  app.use(requestIdMiddleware);
  app.use(
    '/v1/dealer',
    createAuthMiddleware({
      authMode: 'verified',
      identityRepo,
      tokenVerifier: async (token) => tokenMap.get(token) ?? null,
    }),
    createDealerRouter({ identityRepo, opsRepo, dealerStore })
  );
  app.use((_req, _res, next) => next(new AppError(404, 'NOT_FOUND', 'Route not found.')));
  app.use(errorHandler);

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function req(method, path, { token = 'owner-a', body } = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = await res.json();
    return { status: res.status, body: json };
  }

  return {
    req,
    opsRepo,
    ordersService,
    dealerStore,
    close: () => new Promise((r) => server.close(r)),
  };
}

test('Invite creation and immediate revocation deny dealer on next request', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  await srv.ordersService.setPrice({ companyId: COMPANY_A.id, sku: 'T12', rate: '60.00', unit: 'kg', actorRef: 'owner-a' });

  const inv = await srv.req('POST', '/v1/dealer/invites?company=VYAPAAR-01', {
    token: 'owner-a',
    body: { partyCode: 'D01', subject: 'dealer-a' },
  });
  assert.equal(inv.status, 201);
  assert.equal(inv.body.invite.status, 'PENDING');
  assert.equal(inv.body.invite.partyCode, 'D01');

  srv.dealerStore.bindDealer({
    companyId: COMPANY_A.id,
    subject: 'dealer-a',
    partyCode: 'D01',
    inviteId: inv.body.invite.id,
  });

  const okCat = await srv.req('GET', '/v1/dealer/catalogue?company=VYAPAAR-01', { token: 'dealer-a' });
  assert.equal(okCat.status, 200);
  assert.equal(okCat.body.items.length, 2);
  const t12 = okCat.body.items.find((i) => i.sku === 'T12');
  assert.equal(t12.rate, '60.00');
  assert.equal(t12.unit, 'kg');
  assert.equal(t12.priceVersion, 1);

  const revoke = await srv.req('POST', `/v1/dealer/invites/${inv.body.invite.id}/revoke?company=VYAPAAR-01`, {
    token: 'owner-a',
  });
  assert.equal(revoke.status, 200);
  assert.equal(revoke.body.invite.status, 'REVOKED');

  const deniedCat = await srv.req('GET', '/v1/dealer/catalogue?company=VYAPAAR-01', { token: 'dealer-a' });
  assert.equal(deniedCat.status, 403);
  const deniedOrders = await srv.req('GET', '/v1/dealer/orders?company=VYAPAAR-01', { token: 'dealer-a' });
  assert.equal(deniedOrders.status, 403);
});

test('T28: Dealer B requesting Dealer A invoice detail, export, and slip metadata is denied with zero leakage', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  srv.dealerStore.bindDealer({ companyId: COMPANY_A.id, subject: 'dealer-a', partyCode: 'D01' });
  srv.dealerStore.bindDealer({ companyId: COMPANY_A.id, subject: 'dealer-b', partyCode: 'D02' });

  const secretInvoice = srv.dealerStore.saveInvoice({
    id: 'dinv-secret-1',
    companyId: COMPANY_A.id,
    partyCode: 'D01',
    invoiceNumber: 'INV-A-999',
    totalAmount: '84500.00',
    status: 'ISSUED',
    exportUrl: 'https://storage.local/secret/inv-a-999.pdf',
    slipUrl: 'https://storage.local/secret/slip-a-999.jpg',
    slipMetadata: {
      vehicleNo: 'OD02AB1234',
      driverName: 'Private Driver',
      weighbridgeSlipNo: 'WB-7788',
    },
  });

  // Dealer A can read their own invoice, export, and slip metadata.
  const own = await srv.req('GET', `/v1/dealer/invoices/${secretInvoice.id}?company=VYAPAAR-01`, { token: 'dealer-a' });
  assert.equal(own.status, 200);
  assert.equal(own.body.invoice.invoiceNumber, 'INV-A-999');

  // Dealer B is denied on detail, export, and slip endpoints with no leaked private data.
  for (const path of [
    `/v1/dealer/invoices/${secretInvoice.id}?company=VYAPAAR-01`,
    `/v1/dealer/invoices/${secretInvoice.id}/export?company=VYAPAAR-01`,
    `/v1/dealer/invoices/${secretInvoice.id}/slip?company=VYAPAAR-01`,
    `/v1/dealer/invoices/${secretInvoice.id}?company=VYAPAAR-01&view=export`,
    `/v1/dealer/invoices/${secretInvoice.id}?company=VYAPAAR-01&view=slip`,
  ]) {
    const res = await srv.req('GET', path, { token: 'dealer-b' });
    assert.equal(res.status, 403);
    assert.equal(res.body.code, 'FORBIDDEN');
    const serialized = JSON.stringify(res.body);
    assert.equal(serialized.includes('INV-A-999'), false);
    assert.equal(serialized.includes('84500.00'), false);
    assert.equal(serialized.includes('inv-a-999.pdf'), false);
    assert.equal(serialized.includes('OD02AB1234'), false);
    assert.equal(serialized.includes('Private Driver'), false);
    assert.equal(serialized.includes('WB-7788'), false);
  }
});

test('T30: Salesperson loses D01 access immediately after assignment revocation', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  await srv.ordersService.setPrice({ companyId: COMPANY_A.id, sku: 'T12', rate: '55.00', unit: 'kg', actorRef: 'owner-a' });
  await srv.ordersService.createOrder({
    companyId: COMPANY_A.id,
    partyCode: 'D01',
    godown: 'A',
    lines: [{ sku: 'T12', qty: '10' }],
    actorRef: 'owner-a',
  });
  await srv.ordersService.createOrder({
    companyId: COMPANY_A.id,
    partyCode: 'D02',
    godown: 'A',
    lines: [{ sku: 'T12', qty: '5' }],
    actorRef: 'owner-a',
  });

  const invA = srv.dealerStore.saveInvoice({
    id: 'dinv-d01',
    companyId: COMPANY_A.id,
    partyCode: 'D01',
    invoiceNumber: 'INV-D01-1',
    totalAmount: '550.00',
  });

  const assign = await srv.req('POST', '/v1/dealer/sales-assignments?company=VYAPAAR-01', {
    token: 'owner-a',
    body: { subject: 'sales-1', partyCode: 'D01' },
  });
  assert.equal(assign.status, 201);

  const ordersBefore = await srv.req('GET', '/v1/dealer/orders?company=VYAPAAR-01', { token: 'sales-1' });
  assert.equal(ordersBefore.status, 200);
  assert.equal(ordersBefore.body.items.length, 1);
  assert.equal(ordersBefore.body.items[0].partyCode, 'D01');

  const invBefore = await srv.req('GET', `/v1/dealer/invoices/${invA.id}?company=VYAPAAR-01`, { token: 'sales-1' });
  assert.equal(invBefore.status, 200);

  const revoke = await srv.req('DELETE', '/v1/dealer/sales-assignments?company=VYAPAAR-01&subject=sales-1&party=D01', {
    token: 'owner-a',
  });
  assert.equal(revoke.status, 200);
  assert.equal(revoke.body.revoked, true);

  const ordersAfter = await srv.req('GET', '/v1/dealer/orders?company=VYAPAAR-01', { token: 'sales-1' });
  assert.equal(ordersAfter.status, 200);
  assert.deepEqual(ordersAfter.body.items, []);

  const directParty = await srv.req('GET', '/v1/dealer/orders?company=VYAPAAR-01&party=D01', { token: 'sales-1' });
  assert.equal(directParty.status, 403);

  const invAfter = await srv.req('GET', `/v1/dealer/invoices/${invA.id}?company=VYAPAAR-01`, { token: 'sales-1' });
  assert.equal(invAfter.status, 403);
});

test('Repeat order revalidates against current rate and flags requiresConfirmation when rate changed', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  srv.dealerStore.bindDealer({ companyId: COMPANY_A.id, subject: 'dealer-a', partyCode: 'D01' });
  srv.dealerStore.bindDealer({ companyId: COMPANY_A.id, subject: 'dealer-b', partyCode: 'D02' });

  await srv.ordersService.setPrice({ companyId: COMPANY_A.id, sku: 'T12', rate: '60.00', unit: 'kg', actorRef: 'owner-a' });
  const created = await srv.ordersService.createOrder({
    companyId: COMPANY_A.id,
    partyCode: 'D01',
    godown: 'A',
    lines: [{ sku: 'T12', qty: '10' }],
    actorRef: 'owner-a',
  });
  const orderId = created.order.id;

  // Same rate: requiresConfirmation is false.
  const same = await srv.req('POST', '/v1/dealer/orders/repeat?company=VYAPAAR-01', {
    token: 'dealer-a',
    body: { orderId },
  });
  assert.equal(same.status, 200);
  assert.equal(same.body.requiresConfirmation, false);
  assert.deepEqual(same.body.changedLines, []);
  assert.equal(same.body.total, '600.00');

  // Change rate -> repeat MUST flag requiresConfirmation with old vs new rate & updated total.
  await srv.ordersService.setPrice({ companyId: COMPANY_A.id, sku: 'T12', rate: '67.50', unit: 'kg', actorRef: 'owner-a' });

  const repriced = await srv.req('POST', '/v1/dealer/orders/repeat?company=VYAPAAR-01', {
    token: 'dealer-a',
    body: { orderId },
  });
  assert.equal(repriced.status, 200);
  assert.equal(repriced.body.requiresConfirmation, true);
  assert.equal(repriced.body.total, '675.00');
  assert.equal(repriced.body.changedLines.length, 1);
  assert.equal(repriced.body.changedLines[0].oldRate, '60.00');
  assert.equal(repriced.body.changedLines[0].newRate, '67.50');
  assert.equal(repriced.body.changedLines[0].oldPriceVersion, 1);
  assert.equal(repriced.body.changedLines[0].newPriceVersion, 2);

  // Dealer B cannot repeat Dealer A's order even knowing orderId.
  const crossDealer = await srv.req('POST', '/v1/dealer/orders/repeat?company=VYAPAAR-01', {
    token: 'dealer-b',
    body: { orderId },
  });
  assert.equal(crossDealer.status, 403);
});

test('Cross-company access, party spoofing, and fixture-importer are denied with 403', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  srv.dealerStore.bindDealer({ companyId: COMPANY_A.id, subject: 'dealer-a', partyCode: 'D01' });

  const crossCo = await srv.req('GET', '/v1/dealer/catalogue?company=VYAPAAR-01', { token: 'other-owner' });
  assert.equal(crossCo.status, 403);

  const importer = await srv.req('GET', '/v1/dealer/catalogue?company=VYAPAAR-01', { token: 'fixture-importer' });
  assert.equal(importer.status, 403);

  // Dealer A attempting to spoof party=D02 in query is denied.
  const spoof = await srv.req('GET', '/v1/dealer/orders?company=VYAPAAR-01&party=D02', { token: 'dealer-a' });
  assert.equal(spoof.status, 403);

  // Non-admin dealer cannot create invites or sales assignments.
  const dealerInvite = await srv.req('POST', '/v1/dealer/invites?company=VYAPAAR-01', {
    token: 'dealer-a',
    body: { partyCode: 'D01' },
  });
  assert.equal(dealerInvite.status, 403);

  const dealerAssign = await srv.req('POST', '/v1/dealer/sales-assignments?company=VYAPAAR-01', {
    token: 'dealer-a',
    body: { subject: 'sales-1', partyCode: 'D01' },
  });
  assert.equal(dealerAssign.status, 403);
});

test('Active DEALER membership requires an active dealer binding', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  const withoutBinding = await srv.req('GET', '/v1/dealer/catalogue?company=VYAPAAR-01', { token: 'dealer-member' });
  assert.equal(withoutBinding.status, 403);

  srv.dealerStore.bindDealer({ companyId: COMPANY_A.id, subject: 'dealer-member', partyCode: 'D01' });

  const withBinding = await srv.req('GET', '/v1/dealer/catalogue?company=VYAPAAR-01', { token: 'dealer-member' });
  assert.equal(withBinding.status, 200);
  assert.equal(withBinding.body.partyCode, 'D01');
});

test('POST /v1/dealer/orders forces bound party for DEALER and enforces SALES assignment', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  await srv.ordersService.setPrice({ companyId: COMPANY_A.id, sku: 'T12', rate: '60.00', unit: 'kg', actorRef: 'owner-a' });
  srv.dealerStore.bindDealer({ companyId: COMPANY_A.id, subject: 'dealer-a', partyCode: 'D01' });

  // DEALER spoofing partyCode D02 still creates order under bound D01.
  const dealerOrd = await srv.req('POST', '/v1/dealer/orders?company=VYAPAAR-01', {
    token: 'dealer-a',
    body: {
      partyCode: 'D02',
      godown: 'A',
      lines: [{ sku: 'T12', qty: '10' }],
      shipToAddress: 'Dealer Yard 1',
      requestedDate: '2026-06-01',
      freightPayer: 'COMPANY',
    },
  });
  assert.equal(dealerOrd.status, 201);
  assert.equal(dealerOrd.body.order.partyCode, 'D01');
  assert.equal(dealerOrd.body.order.shipToAddress, 'Dealer Yard 1');
  assert.equal(dealerOrd.body.order.requestedDate, '2026-06-01');
  assert.equal(dealerOrd.body.order.freightPayer, 'COMPANY');

  // SALES unassigned to D02 is blocked with 403.
  const salesDenied = await srv.req('POST', '/v1/dealer/orders?company=VYAPAAR-01', {
    token: 'sales-1',
    body: {
      partyCode: 'D02',
      godown: 'A',
      lines: [{ sku: 'T12', qty: '5' }],
    },
  });
  assert.equal(salesDenied.status, 403);

  // Assign SALES to D02 -> succeeds.
  srv.dealerStore.assignSales({ companyId: COMPANY_A.id, subject: 'sales-1', partyCode: 'D02', assignedBy: 'owner-a', now: new Date().toISOString() });
  const salesOk = await srv.req('POST', '/v1/dealer/orders?company=VYAPAAR-01', {
    token: 'sales-1',
    body: {
      partyCode: 'D02',
      godown: 'A',
      lines: [{ sku: 'T12', qty: '5' }],
    },
  });
  assert.equal(salesOk.status, 201);
  assert.equal(salesOk.body.order.partyCode, 'D02');
});

test('Repeat order compares rates numerically across decimal scales', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);

  srv.dealerStore.bindDealer({ companyId: COMPANY_A.id, subject: 'dealer-a', partyCode: 'D01' });
  await srv.ordersService.setPrice({ companyId: COMPANY_A.id, sku: 'T12', rate: '60.00', unit: 'kg', actorRef: 'owner-a' });
  const created = await srv.ordersService.createOrder({
    companyId: COMPANY_A.id,
    partyCode: 'D01',
    godown: 'A',
    lines: [{ sku: 'T12', qty: '10' }],
    actorRef: 'owner-a',
  });
  // Simulate PG returning 6dp rate string on the order snapshot while version matches.
  await srv.opsRepo.saveOrder({
    ...created.order,
    lines: [{ ...created.order.lines[0], rateSnapshot: '60.000000' }],
  });

  const repeat = await srv.req('POST', '/v1/dealer/orders/repeat?company=VYAPAAR-01', {
    token: 'dealer-a',
    body: { orderId: created.order.id },
  });
  assert.equal(repeat.status, 200);
  assert.equal(repeat.body.requiresConfirmation, false);
  assert.deepEqual(repeat.body.changedLines, []);
});

test('Invite acceptance: access only after accept, safe retry, single use, revocation', async (t) => {
  const srv = await startTestServer();
  t.after(srv.close);
  const q = '?company=VYAPAAR-01';
  const catalogue = () => srv.req('GET', `/v1/dealer/catalogue${q}`, { token: 'dealer-a' });
  const accept = (token, as = 'dealer-a') =>
    srv.req('POST', '/v1/dealer/invites/accept', { token: as, body: { token } });
  const create = async () =>
    (await srv.req('POST', `/v1/dealer/invites${q}`, { body: { partyCode: 'D01' } })).body.invite;

  const invite = await create();
  assert.equal((await catalogue()).status, 403);
  assert.equal((await accept('wrong-token')).status, 404);
  assert.equal((await accept(invite.token)).status, 200);
  assert.equal((await accept(invite.token)).status, 200);
  assert.equal((await accept(invite.token, 'dealer-b')).status, 404);
  assert.equal((await catalogue()).status, 200);

  await srv.req('POST', `/v1/dealer/invites/${invite.id}/revoke${q}`);
  assert.equal((await catalogue()).status, 403);
  assert.equal((await accept(invite.token)).status, 410);
});

test('Expired invitation is rejected', () => {
  const store = createDealerAccessStore();
  const { token } = store.createInvite({
    companyId: 'c', partyCode: 'D01', createdBy: 'owner', now: '2026-01-01T00:00:00Z',
  });
  assert.throws(
    () => store.acceptInvite({ token, subject: 'd', now: '2026-01-09T00:00:00Z' }),
    { code: 'INVITE_EXPIRED' },
  );
});

test('full createApp: user with no membership can call POST /v1/dealer/invites/accept', async (t) => {
  const identityRepo = createTestIdentityRepo();
  const opsRepo = createMemoryOpsRepo();
  const dealerStore = createDealerAccessStore();
  const app = createApp({
    config: {
      appEnv: 'test',
      authMode: 'verified',
      importMode: 'disabled',
      postingEnabled: false,
      staleAfterSeconds: 900,
    },
    identityRepo,
    pilotRepo: createMemoryPilotRepo(),
    opsRepo,
    dealerStore,
    tokenVerifier: async (token) => ({ subject: token }),
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const req = async (method, path, { token, body } = {}) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };

  // Owner creates an invite for D01
  const created = await req('POST', '/v1/dealer/invites?company=VYAPAAR-01', {
    token: 'owner-a',
    body: { partyCode: 'D01' },
  });
  assert.equal(created.status, 201);

  // User with NO membership in identityRepo cannot access dealer routes before accept
  const before = await req('GET', '/v1/dealer/catalogue?company=VYAPAAR-01', {
    token: 'new-signup-user',
  });
  assert.equal(before.status, 403);

  // Same user with NO membership can call POST /v1/dealer/invites/accept
  const accepted = await req('POST', '/v1/dealer/invites/accept', {
    token: 'new-signup-user',
    body: { token: created.body.invite.token },
  });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.binding.partyCode, 'D01');
  assert.equal(accepted.body.binding.active, true);

  // After accepting, dealer catalogue access works
  const after = await req('GET', '/v1/dealer/catalogue?company=VYAPAAR-01', {
    token: 'new-signup-user',
  });
  assert.equal(after.status, 200);
});
