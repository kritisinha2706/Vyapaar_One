import { randomUUID } from 'node:crypto';

const PERMANENT_STATUS_CODES = new Set([401, 403, 409, 422]);
const PERMANENT_ERROR_CODES = new Set([
  'DISCOVERY_REQUIRED',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'KEY_REUSED',
  'STALE_CUTOFF',
  'UNKNOWN_MAPPING',
]);

function isPermanentError(err) {
  if (!err) return false;
  const status = err.status ?? err.statusCode;
  if (typeof status === 'number' && PERMANENT_STATUS_CODES.has(status)) {
    return true;
  }
  return typeof err.code === 'string' && PERMANENT_ERROR_CODES.has(err.code);
}

function controlsMatch(before, after) {
  if (!before || !after) return false;
  return (
    JSON.stringify(before.counts) === JSON.stringify(after.counts) &&
    JSON.stringify(before.totals) === JSON.stringify(after.totals)
  );
}

function defaultDelay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function computeBackoffMs(attempt, baseMs = 250, maxMs = 10_000) {
  const exp = Math.min(baseMs * 2 ** Math.max(0, attempt - 1), maxMs);
  const jitter = Math.floor(Math.random() * Math.min(100, exp));
  return Math.min(exp + jitter, maxMs);
}

export async function runSyncCycle({
  adapter,
  uploadBatch,
  maxRetries = 3,
  delayFn = defaultDelay,
  cutoff,
  period,
  batchKey: providedBatchKey,
  expectedCompanyCode,
} = {}) {
  let batchKey = providedBatchKey ?? null;

  let company;
  let controlsBefore;
  let masters;
  let positions;
  let bills;
  let activity;
  let controlsAfter;

  try {
    company = await adapter.identifyCompany();
    if (expectedCompanyCode && company.companyCode !== expectedCompanyCode) {
      return {
        status: 'paused',
        batchKey,
        attempts: 0,
        reason: 'COMPANY_IDENTITY_MISMATCH',
      };
    }

    controlsBefore = await adapter.readControls(period);
    batchKey = batchKey ?? controlsBefore?.batch ?? randomUUID();

    const effectiveCutoff = cutoff ?? controlsBefore?.cutoff;
    masters = await adapter.readMasters();
    positions = await adapter.readPositions(effectiveCutoff);
    bills = await adapter.readBills(effectiveCutoff);
    activity = await adapter.readActivity(period);
    controlsAfter = await adapter.readControls(period);
  } catch (err) {
    return {
      status: isPermanentError(err) ? 'paused' : 'failed',
      batchKey,
      attempts: 0,
      reason: err?.code ?? err?.message ?? 'READ_ERROR',
    };
  }

  if (!controlsMatch(controlsBefore, controlsAfter)) {
    return {
      status: 'paused',
      batchKey,
      attempts: 0,
      reason: 'CONTROL_TOTAL_DRIFT',
    };
  }

  const payload = {
    batchKey,
    company,
    cutoff: cutoff ?? controlsAfter.cutoff,
    period: period ?? controlsAfter.period,
    masters,
    positions,
    bills,
    activity,
    controls: controlsAfter,
  };

  let attempts = 0;
  while (attempts < maxRetries) {
    attempts += 1;
    try {
      await uploadBatch(payload);
      return {
        status: 'published',
        batchKey,
        attempts,
      };
    } catch (err) {
      const reason = err?.code ?? err?.message ?? 'UPLOAD_ERROR';
      if (isPermanentError(err)) {
        return {
          status: 'paused',
          batchKey,
          attempts,
          reason,
        };
      }
      if (attempts >= maxRetries) {
        return {
          status: 'failed',
          batchKey,
          attempts,
          reason,
        };
      }
      await delayFn(computeBackoffMs(attempts));
    }
  }

  return {
    status: 'failed',
    batchKey,
    attempts,
    reason: 'MAX_RETRIES_EXCEEDED',
  };
}
