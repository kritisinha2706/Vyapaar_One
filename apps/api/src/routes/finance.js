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

  return {
    companyId: resolved.company.id,
    role: resolved.membership.role,
    actorRef: resolved.user.authSubject,
  };
}

export function createFinanceRouter({ identityRepo, dispatchService, accountingService }) {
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
      res.status(200).json({ company: companyCode, ...result });
    } catch (err) {
      next(err);
    }
  });

  router.post('/dispatches', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, DISPATCH_ROLES);
      const result = await dispatchService.recordDispatch({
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

  router.post('/dispatches/:id/deliveries', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, DISPATCH_ROLES);
      const result = await dispatchService.recordDelivery({
        companyId: m.companyId,
        tripId: req.params.id,
        ...req.body,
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
        companyId: m.companyId,
        ...req.body,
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
        companyId: m.companyId,
        invoiceId: req.params.id,
        ...req.body,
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

  router.post('/payments/:id/allocations', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const m = await requireMembership(req, identityRepo, companyCode, FINANCE_ROLES);
      const result = await accountingService.allocatePayment({
        companyId: m.companyId,
        paymentId: req.params.id,
        ...req.body,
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
        companyId: m.companyId,
        ...req.body,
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
