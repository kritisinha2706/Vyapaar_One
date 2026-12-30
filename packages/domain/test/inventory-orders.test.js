import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  QTY_SCALE,
  applyInventoryDeltas,
  computeAvailable,
  computeCreditExposure,
  computeLineAmount,
  computeRemainingQty,
  isQuoteFresh,
  rebuildBalanceFromMovements,
  validateReceiptLine,
  validateTransferLine,
} from '../src/index.js';

describe('inventory domain rules (S07)', () => {
  it('exports QTY_SCALE = 6', () => {
    assert.equal(QTY_SCALE, 6);
  });

  it('T15: walks all 7 Rules.md inventory events and matches rebuildBalanceFromMovements', () => {
    const movements = [
      { physicalDelta: '1000' }, // 1. Opening
      { damagedDelta: '100' }, // 2. Damage
      { reservedDelta: '500' }, // 3. Approve / reserve
      { physicalDelta: '-300', reservedDelta: '-300' }, // 4. Ship 300
      { physicalDelta: '0', damagedDelta: '0', reservedDelta: '0' }, // 5. Match invoice 300
      { reservedDelta: '-200' }, // 6. Cancel 200
      { physicalDelta: '-100', damagedDelta: '-100' }, // 7. Dispose damaged 100
    ];

    let state = { physical: '0', damaged: '0', reserved: '0' };

    state = applyInventoryDeltas(state, movements[0]);
    assert.deepEqual(state, {
      physical: '1000',
      damaged: '0',
      reserved: '0',
      rawAvailable: '1000',
      available: '1000',
      shortage: '0',
      hasShortage: false,
    });

    state = applyInventoryDeltas(state, movements[1]);
    assert.equal(state.available, '900');

    state = applyInventoryDeltas(state, movements[2]);
    assert.equal(state.available, '400');

    state = applyInventoryDeltas(state, movements[3]);
    assert.equal(state.physical, '700');
    assert.equal(state.reserved, '200');
    assert.equal(state.available, '400');

    state = applyInventoryDeltas(state, movements[4]);
    assert.equal(state.physical, '700');
    assert.equal(state.damaged, '100');
    assert.equal(state.reserved, '200');
    assert.equal(state.available, '400');

    state = applyInventoryDeltas(state, movements[5]);
    assert.equal(state.reserved, '0');
    assert.equal(state.available, '600');

    state = applyInventoryDeltas(state, movements[6]);
    assert.deepEqual(state, {
      physical: '600',
      damaged: '0',
      reserved: '0',
      rawAvailable: '600',
      available: '600',
      shortage: '0',
      hasShortage: false,
    });

    assert.deepEqual(rebuildBalanceFromMovements(movements), state);
  });

  it('surfaces shortage when damaged + reserved exceeds physical', () => {
    assert.deepEqual(
      computeAvailable({ physical: '100', damaged: '20', reserved: '90' }),
      {
        rawAvailable: '-10',
        available: '0',
        shortage: '10',
        hasShortage: true,
      },
    );
  });

  it('rejects negative physical, negative damaged, damaged > physical, and negative reserved', () => {
    const base = { physical: '100', damaged: '10', reserved: '20' };
    assert.throws(() => applyInventoryDeltas(base, { physicalDelta: '-101' }), RangeError);
    assert.throws(() => applyInventoryDeltas(base, { damagedDelta: '-11' }), RangeError);
    assert.throws(() => applyInventoryDeltas(base, { damagedDelta: '91' }), RangeError);
    assert.throws(() => applyInventoryDeltas(base, { reservedDelta: '-21' }), RangeError);
  });

  it('T13: validates receipt line math and rejects damaged > accepted or over-receipt', () => {
    assert.deepEqual(
      validateReceiptLine({ ordered: '500', accepted: '495', damaged: '10' }),
      {
        ok: true,
        sellable: '485',
        damaged: '10',
        rejected: '0',
        outstanding: '5',
      },
    );

    const badDamage = validateReceiptLine({ ordered: '500', accepted: '10', damaged: '11' });
    assert.equal(badDamage.ok, false);
    assert.ok(badDamage.error);

    const overReceipt = validateReceiptLine({
      ordered: '500',
      alreadyAccepted: '495',
      accepted: '6',
    });
    assert.equal(overReceipt.ok, false);
    assert.ok(overReceipt.error);

    const allowedOver = validateReceiptLine({
      ordered: '500',
      alreadyAccepted: '495',
      accepted: '6',
      allowOverReceipt: true,
    });
    assert.equal(allowedOver.ok, true);
    assert.equal(allowedOver.outstanding, '0');
  });

  it('T14: validates transfer line math and rejects received + lossApproved > shipped', () => {
    assert.deepEqual(validateTransferLine({ shipped: '100', received: '98' }), {
      ok: true,
      inTransit: '2',
    });

    const overTransfer = validateTransferLine({
      shipped: '100',
      received: '98',
      lossApproved: '3',
    });
    assert.equal(overTransfer.ok, false);
    assert.ok(overTransfer.error);
  });
});

