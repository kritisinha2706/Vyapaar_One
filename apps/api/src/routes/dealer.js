import { Router } from 'express';
import { formatDecimal, parseDecimal } from '@vyapaar/domain';
import { AppError } from '../middleware/errorHandler.js';
import {
  MONEY_SCALE,
  QTY_SCALE,
  computeLineAmountBig,
  requireText,
} from '../services/validation.js';
import { createOrdersService } from '../services/ordersService.js';
import { INVITE_TTL_MS, hashInviteToken, newInviteToken } from '../services/inviteToken.js';

const ADMIN_ROLES = new Set(['OWNER', 'ADMIN']);

function requireCompanyQuery(req) {
  const company = req.query?.company;
  if (typeof company !== 'string' || company.trim().length === 0) {
    throw new AppError(400, 'INVALID_QUERY', 'company query parameter is required.');
  }
  return company.trim();
}

// DEV/TEST ONLY: In-memory store for Phase 7 (S11) dealer invites, sales assignments, and invoices.
export function createDealerAccessStore() {
  const invites = new Map(); // id -> invite
  const dealerAssignments = new Map(); // subject -> Set<partyCode>
  const assignmentCompanies = new Map(); // `${companyId}:${subject}` -> Set<partyCode>
  const dealerBindings = new Map(); // `${companyId}:${subject}` -> { companyId, subject, partyCode, inviteId, active }
  const dealerInvoices = new Map(); // id -> invoice with export/slip proof metadata

  let seq = 0;
  const nextId = (prefix) => {
    seq += 1;
    return `${prefix}-${seq}`;
  };

  const bindingKey = (companyId, subject) => `${companyId}:${subject}`;

  return {
    invites,
    dealerAssignments,
    dealerInvoices,

    createInvite({ companyId, partyCode, subject = null, createdBy, now }) {
      const id = nextId('inv');
      const token = newInviteToken();
      const invite = {
        tokenHash: hashInviteToken(token),
        expiresAt: new Date(Date.parse(now) + INVITE_TTL_MS).toISOString(),
        id,
        companyId,
        partyCode,
        subject: typeof subject === 'string' && subject.trim() ? subject.trim() : null,
        status: 'PENDING',
        createdBy,
        createdAt: now,
        revokedBy: null,
        revokedAt: null,
      };
      invites.set(id, invite);
      const { tokenHash, ...publicInvite } = invite;
      return { ...publicInvite, token };
    },

    acceptInvite({ token, subject, now }) {
      const tokenHash = hashInviteToken(token);
      const inv = [...invites.values()].find((i) => i.tokenHash === tokenHash);
      if (!inv || (inv.subject && inv.subject !== subject)) {
        throw new AppError(404, 'NOT_FOUND', 'Invalid invitation.');
      }
      if (inv.status === 'REVOKED') throw new AppError(410, 'INVITE_REVOKED', 'Invitation revoked.');
      const { companyId, partyCode } = inv;
      const key = bindingKey(companyId, subject);
      const current = dealerBindings.get(key);
      const result = { companyId, subject, partyCode, active: true };
      if (inv.status === 'ACTIVE') {
        if (inv.subject === subject && current?.active && current.partyCode === partyCode) return result;
        throw new AppError(409, 'INVITE_USED', 'Invitation already used.');
      }
      if (Date.parse(inv.expiresAt) <= Date.parse(now)) {
        throw new AppError(410, 'INVITE_EXPIRED', 'Invitation expired.');
      }
      if (current?.active && current.partyCode !== partyCode) {
        throw new AppError(409, 'CONFLICT', 'Account is already linked to another party.');
      }
      dealerBindings.set(key, { ...result, inviteId: inv.id });
      invites.set(inv.id, { ...inv, subject, status: 'ACTIVE' });
      return result;
    },

    // Helper for tests/dev flows to activate a dealer subject against a company & party.
    bindDealer({ companyId, subject, partyCode, inviteId = null }) {
      const record = { companyId, subject, partyCode, inviteId, active: true };
      dealerBindings.set(bindingKey(companyId, subject), record);
      if (inviteId && invites.has(inviteId)) {
        const inv = invites.get(inviteId);
        invites.set(inviteId, { ...inv, subject, status: 'ACTIVE' });
      }
      return { ...record };
    },

    getDealerBinding(companyId, subject) {
      const b = dealerBindings.get(bindingKey(companyId, subject));
      return b ? { ...b } : null;
    },

    revokeInvite({ companyId, inviteId, revokedBy, now }) {
      const invite = invites.get(inviteId);
      if (!invite || invite.companyId !== companyId) return null;

      const updated = {
        ...invite,
        status: 'REVOKED',
        revokedBy,
        revokedAt: now,
      };
      invites.set(inviteId, updated);

      // Immediately revoke any dealer binding tied to this invite or its subject.
      for (const [k, b] of dealerBindings.entries()) {
        if (b.companyId !== companyId) continue;
        if (b.inviteId === inviteId || (updated.subject && b.subject === updated.subject)) {
          dealerBindings.set(k, { ...b, active: false });
        }
      }
      const { tokenHash, ...publicInvite } = updated;
      return publicInvite;
    },

    assignSales({ companyId, subject, partyCode, assignedBy, now }) {
      let globalSet = dealerAssignments.get(subject);
      if (!globalSet) {
        globalSet = new Set();
        dealerAssignments.set(subject, globalSet);
      }
      globalSet.add(partyCode);

      const ck = bindingKey(companyId, subject);
      let companySet = assignmentCompanies.get(ck);
      if (!companySet) {
        companySet = new Set();
        assignmentCompanies.set(ck, companySet);
      }
      companySet.add(partyCode);

      return { companyId, subject, partyCode, active: true, assignedBy, assignedAt: now };
    },

    revokeSales({ companyId, subject, partyCode }) {
      const ck = bindingKey(companyId, subject);
      const companySet = assignmentCompanies.get(ck);
      if (companySet) {
        companySet.delete(partyCode);
      }

      // Only remove from global subject -> Set<partyCode> if no other company retains it.
      let retainedElsewhere = false;
      for (const [key, set] of assignmentCompanies.entries()) {
        if (key.endsWith(`:${subject}`) && set.has(partyCode)) {
          retainedElsewhere = true;
          break;
        }
      }
      if (!retainedElsewhere) {
        dealerAssignments.get(subject)?.delete(partyCode);
      }
      return { revoked: true, companyId, subject, partyCode };
    },

    getAssignedParties(companyId, subject) {
      const set = assignmentCompanies.get(bindingKey(companyId, subject));
      return set ? new Set(set) : new Set();
    },

    isSalesAssigned(companyId, subject, partyCode) {
      return assignmentCompanies.get(bindingKey(companyId, subject))?.has(partyCode) ?? false;
    },

    saveInvoice(invoice) {
      const id = invoice.id ?? nextId('dinv');
      const record = { ...invoice, id };
      dealerInvoices.set(id, structuredClone(record));
      return structuredClone(record);
    },

    getInvoice(companyId, id) {
      const inv = dealerInvoices.get(id);
      if (!inv || inv.companyId !== companyId) return null;
      return structuredClone(inv);
    },
  };
}

