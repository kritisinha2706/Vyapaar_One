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

  const allLocations = resolved.membership.allLocations !== false;
  let allowedGodowns = null;
  if (!allLocations) {
    const idSet = new Set(resolved.godownIds ?? []);
    const ctx = idSet.size > 0 && typeof identityRepo.listCompanyContext === 'function'
      ? await identityRepo.listCompanyContext({ companyCode })
      : null;
    allowedGodowns = new Set(
      (ctx?.godowns ?? []).filter((g) => idSet.has(g.id)).map((g) => g.code)
    );
  }

  return {
    companyId: resolved.company.id,
    role: resolved.membership.role,
    actorRef: resolved.user.authSubject,
    allLocations,
    allowedGodowns,
  };
}

function assertGodownAllowed(m, godown) {
  if (m.allLocations) return;
  const code = typeof godown === 'string' ? godown.trim() : '';
  if (!code || !m.allowedGodowns.has(code)) {
    throw new AppError(403, 'FORBIDDEN', 'Access denied for the requested godown.');
  }
}

export function createOpsRouter({ identityRepo, inventoryService, ordersService, opsRepo = null }) {
  const router = Router();

  // --- Inventory (S07) ---
  router.get('/inventory/balances', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, READ_ROLES);
      const godown = optionalQuery(req, 'godown');
      if (godown) assertGodownAllowed(m, godown);
      const result = await inventoryService.listBalances({
        companyId: m.companyId,
        godown,
        sku: optionalQuery(req, 'sku'),
      });
      const items = m.allLocations
        ? result.items
        : result.items.filter((item) => m.allowedGodowns.has(item.godown));
      res.status(200).json({ company: companyCode, ...result, items });
    } catch (err) {
      next(err);
    }
  });

  router.get('/inventory/movements', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, READ_ROLES);
      const godown = optionalQuery(req, 'godown');
      if (godown) assertGodownAllowed(m, godown);
      const result = await inventoryService.listMovements({
        companyId: m.companyId,
        godown,
        sku: optionalQuery(req, 'sku'),
      });
      const items = m.allLocations
        ? result.items
        : result.items.filter((item) => m.allowedGodowns.has(item.godown));
      res.status(200).json({ company: companyCode, ...result, items });
    } catch (err) {
      next(err);
    }
  });

  router.post('/inventory/opening', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, INVENTORY_WRITE_ROLES);
      assertGodownAllowed(m, req.body?.godown);
      const result = await inventoryService.recordOpening({
        ...req.body,
        companyId: m.companyId,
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
      assertGodownAllowed(m, req.body?.godown);
      const result = await inventoryService.recordDamage({
        ...req.body,
        companyId: m.companyId,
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
      assertGodownAllowed(m, req.body?.godown);
      const result = await inventoryService.disposeDamage({
        ...req.body,
        companyId: m.companyId,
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
      if (!m.allLocations) {
        throw new AppError(403, 'FORBIDDEN', 'Full-location access is required for rebuild-check.');
      }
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
      assertGodownAllowed(m, req.body?.godown);
      const result = await inventoryService.createPurchaseOrder({
        ...req.body,
        companyId: m.companyId,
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
      if (!m.allLocations) {
        const po = opsRepo ? await opsRepo.getPurchaseOrder(m.companyId, req.params.id) : null;
        if (!po) {
          throw new AppError(403, 'FORBIDDEN', 'Access denied for the requested purchase order.');
        }
        assertGodownAllowed(m, po.godown);
      }
      const result = await inventoryService.receivePurchaseOrder({
        ...req.body,
        companyId: m.companyId,
        poId: req.params.id,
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
      assertGodownAllowed(m, req.body?.sourceGodown);
      assertGodownAllowed(m, req.body?.destinationGodown);
      const result = await inventoryService.createTransfer({
        ...req.body,
        companyId: m.companyId,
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
      if (!m.allLocations) {
        const trf = opsRepo ? await opsRepo.getTransfer(m.companyId, req.params.id) : null;
        if (!trf) {
          throw new AppError(403, 'FORBIDDEN', 'Access denied for the requested transfer.');
        }
        assertGodownAllowed(m, trf.sourceGodown);
      }
      const result = await inventoryService.shipTransfer({
        ...req.body,
        companyId: m.companyId,
        transferId: req.params.id,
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
      if (!m.allLocations) {
        const trf = opsRepo ? await opsRepo.getTransfer(m.companyId, req.params.id) : null;
        if (!trf) {
          throw new AppError(403, 'FORBIDDEN', 'Access denied for the requested transfer.');
        }
        assertGodownAllowed(m, trf.destinationGodown);
      }
      const result = await inventoryService.receiveTransfer({
        ...req.body,
        companyId: m.companyId,
        transferId: req.params.id,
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
      assertGodownAllowed(m, req.body?.godown);
      const result = await inventoryService.createCount({
        ...req.body,
        companyId: m.companyId,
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
      if (!m.allLocations) {
        const count = opsRepo ? await opsRepo.getCount(m.companyId, req.params.id) : null;
        if (!count) {
          throw new AppError(403, 'FORBIDDEN', 'Access denied for the requested stock count.');
        }
        assertGodownAllowed(m, count.godown);
      }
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
      const items = m.allLocations
        ? result.items
        : result.items.filter((o) => m.allowedGodowns.has(o.godown));
      res.status(200).json({ company: companyCode, ...result, items });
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
      assertGodownAllowed(m, result.order?.godown);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, ORDER_WRITE_ROLES);
      assertGodownAllowed(m, req.body?.godown);
      const result = await ordersService.createOrder({
        ...req.body,
        companyId: m.companyId,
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
      if (!m.allLocations) {
        const existing = await ordersService.getOrder({ companyId: m.companyId, orderId: req.params.id });
        assertGodownAllowed(m, existing.order?.godown);
      }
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
      if (!m.allLocations) {
        const existing = await ordersService.getOrder({ companyId: m.companyId, orderId: req.params.id });
        assertGodownAllowed(m, existing.order?.godown);
      }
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
      if (!m.allLocations) {
        const existing = await ordersService.getOrder({ companyId: m.companyId, orderId: req.params.id });
        assertGodownAllowed(m, existing.order?.godown);
      }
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
        ...req.body,
        companyId: m.companyId,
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
        ...req.body,
        companyId: m.companyId,
        actorRef: m.actorRef,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
