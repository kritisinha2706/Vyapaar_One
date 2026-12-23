import { formatDecimal, parseDecimal } from './decimal.js';

const MONEY_SCALE = 2;

function parseMoney(value) {
  return parseDecimal(value, MONEY_SCALE);
}

function fmtMoney(value) {
  return formatDecimal(value, MONEY_SCALE);
}

export function validatePaymentAllocation({
  receiptAmount,
  alreadyAllocated = '0.00',
  newAllocation,
}) {
  const receipt = parseMoney(receiptAmount);
  const allocated = parseMoney(alreadyAllocated);
  const incoming = parseMoney(newAllocation);
  const unapplied = receipt - allocated - incoming;
  const safeUnapplied = fmtMoney(unapplied < 0n ? 0n : unapplied);

  if (receipt <= 0n || incoming <= 0n || allocated < 0n) {
    return {
      ok: false,
      unapplied: safeUnapplied,
      error: 'Receipt and new allocation must be positive, and already allocated must be non-negative',
    };
  }
  if (unapplied < 0n) {
    return {
      ok: false,
      unapplied: safeUnapplied,
      error: 'Allocation exceeds receipt amount',
    };
  }

  return { ok: true, unapplied: safeUnapplied };
}

export function evaluatePostingReconciliation({
  expectedParty,
  expectedAmount,
  candidates,
}) {
  if (candidates.length === 0) {
    return {
      state: 'unknown',
      action: 'MANUAL_REVIEW_NO_RETRY',
      reason: 'No matching posting candidate found',
    };
  }

  if (candidates.length > 1) {
    return {
      state: 'conflict',
      action: 'ACCOUNTANT_RECONCILE',
      reason: `Multiple (${candidates.length}) posting candidates found`,
    };
  }

  const candidate = candidates[0];
  const partyMatch = candidate.party === expectedParty;
  const amountMatch = parseMoney(candidate.amount) === parseMoney(expectedAmount);

  if (partyMatch && amountMatch) {
    return {
      state: 'confirmed',
      action: 'PERSIST_REF',
      confirmedRef: candidate.externalRef,
    };
  }

  const mismatches = [];
  if (!partyMatch) mismatches.push('party');
  if (!amountMatch) mismatches.push('amount');

  return {
    state: 'conflict',
    action: 'FREEZE_FOR_REVIEW',
    reason: `Candidate mismatch on ${mismatches.join(' and ')}`,
  };
}

export function assertNotSelfApproval({ makerRef, checkerRef }) {
  if (makerRef === checkerRef) {
    const err = new Error(`SELF_APPROVAL_FORBIDDEN: maker and checker cannot be the same (${makerRef})`);
    err.code = 'SELF_APPROVAL_FORBIDDEN';
    throw err;
  }
}
