import {
  computeBatchDigest,
  isSnapshotStale,
  summarizeBills
} from '@vyapaar/domain';
import {
  validateBatchBusinessRules,
  validateSchema
} from '@vyapaar/contracts';
import { AppError } from '../middleware/errorHandler.js';

function buildMeta(snapshot, now, staleAfterSeconds) {
  return {
    company: snapshot.company,
    batch: snapshot.batch,
    cutoff: snapshot.cutoff,
    date: snapshot.date,
    stale: isSnapshotStale({ cutoff: snapshot.cutoff, now, staleAfterSeconds }),
    fixture: Boolean(snapshot.fixture)
  };
}

function mapRepoError(err) {
  if (err instanceof AppError) return err;
  if (err?.code === 'KEY_REUSED') {
    return new AppError(409, 'KEY_REUSED', err.message || 'Batch key already used with different content.');
  }
  if (err?.code === 'STALE_CUTOFF') {
    return new AppError(409, 'STALE_CUTOFF', err.message || 'Older batch cannot replace current snapshot.');
  }
  if (err?.code === 'VERSION_CONFLICT') {
    return new AppError(409, 'VERSION_CONFLICT', err.message || 'Snapshot version conflict.');
  }
  if (err?.code === 'UNKNOWN_MAPPING') {
    return new AppError(422, 'UNKNOWN_MAPPING', err.message || 'Batch contains an unmapped yard, SKU, or party.');
  }
  return err;
}

export function createPilotService({ pilotRepo, staleAfterSeconds, clock = () => new Date() }) {
  function nowIso() {
    const value = clock();
    return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
  }

  return {
    async publishFixtureBatch({ companyId, queryCompany, body, actorRef, requestId }) {
      const schemaResult = validateSchema(body, 'Batch');
      if (!schemaResult.ok) {
        throw new AppError(422, 'INVALID_BATCH', schemaResult.errors[0] || 'Invalid batch payload.');
      }

      const businessResult = validateBatchBusinessRules(body, {
        queryCompany,
        nowIso: nowIso()
      });
      if (!businessResult.ok) {
        const status = businessResult.code === 'INVALID_QUERY' ? 400 : 422;
        throw new AppError(status, businessResult.code, businessResult.message);
      }

      const digest = computeBatchDigest(body);

      let result;
      try {
        result = await pilotRepo.publishBatch({
          companyId,
          batchKey: body.batch,
          digest,
          cutoff: body.cutoff,
          businessDate: body.date,
          sales: body.sales,
          purchases: body.purchases,
          stock: body.stock,
          bills: body.bills,
          actorRef,
          requestId
        });
      } catch (err) {
        throw mapRepoError(err);
      }

      if (result?.code === 'UNKNOWN_MAPPING') {
        if (typeof pilotRepo.recordRejectedBatch === 'function') {
          await pilotRepo.recordRejectedBatch({
            companyId,
            batchKey: body.batch,
            digest,
            cutoff: body.cutoff,
            businessDate: body.date,
            failureCode: 'UNKNOWN_MAPPING',
            issues: result.issues ?? []
          });
        }
        const detail = result.issues?.[0]?.safeDetail || 'Batch contains an unmapped yard, SKU, or party.';
        throw new AppError(422, 'UNKNOWN_MAPPING', detail);
      }

      return {
        batch: result.batch ?? body.batch,
        status: 'published'
      };
    },

    async getSyncStatus({ companyId }) {
      const snapshot = await pilotRepo.getSyncStatus({ companyId });
      if (!snapshot) {
        throw new AppError(409, 'NO_SNAPSHOT', 'No snapshot has been published for this company.');
      }

      return {
        meta: buildMeta(snapshot, nowIso(), staleAfterSeconds),
        lastAttempt: snapshot.lastAttempt
      };
    },

    async getDashboard({ companyId }) {
      const snapshot = await pilotRepo.getDashboard({ companyId });
      if (!snapshot) {
        throw new AppError(409, 'NO_SNAPSHOT', 'No snapshot has been published for this company.');
      }

      const totals = summarizeBills(snapshot.bills, snapshot.date);
      return {
        meta: buildMeta(snapshot, nowIso(), staleAfterSeconds),
        sales: snapshot.sales,
        purchases: snapshot.purchases,
        outstanding: totals.outstanding,
        overdue: totals.overdue,
        unknownDue: totals.unknownDue
      };
    },

    async getStock({ companyId, yard, sku, allowedGodownIds, allLocations }) {
      const snapshot = await pilotRepo.getStock({
        companyId,
        yard,
        sku,
        allowedGodownIds,
        allLocations
      });
      if (!snapshot) {
        throw new AppError(409, 'NO_SNAPSHOT', 'No snapshot has been published for this company.');
      }

      return {
        meta: buildMeta(snapshot, nowIso(), staleAfterSeconds),
        items: snapshot.items.map(({ yard: y, sku: s, label, unit, quantity }) => ({
          yard: y,
          sku: s,
          label,
          unit,
          quantity
        }))
      };
    },

    async getOpenBills({ companyId, party }) {
      const snapshot = await pilotRepo.getOpenBills({
        companyId,
        partyCode: party
      });
      if (!snapshot) {
        throw new AppError(409, 'NO_SNAPSHOT', 'No snapshot has been published for this company.');
      }

      return {
        meta: buildMeta(snapshot, nowIso(), staleAfterSeconds),
        items: snapshot.items.map(({ party: p, key, reference, issued, due, open }) => ({
          party: p,
          key,
          reference,
          issued,
          due,
          open
        }))
      };
    },

    async listSyncAttempts({ companyId, limit }) {
      return pilotRepo.listAttempts({ companyId, limit });
    }
  };
}
