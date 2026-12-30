import { randomUUID } from 'node:crypto';
import { AppError } from '../middleware/errorHandler.js';
import { getDbClient, runWithCompanyLock } from '../db/prisma.js';

function mapMembership(row, godownCodes = null) {
  return {
    id: row.id,
    companyId: row.companyId,
    userId: row.userId,
    authSubject: row.user?.authSubject ?? row.authSubject,
    displayName: row.user?.displayName ?? row.displayName,
    role: row.role,
    active: Boolean(row.active),
    allLocations: Boolean(row.allLocations),
    godownCodes: godownCodes ?? (row.godowns ?? []).map((g) => g.godown?.code).filter(Boolean).sort(),
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt,
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : row.updatedAt,
    version: row.version,
  };
}

async function resolveGodownRecords(db, companyId, godownCodes) {
  if (!Array.isArray(godownCodes) || godownCodes.length === 0) return [];
  const uniqueCodes = [...new Set(godownCodes.map((c) => c.trim()).filter(Boolean))];
  const rows = await db.godown.findMany({
    where: { companyId, code: { in: uniqueCodes }, active: true },
  });
  const found = new Set(rows.map((r) => r.code));
  const missing = uniqueCodes.filter((c) => !found.has(c));
  if (missing.length > 0) {
    throw new AppError(400, 'INVALID_GODOWN', `Unknown or inactive godown code(s): ${missing.join(', ')}.`);
  }
  return rows;
}