async function resolveCompanyContext(identityRepo, companyCode) {
  const ctx = await identityRepo.listCompanyContext({ companyCode });
  if (!ctx || !ctx.company?.active) {
    throw new AppError(403, 'FORBIDDEN', 'Access denied for the requested company.');
  }
  return ctx;
}

async function resolveActor(req, identityRepo, dealerStore, companyCode) {
  if (req.auth?.isImporter) {
    throw new AppError(403, 'FORBIDDEN', 'Importer identity cannot access dealer endpoints.');
  }

  const companyCtx = await resolveCompanyContext(identityRepo, companyCode);
  const companyId = companyCtx.company.id;
  const subject = req.auth.subject;

  const membership = await identityRepo.resolveMembership({ authSubject: subject, companyCode });
  if (membership?.membership?.active) {
    const role = membership.membership.role;
    if (ADMIN_ROLES.has(role) || role === 'SALES') {
      return { companyCtx, companyId, subject, role, partyCode: null };
    }
    if (role !== 'DEALER') {
      throw new AppError(403, 'FORBIDDEN', 'Role is not permitted for dealer endpoints.');
    }
  }

  const binding = await dealerStore.getDealerBinding(companyId, subject);
  if (!binding || !binding.active) {
    throw new AppError(403, 'FORBIDDEN', 'Access denied for the requested company.');
  }

  return { companyCtx, companyId, subject, role: 'DEALER', partyCode: binding.partyCode };
}

