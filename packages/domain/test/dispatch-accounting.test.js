import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertNotSelfApproval,
  computeNetWeight,
  evaluatePostingReconciliation,
  validateDeliverySplit,
  validateDispatchQuantity,
  validateMixedLoad,
  validatePaymentAllocation,
} from '../src/index.js';

test('T19: net weight and mixed-load allocation check', () => {
  const netKg = computeNetWeight({ grossKg: '12850', tareKg: '8500' });
  assert.equal(netKg, '4350');

  const shortAlloc = validateMixedLoad({
    netKg,
    allocations: [{ qty: '2500' }, { qty: '1800' }],
  });
  assert.equal(shortAlloc.ok, false);
  assert.equal(shortAlloc.netKg, '4350');
  assert.equal(shortAlloc.allocatedKg, '4300');
  assert.equal(shortAlloc.unallocatedKg, '50');
  assert.ok(shortAlloc.error);

  const exactAlloc = validateMixedLoad({
    netKg,
    allocations: [{ qty: '2500' }, { qty: '1850' }],
  });
  assert.equal(exactAlloc.ok, true);
  assert.equal(exactAlloc.unallocatedKg, '0');
});

test('computeNetWeight rejects negative weights and gross <= tare', () => {
  assert.throws(() => computeNetWeight({ grossKg: '-10', tareKg: '5' }), RangeError);
  assert.throws(() => computeNetWeight({ grossKg: '100', tareKg: '-1' }), RangeError);
  assert.throws(() => computeNetWeight({ grossKg: '500', tareKg: '500' }), RangeError);
  assert.throws(() => computeNetWeight({ grossKg: '499', tareKg: '500' }), RangeError);
});

test('T21: dispatch excess load hold', () => {
  const hold = validateDispatchQuantity({
    remainingQty: '500',
    requestedQty: '512',
  });
  assert.equal(hold.ok, false);
  assert.equal(hold.code, 'EXCESS_LOAD_HOLD');
  assert.equal(hold.excessQty, '12');
  assert.ok(hold.message);

  const allowed = validateDispatchQuantity({
    remainingQty: '500',
    requestedQty: '512',
    allowExcess: true,
  });
  assert.equal(allowed.ok, true);

  const invalid = validateDispatchQuantity({
    remainingQty: '500',
    requestedQty: '0',
  });
  assert.equal(invalid.ok, false);
});

test('T22: delivery split records dispute without auto stock return', () => {
  const split = validateDeliverySplit({
    dispatchedQty: '300',
    acceptedQty: '290',
    disputedQty: '10',
  });
  assert.equal(split.ok, true);
  assert.equal(split.pendingQty, '0');
  assert.equal(split.disputedQty, '10');
  assert.equal(split.autoStockReturn, false);

  const overSplit = validateDeliverySplit({
    dispatchedQty: '300',
    acceptedQty: '295',
    disputedQty: '10',
  });
  assert.equal(overSplit.ok, false);

  const negSplit = validateDeliverySplit({
    dispatchedQty: '300',
    acceptedQty: '-1',
    disputedQty: '10',
  });
  assert.equal(negSplit.ok, false);
});

test('T24: reconciliation confirms single exact candidate', () => {
  const res = evaluatePostingReconciliation({
    expectedParty: 'ABC Traders',
    expectedAmount: '50000.00',
    candidates: [
      { externalRef: 'TALLY-101', party: 'ABC Traders', amount: '50000.00' },
    ],
  });
  assert.deepEqual(res, {
    state: 'confirmed',
    action: 'PERSIST_REF',
    confirmedRef: 'TALLY-101',
  });
});

test('T25: reconciliation flags conflicts on amount mismatch and multiple candidates', () => {
  const mismatch = evaluatePostingReconciliation({
    expectedParty: 'ABC Traders',
    expectedAmount: '50000.00',
    candidates: [
      { externalRef: 'TALLY-102', party: 'ABC Traders', amount: '49500.00' },
    ],
  });
  assert.equal(mismatch.state, 'conflict');
  assert.equal(mismatch.action, 'FREEZE_FOR_REVIEW');
  assert.ok(mismatch.reason);

  const multi = evaluatePostingReconciliation({
    expectedParty: 'ABC Traders',
    expectedAmount: '50000.00',
    candidates: [
      { externalRef: 'TALLY-103', party: 'ABC Traders', amount: '50000.00' },
      { externalRef: 'TALLY-104', party: 'ABC Traders', amount: '50000.00' },
    ],
  });
  assert.equal(multi.state, 'conflict');
  assert.equal(multi.action, 'ACCOUNTANT_RECONCILE');
  assert.ok(multi.reason);

  const none = evaluatePostingReconciliation({
    expectedParty: 'ABC Traders',
    expectedAmount: '50000.00',
    candidates: [],
  });
  assert.equal(none.state, 'unknown');
  assert.equal(none.action, 'MANUAL_REVIEW_NO_RETRY');
});

test('T26: payment allocation leaves exact unapplied amount and rejects over-allocation', () => {
  const res = validatePaymentAllocation({
    receiptAmount: '70000.00',
    newAllocation: '50000.00',
  });
  assert.deepEqual(res, { ok: true, unapplied: '20000.00' });

  const over = validatePaymentAllocation({
    receiptAmount: '70000.00',
    alreadyAllocated: '50000.00',
    newAllocation: '20000.01',
  });
  assert.equal(over.ok, false);
  assert.ok(over.error);

  const zero = validatePaymentAllocation({
    receiptAmount: '70000.00',
    newAllocation: '0.00',
  });
  assert.equal(zero.ok, false);
});

test('T27: assertNotSelfApproval rejects equal maker and checker', () => {
  assert.throws(
    () => assertNotSelfApproval({ makerRef: 'user-1', checkerRef: 'user-1' }),
    (err) => err.code === 'SELF_APPROVAL_FORBIDDEN',
  );
  assert.doesNotThrow(() =>
    assertNotSelfApproval({ makerRef: 'user-1', checkerRef: 'user-2' }),
  );
});
