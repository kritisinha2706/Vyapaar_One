import { randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createPrismaClient } from '../src/db/prisma.js';
import { createPgOpsRepo } from '../src/repositories/pgOpsRepo.js';
import { createPgFinanceRepo } from '../src/repositories/pgFinanceRepo.js';
import { createPgDealerStore } from '../src/repositories/pgDealerStore.js';

describe('Prisma PostgreSQL repos integration', () => {
  it('reads ops, finance, and dealer repos against TEST_DATABASE_URL', async (t) => {
    const connectionString = process.env.TEST_DATABASE_URL || '';
    if (!connectionString) {
      t.skip('PostgreSQL credentials not configured in TEST_DATABASE_URL');
      return;
    }

    const prisma = createPrismaClient(connectionString);
    try {
      const company = await prisma.company.findUnique({ where: { code: 'VYAPAAR-01' } });
      if (!company) {
        t.skip('VYAPAAR-01 company not found in TEST_DATABASE_URL');
        return;
      }

      const companyId = company.id;
      const opsRepo = createPgOpsRepo(prisma);
      const financeRepo = createPgFinanceRepo(prisma);
      const dealerStore = createPgDealerStore(prisma);

      const existingVariant = await prisma.variant.findFirst({ where: { companyId } });
      const existingParty = await prisma.party.findFirst({ where: { companyId } });

      // 1. opsRepo
      const balances = await opsRepo.listBalances({ companyId });
      assert.ok(Array.isArray(balances));

      const orders = await opsRepo.listOrders({ companyId });
      assert.ok(Array.isArray(orders));

      if (existingVariant) {
        const price = await opsRepo.getPrice(companyId, existingVariant.sku);
        assert.ok(price === null || (price.companyId === companyId && price.sku === existingVariant.sku));
      }

      if (existingParty) {
        const terms = await opsRepo.getDealerTerms(companyId, existingParty.code);
        assert.equal(terms.companyId, companyId);
        assert.equal(terms.partyCode, existingParty.code);
      }

      const lockResult = await opsRepo.withCompanyLock(companyId, async () => 'locked');
      assert.equal(lockResult, 'locked');

      // 2. financeRepo
      const [invoices, payments, trips, postingJobs] = await Promise.all([
        financeRepo.listInvoices({ companyId }),
        financeRepo.listPayments({ companyId }),
        financeRepo.listTrips({ companyId }),
        financeRepo.listPostingJobs({ companyId }),
      ]);
      assert.ok(Array.isArray(invoices));
      assert.ok(Array.isArray(payments));
      assert.ok(Array.isArray(trips));
      assert.ok(Array.isArray(postingJobs));

      // 3. dealerStore
      const probeSubject = 'nonexistent-integration-test-subject';
      const assigned = await dealerStore.getAssignedParties(companyId, probeSubject);
      assert.ok(assigned instanceof Set);
      assert.equal(assigned.size, 0);

      const binding = await dealerStore.getDealerBinding(companyId, probeSubject);
      assert.equal(binding, null);

      let createdInviteId = null;
      try {
        const invite = await dealerStore.createInvite({
          companyId,
          partyCode: existingParty?.code ?? 'TEST-PARTY',
          subject: null,
          createdBy: 'integration-test',
          now: new Date().toISOString(),
        });
        createdInviteId = invite.id;
        assert.equal(invite.companyId, companyId);
        assert.equal(invite.status, 'PENDING');

        const revoked = await dealerStore.revokeInvite({
          companyId,
          inviteId: invite.id,
          now: new Date().toISOString(),
        });
        assert.equal(revoked.id, invite.id);
        assert.equal(revoked.status, 'REVOKED');
        assert.ok(revoked.revokedAt);
      } finally {
        if (createdInviteId && prisma.dealerInvite) {
          await prisma.dealerInvite.deleteMany({
            where: { companyId, id: createdInviteId },
          });
        }
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  it('accepts dealer invitations against PostgreSQL (accept, retry, wrong user, revoked, expired, concurrent)', async (t) => {
    const connectionString = process.env.TEST_DATABASE_URL || '';
    if (!connectionString) {
      t.skip('PostgreSQL credentials not configured in TEST_DATABASE_URL');
      return;
    }

    const prisma = createPrismaClient(connectionString);
    const runId = randomUUID().slice(0, 8);
    const subA = `pg-invite-a-${runId}`;
    const subB = `pg-invite-b-${runId}`;
    const subC = `pg-invite-c-${runId}`;
    const subD = `pg-invite-d-${runId}`;
    const createdInviteIds = [];

    try {
      const company = await prisma.company.findUnique({ where: { code: 'VYAPAAR-01' } });
      if (!company) {
        t.skip('VYAPAAR-01 company not found in TEST_DATABASE_URL');
        return;
      }

      const party = await prisma.party.findFirst({ where: { companyId: company.id, active: true } });
      if (!party) {
        t.skip('Active party not found in TEST_DATABASE_URL');
        return;
      }

      const dealerStore = createPgDealerStore(prisma);
      const now = '2027-01-01T10:00:00Z';

      // 1. Accept + same-user retry + wrong user + revoked
      const inv1 = await dealerStore.createInvite({
        companyId: company.id,
        partyCode: party.code,
        subject: null,
        createdBy: 'integration-test',
        now,
      });
      createdInviteIds.push(inv1.id);

      assert.equal(await dealerStore.getDealerBinding(company.id, subA), null);

      const accepted = await dealerStore.acceptInvite({ token: inv1.token, subject: subA, now });
      assert.deepEqual(accepted, {
        companyId: company.id,
        subject: subA,
        partyCode: party.code,
        active: true,
      });
      assert.deepEqual(await dealerStore.getDealerBinding(company.id, subA), accepted);

      // Same-user retry succeeds idempotently
      const retried = await dealerStore.acceptInvite({ token: inv1.token, subject: subA, now });
      assert.deepEqual(retried, accepted);

      // Wrong user cannot accept an already-claimed invite
      await assert.rejects(
        () => dealerStore.acceptInvite({ token: inv1.token, subject: subB, now }),
        (err) => err?.status === 404 && err?.code === 'NOT_FOUND',
      );
      assert.equal(await dealerStore.getDealerBinding(company.id, subB), null);

      // Revoking removes binding and blocks further accepts
      await dealerStore.revokeInvite({ companyId: company.id, inviteId: inv1.id, now });
      assert.equal(await dealerStore.getDealerBinding(company.id, subA), null);
      await assert.rejects(
        () => dealerStore.acceptInvite({ token: inv1.token, subject: subA, now }),
        (err) => err?.status === 410 && err?.code === 'INVITE_REVOKED',
      );

      // 2. Expired invitation
      const invExp = await dealerStore.createInvite({
        companyId: company.id,
        partyCode: party.code,
        subject: null,
        createdBy: 'integration-test',
        now: '2026-01-01T00:00:00Z',
      });
      createdInviteIds.push(invExp.id);

      await assert.rejects(
        () => dealerStore.acceptInvite({ token: invExp.token, subject: subB, now: '2026-01-09T00:00:00Z' }),
        (err) => err?.status === 410 && err?.code === 'INVITE_EXPIRED',
      );

      // 3. Two simultaneous accepts: exactly one succeeds, one fails
      const invRace = await dealerStore.createInvite({
        companyId: company.id,
        partyCode: party.code,
        subject: null,
        createdBy: 'integration-test',
        now,
      });
      createdInviteIds.push(invRace.id);

      const results = await Promise.allSettled([
        dealerStore.acceptInvite({ token: invRace.token, subject: subC, now }),
        dealerStore.acceptInvite({ token: invRace.token, subject: subD, now }),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');
      assert.equal(fulfilled.length, 1);
      assert.equal(rejected.length, 1);
      assert.ok(
        rejected[0].reason?.status === 404 || rejected[0].reason?.status === 409,
        `Expected 404 or 409 for losing concurrent accept, got ${String(rejected[0].reason?.status)}`,
      );

      const winner = fulfilled[0].value.subject;
      const loser = winner === subC ? subD : subC;
      assert.equal((await dealerStore.getDealerBinding(company.id, winner))?.partyCode, party.code);
      assert.equal(await dealerStore.getDealerBinding(company.id, loser), null);
    } finally {
      const subjects = [subA, subB, subC, subD];
      const users = await prisma.user.findMany({ where: { authSubject: { in: subjects } } });
      const userIds = users.map((u) => u.id);
      if (userIds.length > 0) {
        const memberships = await prisma.membership.findMany({ where: { userId: { in: userIds } } });
        const membershipIds = memberships.map((m) => m.id);
        if (membershipIds.length > 0) {
          await prisma.partyAccess.deleteMany({ where: { membershipId: { in: membershipIds } } });
          await prisma.membership.deleteMany({ where: { id: { in: membershipIds } } });
        }
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
      if (createdInviteIds.length > 0) {
        await prisma.dealerInvite.deleteMany({ where: { id: { in: createdInviteIds } } });
      }
      await prisma.$disconnect();
    }
  });
});
