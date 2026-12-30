import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { requestIdMiddleware } from '../src/middleware/requestId.js';
import { createAuthMiddleware } from '../src/middleware/auth.js';
import { AppError, errorHandler } from '../src/middleware/errorHandler.js';
import { createMemoryMembershipRepo, createPgMembershipRepo } from '../src/repositories/membershipRepo.js';
import { createMembershipsRouter } from '../src/routes/memberships.js';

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

async function startTestServer() {
  const companies = [COMPANY_A, COMPANY_B];
  const membershipRepo = createMemoryMembershipRepo({
    initialMemberships: [
      { id: 'm-owner-a', companyId: COMPANY_A.id, userId: 'u-owner-a', authSubject: 'owner-a', displayName: 'Owner A', role: 'OWNER', active: true, allLocations: true },
      { id: 'm-admin-a', companyId: COMPANY_A.id, userId: 'u-admin-a', authSubject: 'admin-a', displayName: 'Admin A', role: 'ADMIN', active: true, allLocations: true },
      { id: 'm-acct-a', companyId: COMPANY_A.id, userId: 'u-acct-a', authSubject: 'acct-a', displayName: 'Acct A', role: 'ACCOUNTANT', active: true, allLocations: true },
      { id: 'm-yard-a', companyId: COMPANY_A.id, userId: 'u-yard-a', authSubject: 'yard-a', displayName: 'Yard A', role: 'YARD', active: true, allLocations: false, godownCodes: ['A'] },
      { id: 'm-owner-b', companyId: COMPANY_B.id, userId: 'u-owner-b', authSubject: 'owner-b', displayName: 'Owner B', role: 'OWNER', active: true, allLocations: true },
    ],
    godownsByCompany: new Map([
      [COMPANY_A.id, new Set(['A', 'B'])],
      [COMPANY_B.id, new Set(['Z'])],
    ]),
  });

  const identityRepo = {
    async resolveMembership({ authSubject, companyCode }) {
      const company = companies.find((c) => c.code === companyCode && c.active);
      if (!company) return null;
      const items = await membershipRepo.listMemberships({ companyId: company.id, active: true });
      const m = items.find((row) => row.authSubject === authSubject);
      if (!m) return null;
      return {
        user: { id: m.userId, authSubject: m.authSubject, displayName: m.displayName, disabledAt: null },
        company,
        membership: { id: m.id, companyId: m.companyId, userId: m.userId, role: m.role, active: m.active, allLocations: m.allLocations },
        godownIds: [],
      };
    },
  };

  const tokenMap = new Map([
    ['owner-a', { subject: 'owner-a', isImporter: false }],
    ['owner-2', { subject: 'owner-2', isImporter: false }],
    ['admin-a', { subject: 'admin-a', isImporter: false }],
    ['acct-a', { subject: 'acct-a', isImporter: false }],
    ['yard-a', { subject: 'yard-a', isImporter: false }],
    ['owner-b', { subject: 'owner-b', isImporter: false }],
    ['importer-1', { subject: 'importer-1', isImporter: true }],
  ]);

  const app = express();
  app.use(express.json());
  app.use(requestIdMiddleware);
  app.use(
    '/v1',
    createAuthMiddleware({
      authMode: 'verified',
      identityRepo,
      tokenVerifier: async (token) => tokenMap.get(token) ?? null,
    }),
    createMembershipsRouter({ identityRepo, membershipRepo })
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
    membershipRepo,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test('OWNER and ADMIN can list memberships with filters; non-admins and importer are denied', async () => {
  const srv = await startTestServer();
  try {
    const ownerList = await srv.req('GET', '/v1/memberships?company=VYAPAAR-01', { token: 'owner-a' });
    assert.equal(ownerList.status, 200);
    assert.equal(ownerList.body.items.length, 4);

    const adminFiltered = await srv.req('GET', '/v1/memberships?company=VYAPAAR-01&role=YARD&active=true', { token: 'admin-a' });
    assert.equal(adminFiltered.status, 200);
    assert.equal(adminFiltered.body.items.length, 1);
    assert.equal(adminFiltered.body.items[0].authSubject, 'yard-a');

    for (const denied of ['acct-a', 'yard-a', 'owner-b', 'importer-1']) {
      const res = await srv.req('GET', '/v1/memberships?company=VYAPAAR-01', { token: denied });
      assert.equal(res.status, 403, `Expected 403 for ${denied}`);
    }
  } finally {
    await srv.close();
  }
});

test('ADMIN cannot grant OWNER, promote to OWNER, or modify/revoke an OWNER membership', async () => {
  const srv = await startTestServer();
  try {
    // ADMIN cannot grant OWNER to self or another user
    const grantOwner = await srv.req('POST', '/v1/memberships?company=VYAPAAR-01', {
      token: 'admin-a',
      body: { authSubject: 'admin-a', role: 'OWNER', allLocations: true },
    });
    assert.equal(grantOwner.status, 403);

    // ADMIN cannot promote an existing membership to OWNER
    const promote = await srv.req('PATCH', '/v1/memberships/m-acct-a?company=VYAPAAR-01', {
      token: 'admin-a',
      body: { role: 'OWNER' },
    });
    assert.equal(promote.status, 403);

    // ADMIN cannot modify an OWNER membership
    const modifyOwner = await srv.req('PATCH', '/v1/memberships/m-owner-a?company=VYAPAAR-01', {
      token: 'admin-a',
      body: { active: false },
    });
    assert.equal(modifyOwner.status, 403);

    // ADMIN cannot revoke an OWNER membership
    const revokeOwner = await srv.req('DELETE', '/v1/memberships/m-owner-a?company=VYAPAAR-01', {
      token: 'admin-a',
    });
    assert.equal(revokeOwner.status, 403);

    // ADMIN CAN grant non-OWNER roles with godown scoping
    const grantSales = await srv.req('POST', '/v1/memberships?company=VYAPAAR-01', {
      token: 'admin-a',
      body: {
        authSubject: 'sales-1',
        displayName: 'Sales Rep 1',
        role: 'SALES',
        allLocations: false,
        godownCodes: ['A', 'B'],
      },
    });
    assert.equal(grantSales.status, 201);
    assert.equal(grantSales.body.membership.role, 'SALES');
    assert.deepEqual(grantSales.body.membership.godownCodes, ['A', 'B']);

    // ADMIN CAN update and revoke non-OWNER memberships
    const salesId = grantSales.body.membership.id;
    const upd = await srv.req('PATCH', `/v1/memberships/${salesId}?company=VYAPAAR-01`, {
      token: 'admin-a',
      body: { godownCodes: ['A'], expectedVersion: 1 },
    });
    assert.equal(upd.status, 200);
    assert.deepEqual(upd.body.membership.godownCodes, ['A']);
    assert.equal(upd.body.membership.version, 2);

    const rev = await srv.req('DELETE', `/v1/memberships/${salesId}?company=VYAPAAR-01`, {
      token: 'admin-a',
    });
    assert.equal(rev.status, 200);
    assert.equal(rev.body.membership.active, false);
  } finally {
    await srv.close();
  }
});

test('OWNER can grant second OWNER, cannot leave company without active OWNER, and audit events are recorded', async () => {
  const srv = await startTestServer();
  try {
    // Cannot revoke the sole active OWNER
    const soleDelete = await srv.req('DELETE', '/v1/memberships/m-owner-a?company=VYAPAAR-01', {
      token: 'owner-a',
    });
    assert.equal(soleDelete.status, 409);
    assert.equal(soleDelete.body.code, 'LAST_OWNER');

    // Cannot demote the sole active OWNER
    const soleDemote = await srv.req('PATCH', '/v1/memberships/m-owner-a?company=VYAPAAR-01', {
      token: 'owner-a',
      body: { role: 'ADMIN' },
    });
    assert.equal(soleDemote.status, 409);
    assert.equal(soleDemote.body.code, 'LAST_OWNER');

    // OWNER grants a second OWNER
    const secondOwner = await srv.req('POST', '/v1/memberships?company=VYAPAAR-01', {
      token: 'owner-a',
      body: { authSubject: 'owner-2', displayName: 'Owner Two', role: 'OWNER', allLocations: true },
    });
    assert.equal(secondOwner.status, 201);

    // Now revoking the first OWNER succeeds
    const revokeFirst = await srv.req('DELETE', '/v1/memberships/m-owner-a?company=VYAPAAR-01', {
      token: 'owner-a',
    });
    assert.equal(revokeFirst.status, 200);
    assert.equal(revokeFirst.body.membership.active, false);

    // Cross-company isolation: OWNER of VYAPAAR-01 cannot touch MERIDIAN-02 membership ID
    const cross = await srv.req('PATCH', '/v1/memberships/m-owner-b?company=VYAPAAR-01', {
      token: 'owner-2',
      body: { active: false },
    });
    assert.equal(cross.status, 404);

    // Unknown godown rejected cleanly
    const badGodown = await srv.req('POST', '/v1/memberships?company=VYAPAAR-01', {
      token: 'owner-2',
      body: { authSubject: 'yard-2', role: 'YARD', allLocations: false, godownCodes: ['NOPE'] },
    });
    assert.equal(badGodown.status, 400);
    assert.equal(badGodown.body.code, 'INVALID_GODOWN');

    // Audit events logged for grant and revoke
    assert.equal(srv.membershipRepo.auditEvents.length, 2);
    assert.equal(srv.membershipRepo.auditEvents[0].action, 'membership.grant');
    assert.equal(srv.membershipRepo.auditEvents[1].action, 'membership.revoke');
  } finally {
    await srv.close();
  }
});

test('grantMembership does not clear disabledAt, overwrite displayName, or reset allLocations when omitted', async () => {
  let upsertUpdateArg = null;
  let membershipUpdateData = null;
  const existingRow = {
    id: 'm-existing',
    companyId: COMPANY_A.id,
    userId: 'u-disabled',
    role: 'YARD',
    active: false,
    allLocations: true,
    version: 1,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    user: { id: 'u-disabled', authSubject: 'sub-disabled', displayName: 'Original Name', disabledAt: new Date('2026-02-01T00:00:00Z') },
    godowns: [],
  };
  const fakePrisma = {
    user: {
      async upsert(args) {
        upsertUpdateArg = args.update;
        return existingRow.user;
      },
    },
    membership: {
      async findUnique() { return existingRow; },
      async update(args) {
        membershipUpdateData = args.data;
        return { ...existingRow, ...args.data, version: 2 };
      },
    },
    auditEvent: {
      async create() { return {}; },
    },
  };
  const pgRepo = createPgMembershipRepo(fakePrisma);
  const res = await pgRepo.grantMembership({
    companyId: COMPANY_A.id,
    authSubject: 'sub-disabled',
    displayName: 'Hijacked Name',
    role: 'YARD',
    actorRef: 'owner-a',
  });
  assert.deepEqual(upsertUpdateArg, {});
  assert.equal(membershipUpdateData.allLocations, true);
  assert.equal(res.membership.displayName, 'Original Name');
});
