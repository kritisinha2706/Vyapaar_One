import { randomUUID } from 'node:crypto';
import { AppError } from '../middleware/errorHandler.js';
import { getDbClient, resolveActorMembership, resolveParty, runWithCompanyLock } from '../db/prisma.js';
import { INVITE_TTL_MS, hashInviteToken, newInviteToken } from '../services/inviteToken.js';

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
      const token = newInviteToken();
      const createdAt = now ? new Date(now) : new Date();
      const row = await client.dealerInvite.create({
        data: {
          id,
          companyId,
          partyCode,
          subject: normalizedSubject,
          status: 'PENDING',
          createdBy,
          createdAt,
          revokedAt: null,
          tokenHash: hashInviteToken(token),
          expiresAt: new Date(createdAt.getTime() + INVITE_TTL_MS),
        },
      });
      // The raw token is returned once and never stored. Access is granted only on acceptance.
      return {
        id: row.id,
        companyId: row.companyId,
        partyCode: row.partyCode,
        subject: row.subject,
        status: row.status,
        createdBy: row.createdBy,
        createdAt: row.createdAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
        revokedAt: null,
        token,
      };
    },

    async acceptInvite({ token, subject, now }) {
      const tokenHash = hashInviteToken(token);
      const invalid = () => new AppError(404, 'NOT_FOUND', 'Invalid invitation.');
      const found = await db().dealerInvite.findUnique({ where: { tokenHash } });
      if (!found) throw invalid();
      const { companyId } = found;

      return runWithCompanyLock(prisma, companyId, async () => {
        const tx = db();
        const inv = await tx.dealerInvite.findUnique({ where: { tokenHash } });
        if (!inv || (inv.subject && inv.subject !== subject)) throw invalid();
        if (inv.status === 'REVOKED') {
          throw new AppError(410, 'INVITE_REVOKED', 'Invitation revoked.');
        }
        const current = await this.getDealerBinding(companyId, subject);
        const result = { companyId, subject, partyCode: inv.partyCode, active: true };
        if (inv.status === 'ACTIVE') {
          if (inv.subject === subject && current?.partyCode === inv.partyCode) return result;
          throw new AppError(409, 'INVITE_USED', 'Invitation already used.');
        }
        if (!inv.expiresAt || inv.expiresAt <= new Date(now)) {
          throw new AppError(410, 'INVITE_EXPIRED', 'Invitation expired.');
        }

        const party = await tx.party.findUnique({
          where: { companyId_code: { companyId, code: inv.partyCode } },
        });
        if (!party?.active) throw invalid();

        const user = await tx.user.upsert({
          where: { authSubject: subject },
          update: {},
          create: { authSubject: subject, displayName: inv.partyCode },
        });
        const existing = await tx.membership.findMany({ where: { companyId, userId: user.id } });
        if (user.disabledAt || existing.some((m) => m.role !== 'DEALER' || !m.active)) {
          throw new AppError(403, 'FORBIDDEN', 'This account cannot accept the invitation.');
        }
        if (current && current.partyCode !== inv.partyCode) {
          throw new AppError(409, 'CONFLICT', 'Account is already linked to another party.');
        }
        const membership = existing[0]
          ?? await tx.membership.create({ data: { companyId, userId: user.id, role: 'DEALER' } });
        if (!current) {
          await tx.partyAccess.create({
            data: { companyId, membershipId: membership.id, partyId: party.id, relationship: 'DEALER_BINDING' },
          });
        }
        await tx.dealerInvite.update({
          where: { companyId_id: { companyId, id: inv.id } },
          data: { status: 'ACTIVE', subject, acceptedAt: new Date(now) },
        });
        return result;
      });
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
