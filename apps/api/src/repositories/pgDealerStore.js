import { randomUUID } from 'node:crypto';
import { AppError } from '../middleware/errorHandler.js';
import { getDbClient, resolveActorMembership, resolveParty } from '../db/prisma.js';

export function createPgDealerStore(prisma) {
  const db = () => getDbClient(prisma);

  return {
    async getDealerBinding(companyId, subject) {
      const client = db();
      const membership = await resolveActorMembership(client, companyId, subject);
      if (!membership) return null;
      const access = await client.partyAccess.findFirst({
        where: { companyId, membershipId: membership.id, relationship: 'DEALER_BINDING' },
        include: { party: true },
        orderBy: { createdAt: 'asc' },
      });
      if (!access) return null;
      return {
        companyId,
        subject,
        partyCode: access.party.code,
        active: true,
      };
    },

    async isSalesAssigned(companyId, subject, partyCode) {
      const client = db();
      const membership = await resolveActorMembership(client, companyId, subject);
      if (!membership) return false;
      const party = await client.party.findUnique({
        where: { companyId_code: { companyId, code: partyCode } },
      });
      if (!party) return false;
      const access = await client.partyAccess.findUnique({
        where: {
          companyId_membershipId_partyId_relationship: {
            companyId,
            membershipId: membership.id,
            partyId: party.id,
            relationship: 'SALES_ASSIGNED',
          },
        },
      });
      return Boolean(access);
    },

    async getAssignedParties(companyId, subject) {
      const client = db();
      const membership = await resolveActorMembership(client, companyId, subject);
      if (!membership) return new Set();
      const rows = await client.partyAccess.findMany({
        where: { companyId, membershipId: membership.id, relationship: 'SALES_ASSIGNED' },
        include: { party: true },
      });
      return new Set(rows.map((r) => r.party.code));
    },

    async createInvite({ companyId, partyCode, subject = null, createdBy, now }) {
      const client = db();
      const id = randomUUID();
      const normalizedSubject = typeof subject === 'string' && subject.trim() ? subject.trim() : null;
      let targetMembership = null;
      if (normalizedSubject) {
        targetMembership = await resolveActorMembership(client, companyId, normalizedSubject);
        if (!targetMembership) {
          throw new AppError(404, 'NOT_FOUND', 'Active membership not found for dealer subject.');
        }
      }
      const row = await client.dealerInvite.create({
        data: {
          id,
          companyId,
          partyCode,
          subject: normalizedSubject,
          status: 'ACTIVE',
          createdBy,
          createdAt: now ? new Date(now) : new Date(),
          revokedAt: null,
        },
      });
      const invite = {
        id: row.id,
        companyId: row.companyId,
        partyCode: row.partyCode,
        subject: row.subject,
        status: row.status,
        createdBy: row.createdBy,
        createdAt: row.createdAt.toISOString(),
        revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
      };

      if (targetMembership) {
        const party = await resolveParty(client, companyId, partyCode);
        await client.partyAccess.upsert({
          where: {
            companyId_membershipId_partyId_relationship: {
              companyId,
              membershipId: targetMembership.id,
              partyId: party.id,
              relationship: 'DEALER_BINDING',
            },
          },
          update: {},
          create: {
            companyId,
            membershipId: targetMembership.id,
            partyId: party.id,
            relationship: 'DEALER_BINDING',
          },
        });
      }

      return invite;
    },

    async revokeInvite({ companyId, inviteId, now }) {
      const client = db();
      const existing = await client.dealerInvite.findUnique({
        where: { companyId_id: { companyId, id: inviteId } },
      });
      if (!existing) return null;
      const row = await client.dealerInvite.update({
        where: { companyId_id: { companyId, id: inviteId } },
        data: {
          status: 'REVOKED',
          revokedAt: now ? new Date(now) : new Date(),
        },
      });
      const invite = {
        id: row.id,
        companyId: row.companyId,
        partyCode: row.partyCode,
        subject: row.subject,
        status: row.status,
        createdBy: row.createdBy,
        createdAt: row.createdAt.toISOString(),
        revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
      };

      if (invite.subject && invite.partyCode) {
        const membership = await resolveActorMembership(client, companyId, invite.subject);
        const party = await client.party.findUnique({
          where: { companyId_code: { companyId, code: invite.partyCode } },
        });
        if (membership && party) {
          await client.partyAccess.deleteMany({
            where: {
              companyId,
              membershipId: membership.id,
              partyId: party.id,
              relationship: 'DEALER_BINDING',
            },
          });
        }
      }
      return invite;
    },

    async assignSales({ companyId, subject, partyCode, assignedBy, now }) {
      const client = db();
      const membership = await resolveActorMembership(client, companyId, subject);
      if (!membership) {
        throw new AppError(404, 'NOT_FOUND', 'Active membership not found for sales subject.');
      }
      const party = await resolveParty(client, companyId, partyCode);
      await client.partyAccess.upsert({
        where: {
          companyId_membershipId_partyId_relationship: {
            companyId,
            membershipId: membership.id,
            partyId: party.id,
            relationship: 'SALES_ASSIGNED',
          },
        },
        update: {},
        create: {
          companyId,
          membershipId: membership.id,
          partyId: party.id,
          relationship: 'SALES_ASSIGNED',
        },
      });
      return { companyId, subject, partyCode, assignedBy, assignedAt: now };
    },

    async revokeSales({ companyId, subject, partyCode }) {
      const client = db();
      const membership = await resolveActorMembership(client, companyId, subject);
      if (!membership) return { revoked: false };
      const party = await client.party.findUnique({
        where: { companyId_code: { companyId, code: partyCode } },
      });
      if (!party) return { revoked: false };
      const res = await client.partyAccess.deleteMany({
        where: {
          companyId,
          membershipId: membership.id,
          partyId: party.id,
          relationship: 'SALES_ASSIGNED',
        },
      });
      return { revoked: res.count > 0 };
    },

    async getInvoice(companyId, id) {
      const client = db();
      const row = await client.invoice.findUnique({
        where: { companyId_id: { companyId, id } },
        include: { party: true, lines: { include: { variant: true } } },
      });
      if (!row) return null;
      return {
        id: row.id,
        companyId: row.companyId,
        partyCode: row.party.code,
        invoiceNumber: row.number,
        totalAmount: row.total.toFixed(2),
        status: row.state,
        issuedOn: row.issuedOn.toISOString().slice(0, 10),
        dueOn: row.dueOn ? row.dueOn.toISOString().slice(0, 10) : null,
        exportUrl: null,
        slipUrl: null,
        slipMetadata: null,
        lines: row.lines.map((l) => ({
          id: l.id,
          sku: l.variant.sku,
          qty: l.quantity.toFixed(6),
          unit: l.unit,
          rate: l.rate.toFixed(6),
          amount: l.amount.toFixed(2),
        })),
      };
    },
  };
}