function assertAdmin(actor) {
  if (!ADMIN_ROLES.has(actor.role)) {
    throw new AppError(403, 'FORBIDDEN', 'Only OWNER or ADMIN may perform this action.');
  }
}

async function assertPartyAccess(actor, dealerStore, partyCode) {
  if (ADMIN_ROLES.has(actor.role)) return;
  if (actor.role === 'DEALER') {
    if (actor.partyCode !== partyCode) {
      throw new AppError(403, 'FORBIDDEN', 'Access denied.');
    }
    return;
  }
  if (actor.role === 'SALES') {
    if (!await dealerStore.isSalesAssigned(actor.companyId, actor.subject, partyCode)) {
      throw new AppError(403, 'FORBIDDEN', 'Access denied.');
    }
    return;
  }
  throw new AppError(403, 'FORBIDDEN', 'Access denied.');
}

function requireActiveParty(companyCtx, partyCode) {
  const party = companyCtx.parties.find((p) => p.code === partyCode && p.active);
  if (!party) {
    throw new AppError(404, 'NOT_FOUND', 'Party not found.');
  }
  return party;
}

export function createDealerRouter({
  identityRepo,
  opsRepo,
  dealerStore,
  ordersService = null,
  clock = () => new Date(),
}) {
  const router = Router();
  const nowIso = () => clock().toISOString();
  const resolvedOrders = ordersService ?? createOrdersService({ opsRepo, clock });

  router.post('/invites', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const actor = await resolveActor(req, identityRepo, dealerStore, companyCode);
      assertAdmin(actor);

      const partyCode = requireText(req.body?.partyCode, 'partyCode');
      requireActiveParty(actor.companyCtx, partyCode);

      const invite = await dealerStore.createInvite({
        companyId: actor.companyId,
        partyCode,
        subject: req.body?.subject ?? null,
        createdBy: actor.subject,
        now: nowIso(),
      });
      res.status(201).json({ invite });
    } catch (err) {
      next(err);
    }
  });

  // No resolveActor here: a newly invited dealer has no membership yet.
  router.post('/invites/accept', async (req, res, next) => {
    try {
      if (req.auth?.isImporter) {
        throw new AppError(403, 'FORBIDDEN', 'Importer identity cannot access dealer endpoints.');
      }
      const binding = await dealerStore.acceptInvite({
        token: requireText(req.body?.token, 'token'),
        subject: req.auth.subject,
        now: nowIso(),
      });
      res.status(200).json({ binding });
    } catch (err) {
      next(err);
    }
  });

  router.post('/invites/:id/revoke', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const actor = await resolveActor(req, identityRepo, dealerStore, companyCode);
      assertAdmin(actor);

      const invite = await dealerStore.revokeInvite({
        companyId: actor.companyId,
        inviteId: req.params.id,
        revokedBy: actor.subject,
        now: nowIso(),
      });
      if (!invite) {
        throw new AppError(404, 'NOT_FOUND', 'Invite not found.');
      }
      res.status(200).json({ invite });
    } catch (err) {
      next(err);
    }
  });

  router.post('/sales-assignments', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const actor = await resolveActor(req, identityRepo, dealerStore, companyCode);
      assertAdmin(actor);

      const subject = requireText(req.body?.subject, 'subject');
      const partyCode = requireText(req.body?.partyCode, 'partyCode');
      requireActiveParty(actor.companyCtx, partyCode);

      const assignment = await dealerStore.assignSales({
        companyId: actor.companyId,
        subject,
        partyCode,
        assignedBy: actor.subject,
        now: nowIso(),
      });
      res.status(201).json({ assignment });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/sales-assignments', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const actor = await resolveActor(req, identityRepo, dealerStore, companyCode);
      assertAdmin(actor);

      const subject = requireText(req.query?.subject, 'subject');
      const partyCode = requireText(req.query?.party, 'party');

      const result = await dealerStore.revokeSales({
        companyId: actor.companyId,
        subject,
        partyCode,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/catalogue', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const actor = await resolveActor(req, identityRepo, dealerStore, companyCode);

      const items = [];
      const byCategory = {};
      for (const v of actor.companyCtx.variants) {
        if (!v.active) continue;
        const price = await opsRepo.getPrice(actor.companyId, v.sku);
        const entry = {
          sku: v.sku,
          brand: v.brand,
          category: v.category,
          unit: price?.unit ?? v.baseUnit,
          rate: price?.rate ?? null,
          priceVersion: price?.version ?? null,
        };
        items.push(entry);
        if (!byCategory[v.category]) {
          byCategory[v.category] = [];
        }
        byCategory[v.category].push(entry);
      }

      res.status(200).json({ company: companyCode, partyCode: actor.partyCode, items, byCategory });
    } catch (err) {
      next(err);
    }
  });

  router.get('/orders', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const actor = await resolveActor(req, identityRepo, dealerStore, companyCode);
      const requestedParty = typeof req.query?.party === 'string' && req.query.party.trim()
        ? req.query.party.trim()
        : undefined;

      if (actor.role === 'DEALER') {
        if (requestedParty && requestedParty !== actor.partyCode) {
          throw new AppError(403, 'FORBIDDEN', 'Access denied.');
        }
        const items = await opsRepo.listOrders({
          companyId: actor.companyId,
          partyCode: actor.partyCode,
        });
        res.status(200).json({ company: companyCode, items });
        return;
      }

      if (actor.role === 'SALES') {
        const assigned = await dealerStore.getAssignedParties(actor.companyId, actor.subject);
        if (requestedParty) {
          if (!assigned.has(requestedParty)) {
            throw new AppError(403, 'FORBIDDEN', 'Access denied.');
          }
          const items = await opsRepo.listOrders({
            companyId: actor.companyId,
            partyCode: requestedParty,
          });
          res.status(200).json({ company: companyCode, items });
          return;
        }
        if (assigned.size === 0) {
          res.status(200).json({ company: companyCode, items: [] });
          return;
        }
        const all = await opsRepo.listOrders({ companyId: actor.companyId });
        const items = all.filter((o) => assigned.has(o.partyCode));
        res.status(200).json({ company: companyCode, items });
        return;
      }

      const items = await opsRepo.listOrders({
        companyId: actor.companyId,
        partyCode: requestedParty,
      });
      res.status(200).json({ company: companyCode, items });
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const actor = await resolveActor(req, identityRepo, dealerStore, companyCode);

      let partyCode;
      if (actor.role === 'DEALER') {
        partyCode = actor.partyCode;
      } else if (actor.role === 'SALES') {
        partyCode = requireText(req.body?.partyCode, 'partyCode');
        if (!(await dealerStore.isSalesAssigned(actor.companyId, actor.subject, partyCode))) {
          throw new AppError(403, 'FORBIDDEN', 'Access denied.');
        }
      } else {
        partyCode = requireText(req.body?.partyCode, 'partyCode');
      }
      requireActiveParty(actor.companyCtx, partyCode);

      const godown =
        typeof req.body?.godown === 'string' && req.body.godown.trim()
          ? req.body.godown.trim()
          : (actor.companyCtx.godowns.find((g) => g.active)?.code ?? 'A');
      const rawKey = req.header('idempotency-key');
      const idempotencyKey = typeof rawKey === 'string' && rawKey.trim() ? rawKey.trim() : undefined;

      const result = await resolvedOrders.createOrder({
        companyId: actor.companyId,
        partyCode,
        godown,
        lines: req.body?.lines,
        shipToAddress: req.body?.shipToAddress,
        requestedDate: req.body?.requestedDate,
        freightPayer: req.body?.freightPayer,
        actorRef: actor.subject,
        idempotencyKey,
      });
      res.status(result.replayed ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  async function handleInvoiceRead(req, res, next, view) {
    try {
      const companyCode = requireCompanyQuery(req);
      const actor = await resolveActor(req, identityRepo, dealerStore, companyCode);

      const invoice = await dealerStore.getInvoice(actor.companyId, req.params.id);
      if (!invoice) {
        throw new AppError(404, 'NOT_FOUND', 'Invoice not found.');
      }

      // T28: Strictly enforce dealer/sales ownership without disclosing any private metadata.
      await assertPartyAccess(actor, dealerStore, invoice.partyCode);

      if (view === 'export') {
        res.status(200).json({
          id: invoice.id,
          exportUrl: invoice.exportUrl ?? null,
          invoiceNumber: invoice.invoiceNumber ?? invoice.id,
        });
        return;
      }
      if (view === 'slip') {
        res.status(200).json({
          id: invoice.id,
          slipUrl: invoice.slipUrl ?? null,
          slipMetadata: invoice.slipMetadata ?? null,
        });
        return;
      }
      res.status(200).json({ invoice });
    } catch (err) {
      next(err);
    }
  }

  router.get('/invoices/:id', (req, res, next) =>
    handleInvoiceRead(req, res, next, req.query?.view)
  );
  router.get('/invoices/:id/export', (req, res, next) =>
    handleInvoiceRead(req, res, next, 'export')
  );
  router.get('/invoices/:id/slip', (req, res, next) =>
    handleInvoiceRead(req, res, next, 'slip')
  );

  router.post('/orders/repeat', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const actor = await resolveActor(req, identityRepo, dealerStore, companyCode);
      const orderId = requireText(req.body?.orderId, 'orderId');

      const prior = await opsRepo.getOrder(actor.companyId, orderId);
      if (!prior) {
        throw new AppError(404, 'NOT_FOUND', 'Order not found.');
      }
      await assertPartyAccess(actor, dealerStore, prior.partyCode);

      const lines = [];
      const changedLines = [];
      let totalBig = 0n;

      for (const line of prior.lines) {
        const current = await opsRepo.getPrice(actor.companyId, line.sku);
        if (!current) {
          throw new AppError(404, 'PRICE_NOT_FOUND', `No active price found for SKU '${line.sku}'.`);
        }

        const qtyBig = parseDecimal(line.qty, QTY_SCALE);
        const newRateBig = parseDecimal(current.rate, MONEY_SCALE);
        const newAmountBig = computeLineAmountBig(qtyBig, newRateBig);
        totalBig += newAmountBig;

        const oldRate = line.rateSnapshot;
        const oldPriceVersion = line.priceVersion;
        const oldAmount = line.amount;
        const newAmount = formatDecimal(newAmountBig, MONEY_SCALE);

        const entry = {
          sku: line.sku,
          qty: line.qty,
          unit: current.unit,
          rate: current.rate,
          priceVersion: current.version,
          amount: newAmount,
        };
        lines.push(entry);

        const rateChanged =
          parseDecimal(String(current.rate), QTY_SCALE) !== parseDecimal(String(oldRate), QTY_SCALE);
        if (rateChanged || current.version !== oldPriceVersion) {
          changedLines.push({
            sku: line.sku,
            qty: line.qty,
            oldRate,
            newRate: current.rate,
            oldPriceVersion,
            newPriceVersion: current.version,
            oldAmount,
            newAmount,
          });
        }
      }

      res.status(200).json({
        requiresConfirmation: changedLines.length > 0,
        orderId: prior.id,
        partyCode: prior.partyCode,
        godown: prior.godown,
        lines,
        changedLines,
        total: formatDecimal(totalBig, MONEY_SCALE),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
