import { AsyncLocalStorage } from 'node:async_hooks';
import { PrismaClient } from '@prisma/client';
import { formatDecimal, parseDecimal } from '@vyapaar/domain';
import { AppError } from '../middleware/errorHandler.js';

export function toBig(val, scale = 6) {
  if (val === null || val === undefined) return 0n;
  if (typeof val === 'object' && typeof val.toFixed === 'function') {
    return parseDecimal(val.toFixed(scale), scale);
  }
  const str = String(val).trim();
  if (!str) return 0n;
  return parseDecimal(str, scale);
}

export function decStr(val, scale = 6) {
  if (val === null || val === undefined) return (0).toFixed(scale);
  return formatDecimal(toBig(val, scale), scale);
}

const txStorage = new AsyncLocalStorage();

export function createPrismaClient(databaseUrl) {
  return new PrismaClient({
    datasources: {
      db: { url: databaseUrl },
    },
  });
}

export function getDbClient(prisma) {
  return txStorage.getStore()?.tx ?? prisma;
}

export async function runWithCompanyLock(prisma, companyId, fn) {
  const existing = txStorage.getStore();
  if (existing) {
    if (existing.companyId !== companyId) {
      throw new Error(`Nested company lock mismatch: holding ${existing.companyId}, requested ${companyId}`);
    }
    return fn();
  }
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${String(companyId)}, 0))`;
      return txStorage.run({ tx, companyId }, fn);
    },
    { maxWait: 10000, timeout: 20000 }
  );
}

export async function resolveGodown(db, companyId, code) {
  const existing = await db.godown.findUnique({
    where: { companyId_code: { companyId, code } },
  });
  if (existing) return existing;

  let branch = await db.branch.findFirst({
    where: { companyId },
    orderBy: { createdAt: 'asc' },
  });
  if (!branch) {
    branch = await db.branch.create({
      data: { companyId, code: 'MAIN', name: 'Main Branch', active: true },
    });
  }
  return db.godown.create({
    data: { companyId, branchId: branch.id, code, name: `Godown ${code}`, active: true },
  });
}

export async function resolveVariant(db, companyId, sku, unit = 'MT') {
  const existing = await db.variant.findUnique({
    where: { companyId_sku: { companyId, sku } },
  });
  if (existing) return existing;

  return db.variant.create({
    data: {
      companyId,
      sku,
      brand: 'GENERIC',
      category: 'GENERAL',
      baseUnit: unit,
      active: true,
    },
  });
}

export async function resolveParty(db, companyId, code) {
  const existing = await db.party.findUnique({
    where: { companyId_code: { companyId, code } },
  });
  if (existing) return existing;

  return db.party.create({
    data: {
      companyId,
      code,
      legalName: code,
      kind: 'DEALER',
      active: true,
    },
  });
}

export async function resolveActorMembership(db, companyId, actorRef) {
  if (!actorRef) return null;
  const user = await db.user.findUnique({
    where: { authSubject: actorRef },
  });
  if (!user) return null;

  return db.membership.findFirst({
    where: { companyId, userId: user.id, active: true },
    orderBy: { createdAt: 'asc' },
  });
}

export async function getRequiredActorMembershipId(db, companyId, actorRef) {
  const m = await resolveActorMembership(db, companyId, actorRef);
  if (!m) {
    throw new AppError(403, 'FORBIDDEN', 'Active membership is required for this operation.');
  }
  return m.id;
}
