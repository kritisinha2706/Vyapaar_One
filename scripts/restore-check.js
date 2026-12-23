import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

function sortedDigests(list) {
  return Array.isArray(list) ? [...list].map(String).sort() : null;
}

function digestsEqual(a, b) {
  const left = sortedDigests(a);
  const right = sortedDigests(b);
  if (!left || !right || left.length !== right.length) return false;
  return left.every((val, idx) => val === right[idx]);
}

/**
 * T29 restore parity & safety check.
 * Compares cutoff, movementSum, rowCount, and sorted proofDigests between
 * source and restored snapshots, and confirms side effects stay disabled.
 */
export function verifyRestoreParity({ source, restored, env = {} }) {
  const mismatches = [];

  if (!source || !restored) {
    return { ok: false, mismatches: ['missing source or restored snapshot'] };
  }

  if (source.cutoff !== restored.cutoff) {
    mismatches.push(`cutoff mismatch: source=${source.cutoff} restored=${restored.cutoff}`);
  }
  if (source.movementSum !== restored.movementSum) {
    mismatches.push(`movementSum mismatch: source=${source.movementSum} restored=${restored.movementSum}`);
  }
  if (source.rowCount !== restored.rowCount) {
    mismatches.push(`rowCount mismatch: source=${source.rowCount} restored=${restored.rowCount}`);
  }
  if (!digestsEqual(source.proofDigests, restored.proofDigests)) {
    mismatches.push('proofDigests mismatch');
  }
  if (env.POSTING_ENABLED === 'true') {
    mismatches.push('side effect guard failed: POSTING_ENABLED must not be true during restore');
  }
  if (env.IMPORT_MODE === 'approved_reader') {
    mismatches.push('side effect guard failed: IMPORT_MODE must not be approved_reader during restore');
  }

  return { ok: mismatches.length === 0, mismatches };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const sha = (v) => createHash('sha256').update(v).digest('hex');
  const digests = [sha('proof:batch-001:vch-1'), sha('proof:batch-001:vch-2')];
  const source = {
    cutoff: '2026-12-23T18:30:00Z',
    movementSum: '125400.50',
    rowCount: 42,
    proofDigests: digests,
  };
  const restored = {
    ...source,
    proofDigests: [...digests].reverse(),
  };
  const env = {
    POSTING_ENABLED: process.env.POSTING_ENABLED === 'true' ? 'true' : 'false',
    IMPORT_MODE: process.env.IMPORT_MODE === 'approved_reader' ? 'approved_reader' : 'fixture',
  };

  const result = verifyRestoreParity({ source, restored, env });
  if (result.ok) {
    console.log(
      `T29 restore drill PASS: cutoff=${source.cutoff} movementSum=${source.movementSum} rowCount=${source.rowCount} digests=${source.proofDigests.length} posting=disabled importMode=${env.IMPORT_MODE}`
    );
  } else {
    console.error(`T29 restore drill FAIL: ${result.mismatches.join('; ')}`);
    process.exit(1);
  }
}
