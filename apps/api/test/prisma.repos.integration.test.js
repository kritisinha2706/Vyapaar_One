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
        assert.equal(invite.status, 'ACTIVE');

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
});