describe('orders domain rules (S08)', () => {
  it('matches Rules.md credit exposure example and posting shift', () => {
    const initial = computeCreditExposure({
      limit: '500000.00',
      postedOutstanding: '350000.00',
      approvedUnbilled: '50000.00',
      newCommitment: '150000.00',
    });
    assert.deepEqual(initial, {
      limit: '500000.00',
      postedOutstanding: '350000.00',
      approvedUnbilled: '50000.00',
      newCommitment: '150000.00',
      projected: '550000.00',
      excess: '50000.00',
      requiresOverride: true,
    });

    const afterPosting = computeCreditExposure({
      limit: '500000.00',
      postedOutstanding: '380000.00',
      approvedUnbilled: '20000.00',
      newCommitment: '150000.00',
    });
    assert.equal(afterPosting.projected, '550000.00');
    assert.equal(afterPosting.excess, '50000.00');
    assert.equal(afterPosting.requiresOverride, true);
  });

  it('computeLineAmount uses exact decimal math with half-up rounding', () => {
    assert.equal(computeLineAmount({ qty: '0.1', rate: '0.20' }), '0.02');
    assert.equal(computeLineAmount({ qty: '1.005', rate: '1.00' }), '1.01');
    assert.equal(computeLineAmount({ qty: '3', rate: '19.99' }), '59.97');
    assert.equal(computeLineAmount({ qty: '2.5', rate: '0.01' }), '0.03');
  });

  it('computeRemainingQty subtracts dispatched and cancelled and rejects negative', () => {
    assert.equal(
      computeRemainingQty({ approvedQty: '100', dispatchedQty: '40', cancelledQty: '15.5' }),
      '44.5',
    );
    assert.throws(
      () => computeRemainingQty({ approvedQty: '10', dispatchedQty: '7', cancelledQty: '4' }),
      RangeError,
    );
  });

  it('T18: isQuoteFresh detects stale price version or rate change', () => {
    assert.deepEqual(
      isQuoteFresh({
        orderQuoteVersion: 2,
        currentPriceVersion: 2,
        orderRate: '100.00',
        currentRate: '100.00',
      }),
      { fresh: true },
    );

    const staleVersion = isQuoteFresh({
      orderQuoteVersion: 1,
      currentPriceVersion: 2,
      orderRate: '100.00',
      currentRate: '100.00',
    });
    assert.equal(staleVersion.fresh, false);
    assert.ok(staleVersion.reason);

    const staleRate = isQuoteFresh({
      orderQuoteVersion: 2,
      currentPriceVersion: 2,
      orderRate: '100.00',
      currentRate: '105.00',
    });
    assert.equal(staleRate.fresh, false);
    assert.ok(staleRate.reason);

    const missingVersions = isQuoteFresh({
      orderQuoteVersion: undefined,
      currentPriceVersion: undefined,
    });
    assert.equal(missingVersions.fresh, false);
  });
});
