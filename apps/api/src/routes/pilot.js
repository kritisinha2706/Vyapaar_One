import { Router } from 'express';
import { AppError } from '../middleware/errorHandler.js';

function requireCompanyQuery(req) {
  const company = req.query?.company;
  if (typeof company !== 'string' || company.trim().length === 0) {
    throw new AppError(400, 'INVALID_QUERY', 'company query parameter is required.');
  }
  return company.trim();
}

function optionalNonEmptyQuery(req, name) {
  const raw = req.query?.[name];
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    throw new AppError(400, 'INVALID_QUERY', `${name} query parameter must be non-empty.`);
  }
  return raw.trim();
}

const HUMAN_ROLES = new Set(['OWNER', 'ACCOUNTANT']);

async function requireHumanMembership(req, identityRepo, companyCode, { requireAllLocations = false } = {}) {
  if (req.auth?.isImporter) {
    throw new AppError(403, 'FORBIDDEN', 'Importer identity cannot access human dashboard endpoints.');
  }

  const resolved = await identityRepo.resolveMembership({
    authSubject: req.auth.subject,
    companyCode
  });

  if (!resolved || !resolved.membership?.active) {
    throw new AppError(403, 'FORBIDDEN', 'Access denied for the requested company.');
  }
  if (!HUMAN_ROLES.has(resolved.membership.role)) {
    throw new AppError(403, 'FORBIDDEN', 'Role is not permitted for this operation.');
  }
  if (requireAllLocations && !resolved.membership.allLocations) {
    throw new AppError(403, 'FORBIDDEN', 'Company-wide access is required for dashboard summary.');
  }

  return {
    companyId: resolved.company.id,
    role: resolved.membership.role,
    allLocations: resolved.membership.allLocations,
    allowedGodownIds: resolved.godownIds ?? []
  };
}

export function createPilotRouter({ config, identityRepo, pilotService }) {
  const router = Router();

  router.get('/me', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const resolved = await identityRepo.resolveMembership({
        authSubject: req.auth.subject,
        companyCode
      });
      if (!resolved || !resolved.membership?.active) {
        throw new AppError(403, 'FORBIDDEN', 'Access denied for the requested company.');
      }
      res.status(200).json({
        subject: req.auth.subject,
        company: companyCode,
        role: resolved.membership.role,
        displayName: resolved.user.displayName,
        allLocations: Boolean(resolved.membership.allLocations)
      });
    } catch (err) {
      next(err);
    }
  });

  if (config.importMode === 'fixture') {
    router.post('/fixture/batches', async (req, res, next) => {
      try {
        const companyCode = requireCompanyQuery(req);
        if (!req.auth?.isImporter) {
          throw new AppError(403, 'FORBIDDEN', 'Only the fixture importer identity may publish fixture batches.');
        }

        const context = typeof identityRepo.listCompanyContext === 'function'
          ? await identityRepo.listCompanyContext({ companyCode })
          : null;
        if (!context?.company) {
          throw new AppError(404, 'NOT_FOUND', 'Company not found.');
        }

        const result = await pilotService.publishFixtureBatch({
          companyId: context.company.id,
          companyCode,
          queryCompany: companyCode,
          body: req.body,
          actorRef: req.auth.subject,
          requestId: req.requestId
        });

        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    });
  }

  router.get('/sync/status', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const membership = await requireHumanMembership(req, identityRepo, companyCode);
      const result = await pilotService.getSyncStatus({
        companyId: membership.companyId ?? companyCode,
        companyCode
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/sync/attempts', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const membership = await requireHumanMembership(req, identityRepo, companyCode);
      const result = await pilotService.listSyncAttempts({
        companyId: membership.companyId ?? companyCode,
        limit: req.query?.limit
      });
      res.status(200).json({ company: companyCode, items: result.items });
    } catch (err) {
      next(err);
    }
  });

  router.get('/dashboard', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const membership = await requireHumanMembership(req, identityRepo, companyCode, {
        requireAllLocations: true
      });
      const result = await pilotService.getDashboard({
        companyId: membership.companyId ?? companyCode,
        companyCode
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/stock', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const yard = optionalNonEmptyQuery(req, 'yard');
      const sku = optionalNonEmptyQuery(req, 'sku');
      const membership = await requireHumanMembership(req, identityRepo, companyCode);
      const result = await pilotService.getStock({
        companyId: membership.companyId ?? companyCode,
        companyCode,
        yard,
        sku,
        allowedGodownIds: membership.allowedGodownIds,
        allLocations: membership.allLocations
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/parties/:party/open-bills', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const party = String(req.params?.party ?? '').trim();
      if (!party) {
        throw new AppError(400, 'INVALID_QUERY', 'party path parameter is required.');
      }
      const membership = await requireHumanMembership(req, identityRepo, companyCode);
      const result = await pilotService.getOpenBills({
        companyId: membership.companyId ?? companyCode,
        companyCode,
        party
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
