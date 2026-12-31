import { Router } from 'express';
import { AppError } from '../middleware/errorHandler.js';
import { requireExpectedVersion, requireText } from '../services/validation.js';

const MEMBERSHIP_MANAGER_ROLES = new Set(['OWNER', 'ADMIN']);
const VALID_ROLES = new Set(['OWNER', 'ADMIN', 'ACCOUNTANT', 'YARD', 'SALES', 'DEALER']);

function requireCompanyQuery(req) {
  const company = req.query?.company;
  if (typeof company !== 'string' || company.trim().length === 0) {
    throw new AppError(400, 'INVALID_QUERY', 'company query parameter is required.');
  }
  return company.trim();
}

function parseRole(raw, { required = true } = {}) {
  if (raw === undefined || raw === null) {
    if (required) {
      throw new AppError(400, 'INVALID_INPUT', 'role is required.');
    }
    return undefined;
  }
  if (typeof raw !== 'string') {
    throw new AppError(400, 'INVALID_INPUT', 'role must be a string.');
  }
  const normalized = raw.trim().toUpperCase();
  if (!VALID_ROLES.has(normalized)) {
    throw new AppError(
      400,
      'INVALID_INPUT',
      `role must be one of: ${[...VALID_ROLES].join(', ')}.`
    );
  }
  return normalized;
}

function parseOptionalBoolean(raw, fieldName) {
  if (raw === undefined) return undefined;
  if (typeof raw === 'boolean') return raw;
  throw new AppError(400, 'INVALID_INPUT', `${fieldName} must be a boolean.`);
}

function parseOptionalGodownCodes(raw) {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw) || raw.some((c) => typeof c !== 'string' || c.trim().length === 0)) {
    throw new AppError(400, 'INVALID_INPUT', 'godownCodes must be an array of non-empty strings.');
  }
  return raw.map((c) => c.trim());
}

