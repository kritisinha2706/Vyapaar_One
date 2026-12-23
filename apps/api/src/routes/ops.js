import { Router } from 'express';
import { AppError } from '../middleware/errorHandler.js';

const READ_ROLES = new Set(['OWNER', 'ACCOUNTANT', 'YARD', 'SALES']);
const INVENTORY_WRITE_ROLES = new Set(['OWNER', 'ACCOUNTANT', 'YARD']);
const ORDER_WRITE_ROLES = new Set(['OWNER', 'ACCOUNTANT', 'SALES']);
const ORDER_APPROVE_ROLES = new Set(['OWNER', 'ACCOUNTANT']);
const OWNER_ONLY = new Set(['OWNER']);

function requireCompanyQuery(req) {
  const company = req.query?.company;
  if (typeof company !== 'string' || company.trim().length === 0) {
    throw new AppError(400, 'INVALID_QUERY', 'company query parameter is required.');
  }
  return company.trim();
}

function optionalQuery(req, name) {
  const raw = req.query?.[name];
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    throw new AppError(400, 'INVALID_QUERY', `${name} query parameter must be non-empty.`);
  }
  return raw.trim();
}

function getIdempotencyKey(req) {
  const raw = req.header('idempotency-key');
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

async function requireMembership(req, identityRepo, companyCode, allowedRoles) {
  if (req.auth?.isImporter) {
    throw new AppError(403, 'FORBIDDEN', 'Importer identity cannot access operations endpoints.');
  }

  const resolved = await identityRepo.resolveMembership({
    authSubject: req.auth.subject,
    companyCode,
  });

  if (!resolved || !resolved.membership?.active) {
    throw new AppError(403, 'FORBIDDEN', 'Access denied for the requested company.');
  }
  if (!allowedRoles.has(resolved.membership.role)) {
    throw new AppError(403, 'FORBIDDEN', 'Role is not permitted for this operation.');
  }

  return {
    companyId: resolved.company.id,
    role: resolved.membership.role,
    actorRef: resolved.user.authSubject,
  };
}

export function createOpsRouter({ identityRepo, inventoryService, ordersService }) {
  const router = Router();

  // --- Inventory (S07) ---
  router.get('/inventory/balances', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, READ_ROLES);
      const result = await inventoryService.listBalances({
        companyId: m.companyId,
        godown: optionalQuery(req, 'godown'),
        sku: optionalQuery(req, 'sku'),
      });
      res.status(200).json({ company: companyCode, ...result });
    } catch (err) {
      next(err);
    }
  });

  router.get('/inventory/movements', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, READ_ROLES);
      const result = await inventoryService.listMovements({
        companyId: m.companyId,
        godown: optionalQuery(req, 'godown'),
        sku: optionalQuery(req, 'sku'),
      });
      res.status(200).json({ company: companyCode, ...result });
    } catch (err) {
      next(err);
    }
  });

  router.post('/inventory/opening', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, INVENTORY_WRITE_ROLES);
      const result = await inventoryService.recordOpening({
        companyId: m.companyId,
        ...req.body,
        actorRef: m.actorRef,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/inventory/damage', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, INVENTORY_WRITE_ROLES);
      const result = await inventoryService.recordDamage({
        companyId: m.companyId,
        ...req.body,
        actorRef: m.actorRef,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/inventory/dispose-damage', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, INVENTORY_WRITE_ROLES);
      const result = await inventoryService.disposeDamage({
        companyId: m.companyId,
        ...req.body,
        actorRef: m.actorRef,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/inventory/rebuild-check', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, INVENTORY_WRITE_ROLES);
      const result = await inventoryService.rebuildCheck({ companyId: m.companyId });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/purchase-orders', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, INVENTORY_WRITE_ROLES);
      const result = await inventoryService.createPurchaseOrder({
        companyId: m.companyId,
        ...req.body,
        actorRef: m.actorRef,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/purchase-orders/:id/receipts', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, INVENTORY_WRITE_ROLES);
      const result = await inventoryService.receivePurchaseOrder({
        companyId: m.companyId,
        poId: req.params.id,
        ...req.body,
        actorRef: m.actorRef,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/transfers', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, INVENTORY_WRITE_ROLES);
      const result = await inventoryService.createTransfer({
        companyId: m.companyId,
        ...req.body,
        actorRef: m.actorRef,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/transfers/:id/ship', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, INVENTORY_WRITE_ROLES);
      const result = await inventoryService.shipTransfer({
        companyId: m.companyId,
        transferId: req.params.id,
        ...req.body,
        actorRef: m.actorRef,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/transfers/:id/receive', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, INVENTORY_WRITE_ROLES);
      const result = await inventoryService.receiveTransfer({
        companyId: m.companyId,
        transferId: req.params.id,
        ...req.body,
        actorRef: m.actorRef,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/counts', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, INVENTORY_WRITE_ROLES);
      const result = await inventoryService.createCount({
        companyId: m.companyId,
        ...req.body,
        actorRef: m.actorRef,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/counts/:id/approve', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, INVENTORY_WRITE_ROLES);
      const result = await inventoryService.approveCount({
        companyId: m.companyId,
        countId: req.params.id,
        actorRef: m.actorRef,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  // --- Orders & Pricing (S08) ---
  router.get('/orders', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, READ_ROLES);
      const result = await ordersService.listOrders({
        companyId: m.companyId,
        partyCode: optionalQuery(req, 'party'),
        status: optionalQuery(req, 'status'),
      });
      res.status(200).json({ company: companyCode, ...result });
    } catch (err) {
      next(err);
    }
  });

  router.get('/orders/:id', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, READ_ROLES);
      const result = await ordersService.getOrder({
        companyId: m.companyId,
        orderId: req.params.id,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, ORDER_WRITE_ROLES);
      const result = await ordersService.createOrder({
        companyId: m.companyId,
        ...req.body,
        actorRef: m.actorRef,
        idempotencyKey: getIdempotencyKey(req),
      });
      res.status(result.replayed ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders/:id/submit', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, ORDER_WRITE_ROLES);
      const result = await ordersService.submitOrder({
        companyId: m.companyId,
        orderId: req.params.id,
        expectedVersion: req.body?.expectedVersion,
        actorRef: m.actorRef,
        idempotencyKey: getIdempotencyKey(req),
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders/:id/approve', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, ORDER_APPROVE_ROLES);
      const result = await ordersService.approveOrder({
        companyId: m.companyId,
        orderId: req.params.id,
        expectedVersion: req.body?.expectedVersion,
        exceptionDecision: req.body?.exceptionDecision ?? null,
        actorRef: m.actorRef,
        role: m.role,
        idempotencyKey: getIdempotencyKey(req),
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders/:id/cancel-remainder', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, ORDER_WRITE_ROLES);
      const result = await ordersService.cancelRemainder({
        companyId: m.companyId,
        orderId: req.params.id,
        expectedVersion: req.body?.expectedVersion,
        reason: req.body?.reason ?? null,
        actorRef: m.actorRef,
        idempotencyKey: getIdempotencyKey(req),
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/pricing', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, OWNER_ONLY);
      const result = await ordersService.setPrice({
        companyId: m.companyId,
        ...req.body,
        actorRef: m.actorRef,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/dealer-terms', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, OWNER_ONLY);
      const result = await ordersService.setDealerTerms({
        companyId: m.companyId,
        ...req.body,
        actorRef: m.actorRef,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