export function createPgMembershipRepo(prisma) {
  const db = () => getDbClient(prisma);

  return {
    withCompanyLock(companyId, fn) {
      return runWithCompanyLock(prisma, companyId, fn);
    },

    async listMemberships({ companyId, role, active }) {
      const where = {
        companyId,
        ...(role !== undefined ? { role } : {}),
        ...(active !== undefined ? { active } : {}),
      };
      const rows = await db().membership.findMany({
        where,
        include: {
          user: true,
          godowns: { include: { godown: true } },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      return rows.map((r) => mapMembership(r));
    },

    async getMembership(companyId, membershipId) {
      const row = await db().membership.findFirst({
        where: { companyId, id: membershipId },
        include: {
          user: true,
          godowns: { include: { godown: true } },
        },
      });
      return row ? mapMembership(row) : null;
    },

    async countActiveOwners(companyId) {
      return db().membership.count({
        where: { companyId, role: 'OWNER', active: true, user: { disabledAt: null } },
      });
    },

    async grantMembership({
      companyId,
      authSubject,
      displayName,
      role,
      allLocations = false,
      godownCodes,
      actorRef,
      requestId,
      reason = null,
    }) {
      const client = db();
      const user = await client.user.upsert({
        where: { authSubject },
        create: {
          authSubject,
          displayName: displayName || authSubject,
        },
        update: {
          ...(displayName ? { displayName } : {}),
          disabledAt: null,
        },
      });

      const existing = await client.membership.findUnique({
        where: {
          companyId_userId_role: { companyId, userId: user.id, role },
        },
        include: { godowns: { include: { godown: true } } },
      });

      const godownRows = godownCodes !== undefined
        ? await resolveGodownRecords(client, companyId, godownCodes)
        : null;

      let saved;
      let created = false;
      if (existing) {
        saved = await client.membership.update({
          where: { id: existing.id },
          data: {
            active: true,
            allLocations,
            version: { increment: 1 },
          },
          include: { user: true, godowns: { include: { godown: true } } },
        });
      } else {
        created = true;
        saved = await client.membership.create({
          data: {
            companyId,
            userId: user.id,
            role,
            active: true,
            allLocations,
          },
          include: { user: true, godowns: { include: { godown: true } } },
        });
      }

      if (godownRows !== null) {
        await client.membershipGodown.deleteMany({
          where: { companyId, membershipId: saved.id },
        });
        if (godownRows.length > 0) {
          await client.membershipGodown.createMany({
            data: godownRows.map((g) => ({
              companyId,
              membershipId: saved.id,
              godownId: g.id,
            })),
          });
        }
        saved = await client.membership.findUnique({
          where: { id: saved.id },
          include: { user: true, godowns: { include: { godown: true } } },
        });
      }

      const result = mapMembership(saved);

      await client.auditEvent.create({
        data: {
          companyId,
          actorKind: 'human',
          actorRef,
          action: created ? 'membership.grant' : 'membership.reactivate',
          targetType: 'membership',
          targetId: result.id,
          requestId: requestId || randomUUID(),
          reason,
          redactedDelta: {
            authSubject: result.authSubject,
            role: result.role,
            active: result.active,
            allLocations: result.allLocations,
            godownCodes: result.godownCodes,
          },
        },
      });

      return { membership: result, created };
    },

    async updateMembership({
      companyId,
      membershipId,
      role,
      active,
      allLocations,
      godownCodes,
      expectedVersion,
      actorRef,
      requestId,
      reason = null,
    }) {
      const client = db();
      const existing = await client.membership.findFirst({
        where: { companyId, id: membershipId },
        include: { user: true, godowns: { include: { godown: true } } },
      });
      if (!existing) return null;

      if (expectedVersion !== undefined && existing.version !== expectedVersion) {
        throw new AppError(409, 'VERSION_CONFLICT', 'Membership version has changed.');
      }

      const nextRole = role ?? existing.role;
      const nextActive = active ?? existing.active;
      const nextAllLocations = allLocations ?? existing.allLocations;

      if (nextRole !== existing.role) {
        const conflict = await client.membership.findUnique({
          where: {
            companyId_userId_role: {
              companyId,
              userId: existing.userId,
              role: nextRole,
            },
          },
        });
        if (conflict) {
          throw new AppError(
            409,
            'ROLE_ALREADY_EXISTS',
            `User already has a '${nextRole}' membership in this company.`
          );
        }
      }

      const godownRows = godownCodes !== undefined
        ? await resolveGodownRecords(client, companyId, godownCodes)
        : null;

      await client.membership.update({
        where: { id: existing.id },
        data: {
          role: nextRole,
          active: nextActive,
          allLocations: nextAllLocations,
          version: { increment: 1 },
        },
      });

      if (godownRows !== null) {
        await client.membershipGodown.deleteMany({
          where: { companyId, membershipId: existing.id },
        });
        if (godownRows.length > 0) {
          await client.membershipGodown.createMany({
            data: godownRows.map((g) => ({
              companyId,
              membershipId: existing.id,
              godownId: g.id,
            })),
          });
        }
      }

      const updated = await client.membership.findUnique({
        where: { id: existing.id },
        include: { user: true, godowns: { include: { godown: true } } },
      });
      const result = mapMembership(updated);

      const action = existing.active && !result.active
        ? 'membership.revoke'
        : 'membership.update';

      await client.auditEvent.create({
        data: {
          companyId,
          actorKind: 'human',
          actorRef,
          action,
          targetType: 'membership',
          targetId: result.id,
          requestId: requestId || randomUUID(),
          reason,
          redactedDelta: {
            before: {
              role: existing.role,
              active: existing.active,
              allLocations: existing.allLocations,
            },
            after: {
              role: result.role,
              active: result.active,
              allLocations: result.allLocations,
              godownCodes: result.godownCodes,
            },
          },
        },
      });

      return result;
    },
  };
}

// DEV/TEST ONLY: In-memory membership store for HTTP/RBAC tests without PostgreSQL.
export function createMemoryMembershipRepo({
  initialMemberships = [],
  godownsByCompany = new Map(),
  clock = () => new Date(),
} = {}) {
  const memberships = new Map();
  const usersBySubject = new Map();
  const auditEvents = [];
  let seq = 0;
  const nextId = (prefix) => {
    seq += 1;
    return `${prefix}-${seq}`;
  };

  for (const m of initialMemberships) {
    const id = m.id ?? nextId('mem');
    const userId = m.userId ?? nextId('usr');
    const now = m.createdAt ?? clock().toISOString();
    usersBySubject.set(m.authSubject, {
      id: userId,
      authSubject: m.authSubject,
      displayName: m.displayName ?? m.authSubject,
      disabledAt: null,
    });
    memberships.set(id, {
      id,
      companyId: m.companyId,
      userId,
      authSubject: m.authSubject,
      displayName: m.displayName ?? m.authSubject,
      role: m.role,
      active: m.active ?? true,
      allLocations: m.allLocations ?? false,
      godownCodes: [...(m.godownCodes ?? [])].sort(),
      createdAt: now,
      updatedAt: m.updatedAt ?? now,
      version: m.version ?? 1,
    });
  }

  function validateGodowns(companyId, godownCodes) {
    if (godownCodes === undefined) return null;
    const valid = godownsByCompany.get(companyId) ?? new Set();
    const unique = [...new Set(godownCodes.map((c) => c.trim()).filter(Boolean))];
    const missing = unique.filter((c) => !valid.has(c));
    if (missing.length > 0) {
      throw new AppError(400, 'INVALID_GODOWN', `Unknown or inactive godown code(s): ${missing.join(', ')}.`);
    }
    return unique.sort();
  }

  return {
    auditEvents,

    async withCompanyLock(_companyId, fn) {
      return fn();
    },

    async listMemberships({ companyId, role, active }) {
      return [...memberships.values()]
        .filter((m) => m.companyId === companyId)
        .filter((m) => (role !== undefined ? m.role === role : true))
        .filter((m) => (active !== undefined ? m.active === active : true))
        .map((m) => ({ ...m, godownCodes: [...m.godownCodes] }));
    },

    async getMembership(companyId, membershipId) {
      const m = memberships.get(membershipId);
      if (!m || m.companyId !== companyId) return null;
      return { ...m, godownCodes: [...m.godownCodes] };
    },

    async countActiveOwners(companyId) {
      return [...memberships.values()].filter(
        (m) => m.companyId === companyId && m.role === 'OWNER' && m.active
      ).length;
    },

    async grantMembership({
      companyId,
      authSubject,
      displayName,
      role,
      allLocations = false,
      godownCodes,
      actorRef,
      requestId,
      reason = null,
    }) {
      const resolvedGodowns = validateGodowns(companyId, godownCodes);
      let user = usersBySubject.get(authSubject);
      if (!user) {
        user = {
          id: nextId('usr'),
          authSubject,
          displayName: displayName || authSubject,
          disabledAt: null,
        };
        usersBySubject.set(authSubject, user);
      } else if (displayName) {
        user.displayName = displayName;
      }

      const existing = [...memberships.values()].find(
        (m) => m.companyId === companyId && m.userId === user.id && m.role === role
      );
      const now = clock().toISOString();
      let saved;
      let created = false;
      if (existing) {
        saved = {
          ...existing,
          displayName: user.displayName,
          active: true,
          allLocations,
          godownCodes: resolvedGodowns ?? existing.godownCodes,
          updatedAt: now,
          version: existing.version + 1,
        };
      } else {
        created = true;
        saved = {
          id: nextId('mem'),
          companyId,
          userId: user.id,
          authSubject,
          displayName: user.displayName,
          role,
          active: true,
          allLocations,
          godownCodes: resolvedGodowns ?? [],
          createdAt: now,
          updatedAt: now,
          version: 1,
        };
      }
      memberships.set(saved.id, saved);
      auditEvents.push({
        companyId,
        actorRef,
        action: created ? 'membership.grant' : 'membership.reactivate',
        targetId: saved.id,
        requestId: requestId || randomUUID(),
        reason,
        redactedDelta: {
          authSubject: saved.authSubject,
          role: saved.role,
          active: saved.active,
          allLocations: saved.allLocations,
          godownCodes: [...saved.godownCodes],
        },
      });
      return { membership: { ...saved, godownCodes: [...saved.godownCodes] }, created };
    },

    async updateMembership({
      companyId,
      membershipId,
      role,
      active,
      allLocations,
      godownCodes,
      expectedVersion,
      actorRef,
      requestId,
      reason = null,
    }) {
      const existing = memberships.get(membershipId);
      if (!existing || existing.companyId !== companyId) return null;
      if (expectedVersion !== undefined && existing.version !== expectedVersion) {
        throw new AppError(409, 'VERSION_CONFLICT', 'Membership version has changed.');
      }

      const nextRole = role ?? existing.role;
      const nextActive = active ?? existing.active;
      const nextAllLocations = allLocations ?? existing.allLocations;

      if (nextRole !== existing.role) {
        const conflict = [...memberships.values()].find(
          (m) => m.companyId === companyId && m.userId === existing.userId && m.role === nextRole
        );
        if (conflict) {
          throw new AppError(
            409,
            'ROLE_ALREADY_EXISTS',
            `User already has a '${nextRole}' membership in this company.`
          );
        }
      }

      const resolvedGodowns = validateGodowns(companyId, godownCodes);
      const updated = {
        ...existing,
        role: nextRole,
        active: nextActive,
        allLocations: nextAllLocations,
        godownCodes: resolvedGodowns ?? existing.godownCodes,
        updatedAt: clock().toISOString(),
        version: existing.version + 1,
      };
      memberships.set(updated.id, updated);

      auditEvents.push({
        companyId,
        actorRef,
        action: existing.active && !updated.active ? 'membership.revoke' : 'membership.update',
        targetId: updated.id,
        requestId: requestId || randomUUID(),
        reason,
        redactedDelta: {
          before: {
            role: existing.role,
            active: existing.active,
            allLocations: existing.allLocations,
          },
          after: {
            role: updated.role,
            active: updated.active,
            allLocations: updated.allLocations,
            godownCodes: [...updated.godownCodes],
          },
        },
      });

      return { ...updated, godownCodes: [...updated.godownCodes] };
    },
  };
}