function parseOptionalReason(raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') {
    throw new AppError(400, 'INVALID_INPUT', 'reason must be a string.');
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

async function requireMembershipManager(req, identityRepo, companyCode) {
  if (req.auth?.isImporter) {
    throw new AppError(403, 'FORBIDDEN', 'Importer identity cannot manage memberships.');
  }

  const resolved = await identityRepo.resolveMembership({
    authSubject: req.auth.subject,
    companyCode,
  });

  if (!resolved || !resolved.membership?.active) {
    throw new AppError(403, 'FORBIDDEN', 'Access denied for the requested company.');
  }
  if (!MEMBERSHIP_MANAGER_ROLES.has(resolved.membership.role)) {
    throw new AppError(403, 'FORBIDDEN', 'Only OWNER or ADMIN may manage memberships.');
  }

  return {
    companyId: resolved.company.id,
    role: resolved.membership.role,
    actorRef: resolved.user.authSubject,
  };
}

function assertAdminCannotTouchOwner(actorRole, { existingRole, targetRole }) {
  if (actorRole === 'OWNER') return;
  if (targetRole === 'OWNER') {
    throw new AppError(403, 'FORBIDDEN', 'Only OWNER may grant the OWNER role.');
  }
  if (existingRole === 'OWNER') {
    throw new AppError(403, 'FORBIDDEN', 'Only OWNER may modify or revoke an OWNER membership.');
  }
}

export function createMembershipsRouter({ identityRepo, membershipRepo }) {
  const router = Router();

  router.get('/memberships', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const actor = await requireMembershipManager(req, identityRepo, companyCode);

      const roleFilter = req.query?.role !== undefined
        ? parseRole(req.query.role, { required: false })
        : undefined;

      let activeFilter;
      if (req.query?.active !== undefined) {
        if (req.query.active === 'true') activeFilter = true;
        else if (req.query.active === 'false') activeFilter = false;
        else throw new AppError(400, 'INVALID_QUERY', 'active query parameter must be true or false.');
      }

      const items = await membershipRepo.listMemberships({
        companyId: actor.companyId,
        role: roleFilter,
        active: activeFilter,
      });
      res.status(200).json({ company: companyCode, items });
    } catch (err) {
      next(err);
    }
  });

  router.post('/memberships', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const actor = await requireMembershipManager(req, identityRepo, companyCode);

      const authSubject = requireText(req.body?.authSubject, 'authSubject');
      const displayName = req.body?.displayName !== undefined
        ? requireText(req.body.displayName, 'displayName')
        : undefined;
      const role = parseRole(req.body?.role, { required: true });
      const allLocations = parseOptionalBoolean(req.body?.allLocations, 'allLocations') ?? false;
      const godownCodes = parseOptionalGodownCodes(req.body?.godownCodes);
      const reason = parseOptionalReason(req.body?.reason);

      assertAdminCannotTouchOwner(actor.role, { targetRole: role });

      const result = await membershipRepo.withCompanyLock(actor.companyId, () =>
        membershipRepo.grantMembership({
          companyId: actor.companyId,
          authSubject,
          displayName,
          role,
          allLocations,
          godownCodes,
          actorRef: actor.actorRef,
          requestId: req.requestId,
          reason,
        })
      );

      res.status(result.created ? 201 : 200).json({ membership: result.membership });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/memberships/:id', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const actor = await requireMembershipManager(req, identityRepo, companyCode);
      const membershipId = requireText(req.params.id, 'id');

      const role = parseRole(req.body?.role, { required: false });
      const active = parseOptionalBoolean(req.body?.active, 'active');
      const allLocations = parseOptionalBoolean(req.body?.allLocations, 'allLocations');
      const godownCodes = parseOptionalGodownCodes(req.body?.godownCodes);
      const reason = parseOptionalReason(req.body?.reason);
      const expectedVersion = req.body?.expectedVersion !== undefined
        ? requireExpectedVersion(req.body.expectedVersion)
        : undefined;

      if (role === undefined && active === undefined && allLocations === undefined && godownCodes === undefined) {
        throw new AppError(
          400,
          'INVALID_INPUT',
          'At least one of role, active, allLocations, or godownCodes must be provided.'
        );
      }

      const updated = await membershipRepo.withCompanyLock(actor.companyId, async () => {
        const existing = await membershipRepo.getMembership(actor.companyId, membershipId);
        if (!existing) {
          throw new AppError(404, 'NOT_FOUND', 'Membership not found.');
        }

        assertAdminCannotTouchOwner(actor.role, {
          existingRole: existing.role,
          targetRole: role ?? existing.role,
        });

        const leavesOwnerActive =
          existing.role === 'OWNER' &&
          existing.active &&
          (role === undefined || role === 'OWNER') &&
          (active === undefined || active === true);

        if (existing.role === 'OWNER' && existing.active && !leavesOwnerActive) {
          const activeOwners = await membershipRepo.countActiveOwners(actor.companyId);
          if (activeOwners <= 1) {
            throw new AppError(409, 'LAST_OWNER', 'Cannot remove or demote the last active OWNER.');
          }
        }

        return membershipRepo.updateMembership({
          companyId: actor.companyId,
          membershipId,
          role,
          active,
          allLocations,
          godownCodes,
          expectedVersion,
          actorRef: actor.actorRef,
          requestId: req.requestId,
          reason,
        });
      });

      res.status(200).json({ membership: updated });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/memberships/:id', async (req, res, next) => {
    try {
      const companyCode = requireCompanyQuery(req);
      const actor = await requireMembershipManager(req, identityRepo, companyCode);
      const membershipId = requireText(req.params.id, 'id');
      const reason = parseOptionalReason(req.body?.reason ?? req.query?.reason);

      const updated = await membershipRepo.withCompanyLock(actor.companyId, async () => {
        const existing = await membershipRepo.getMembership(actor.companyId, membershipId);
        if (!existing) {
          throw new AppError(404, 'NOT_FOUND', 'Membership not found.');
        }

        assertAdminCannotTouchOwner(actor.role, {
          existingRole: existing.role,
          targetRole: existing.role,
        });

        if (existing.role === 'OWNER' && existing.active) {
          const activeOwners = await membershipRepo.countActiveOwners(actor.companyId);
          if (activeOwners <= 1) {
            throw new AppError(409, 'LAST_OWNER', 'Cannot revoke the last active OWNER.');
          }
        }

        return membershipRepo.updateMembership({
          companyId: actor.companyId,
          membershipId,
          active: false,
          actorRef: actor.actorRef,
          requestId: req.requestId,
          reason,
        });
      });

      res.status(200).json({ membership: updated });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
