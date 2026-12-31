import { Router } from 'express';
import { AppError } from '../middleware/errorHandler.js';

const DISPATCH_ROLES = new Set(['OWNER', 'ACCOUNTANT', 'YARD']);
const FINANCE_ROLES = new Set(['OWNER', 'ACCOUNTANT']);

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
    throw new AppError(403, 'FORBIDDEN', 'Importer identity cannot access finance or dispatch endpoints.');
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

export function createFinanceRouter({ identityRepo, dispatchService, accountingService, opsRepo = null }) {
  const router = Router();

  // --- Dispatch (S09) ---
  router.get('/dispatches', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, DISPATCH_ROLES);
      const result = await dispatchService.listTrips({
        companyId: m.companyId,
        orderId: optionalQuery(req, 'orderId'),
        status: optionalQuery(req, 'status'),
      });
      const items = m.allLocations
        ? result.items
        : result.items.filter((t) =>
            (t.dispatchLines ?? []).length > 0 &&
            t.dispatchLines.every((dl) => m.allowedGodowns.has(dl.godown))
          );
      res.status(200).json({ company: companyCode, ...result, items });
    } catch (err) {
      next(err);
    }
  });

  router.post('/dispatches', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, DISPATCH_ROLES);
      if (!m.allLocations) {
        if (req.body?.godown !== undefined && req.body?.godown !== null) {
          assertGodownAllowed(m, req.body.godown);
        }
        if (Array.isArray(req.body?.lines)) {
          for (const line of req.body.lines) {
            if (line?.godown) {
              assertGodownAllowed(m, line.godown);
            } else if (req.body?.godown) {
              assertGodownAllowed(m, req.body.godown);
            } else if (line?.orderId || req.body?.orderId) {
              const oid = line?.orderId || req.body?.orderId;
              const ord = opsRepo ? await opsRepo.getOrder(m.companyId, oid) : null;
              if (!ord) {
                throw new AppError(403, 'FORBIDDEN', 'Access denied for the requested godown.');
              }
              assertGodownAllowed(m, ord.godown);
            } else {
              assertGodownAllowed(m, null);
            }
          }
        } else {
          assertGodownAllowed(m, req.body?.godown);
        }
      }
      const result = await dispatchService.recordDispatch({
        ...req.body,
        companyId: m.companyId,
        actorRef: m.actorRef,
        role: m.role,
        idempotencyKey: getIdempotencyKey(req),
      });
      res.status(result.replayed ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/dispatches/:id/deliveries', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, DISPATCH_ROLES);
      if (!m.allLocations) {
        const existing = await dispatchService.getTrip({ companyId: m.companyId, tripId: req.params.id });
        for (const dl of existing.trip?.dispatchLines ?? []) {
          assertGodownAllowed(m, dl.godown);
        }
      }
      const result = await dispatchService.recordDelivery({
        ...req.body,
        companyId: m.companyId,
        tripId: req.params.id,
        actorRef: m.actorRef,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  // --- Invoices (S10) ---
  router.get('/invoices', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, FINANCE_ROLES);
      const result = await accountingService.listInvoices({
        companyId: m.companyId,
        partyCode: optionalQuery(req, 'party'),
        status: optionalQuery(req, 'status'),
      });
      res.status(200).json({ company: companyCode, ...result });
    } catch (err) {
      next(err);
    }
  });

  router.post('/invoices', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, FINANCE_ROLES);
      const result = await accountingService.createInvoice({
        ...req.body,
        companyId: m.companyId,
        actorRef: m.actorRef,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/invoices/:id/links', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, FINANCE_ROLES);
      const result = await accountingService.linkInvoiceToDispatch({
        ...req.body,
        companyId: m.companyId,
        invoiceId: req.params.id,
        actorRef: m.actorRef,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  // --- Payments (S10) ---
  router.get('/payments', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, FINANCE_ROLES);
      const result = await accountingService.listPayments({
        companyId: m.companyId,
        partyCode: optionalQuery(req, 'party'),
      });
      res.status(200).json({ company: companyCode, ...result });
    } catch (err) {
      next(err);
    }
  });

  router.post('/payments', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, FINANCE_ROLES);
      const result = await accountingService.recordPayment({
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

  router.post('/payments/:id/allocations', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, FINANCE_ROLES);
      const result = await accountingService.allocatePayment({
        ...req.body,
        companyId: m.companyId,
        paymentId: req.params.id,
        actorRef: m.actorRef,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  // --- Posting Jobs (S10) ---
  router.get('/posting-jobs', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, FINANCE_ROLES);
      const result = await accountingService.listPostingJobs({
        companyId: m.companyId,
        state: optionalQuery(req, 'state'),
      });
      res.status(200).json({ company: companyCode, ...result });
    } catch (err) {
      next(err);
    }
  });

  router.post('/posting-jobs', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, FINANCE_ROLES);
      const result = await accountingService.preparePostingJob({
        ...req.body,
        companyId: m.companyId,
        actorRef: m.actorRef,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/posting-jobs/:id/approve', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, FINANCE_ROLES);
      const result = await accountingService.approvePostingJob({
        companyId: m.companyId,
        jobId: req.params.id,
        expectedVersion: req.body?.expectedVersion,
        actorRef: m.actorRef,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/posting-jobs/:id/submit', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, FINANCE_ROLES);
      const result = await accountingService.submitPostingJob({
        companyId: m.companyId,
        jobId: req.params.id,
        expectedVersion: req.body?.expectedVersion,
        actorRef: m.actorRef,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/posting-jobs/:id/reconcile', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, FINANCE_ROLES);
      const result = await accountingService.reconcilePostingJob({
        companyId: m.companyId,
        jobId: req.params.id,
        actorRef: m.actorRef,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
