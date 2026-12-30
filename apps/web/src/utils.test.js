import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatIST,
  formatINR,
  daysBetween,
  classifyAgingBucket,
  sortStock,
  sortBills,
  formatFailureReason,
  parseHashRoute,
  buildHashRoute,
} from './utils.js';

test('formatIST renders Asia/Kolkata timestamp as Design.md M01 format', () => {
  assert.equal(formatIST('2026-12-23T05:00:00Z'), '23 Dec 2026, 10:30 IST');
  assert.equal(formatIST('2026-12-23T18:30:00Z'), '24 Dec 2026, 00:00 IST');
  assert.equal(formatIST(null), '—');
});

test('formatINR formats exact decimal strings with Indian grouping', () => {
  assert.equal(formatINR('120000.00'), '₹1,20,000.00');
  assert.equal(formatINR('180000.00'), '₹1,80,000.00');
  assert.equal(formatINR('60000.00'), '₹60,000.00');
  assert.equal(formatINR('20000.00'), '₹20,000.00');
  assert.equal(formatINR('999.5'), '₹999.50');
  assert.equal(formatINR('1234567890.25'), '₹1,23,45,67,890.25');
  assert.equal(formatINR('-500.00'), '-₹500.00');
  assert.equal(formatINR('100.129'), '₹100.129');
  assert.equal(formatINR('1234.5678'), '₹1,234.5678');
  assert.equal(formatINR(null), '—');
});

test('daysBetween computes exact UTC calendar day difference', () => {
  assert.equal(daysBetween('2026-12-23', '2026-12-23'), 0);
  assert.equal(daysBetween('2026-12-22', '2026-12-23'), 1);
  assert.equal(daysBetween('2026-11-23', '2026-12-23'), 30);
  assert.equal(daysBetween('2026-12-25', '2026-12-23'), -2);
});

test('classifyAgingBucket matches T09 (0, 1, 30, 31, 60, 61 days past due + future + null)', () => {
  const businessDate = '2026-12-23';

  // Future due date => current ("Due later")
  const future = classifyAgingBucket('2026-12-30', businessDate);
  assert.equal(future.bucket, 'current');
  assert.equal(future.label, 'Due later');

  // 0 days past due => current ("Due today", separate from Overdue)
  const day0 = classifyAgingBucket('2026-12-23', businessDate);
  assert.equal(day0.bucket, 'current');
  assert.equal(day0.chip, 'Due later/today');
  assert.equal(day0.label, 'Due today');

  // 1 and 30 days => 1-30
  assert.equal(classifyAgingBucket('2026-12-22', businessDate).bucket, '1-30');
  assert.equal(classifyAgingBucket('2026-11-23', businessDate).bucket, '1-30');

  // 31 and 60 days => 31-60
  assert.equal(classifyAgingBucket('2026-11-22', businessDate).bucket, '31-60');
  assert.equal(classifyAgingBucket('2026-10-24', businessDate).bucket, '31-60');

  // 61 days => 61+
  assert.equal(classifyAgingBucket('2026-10-23', businessDate).bucket, '61+');

  // null => unknown
  const unknown = classifyAgingBucket(null, businessDate);
  assert.equal(unknown.bucket, 'unknown');
  assert.equal(unknown.chip, 'Unknown');
});

test('sortStock sorts by yard then sku', () => {
  const sorted = sortStock([
    { yard: 'B', sku: 'A01' },
    { yard: 'A', sku: 'T12' },
    { yard: 'A', sku: 'C50' },
  ]);
  assert.deepEqual(sorted, [
    { yard: 'A', sku: 'C50' },
    { yard: 'A', sku: 'T12' },
    { yard: 'B', sku: 'A01' },
  ]);
});

test('sortBills sorts oldest due first, nulls last, then stable key', () => {
  const sorted = sortBills([
    { key: '3', due: null },
    { key: '2', due: '2026-12-23' },
    { key: '1', due: '2026-11-23' },
    { key: '4', due: '2026-11-23' },
  ]);
  assert.deepEqual(
    sorted.map((b) => b.key),
    ['1', '4', '2', '3']
  );
});

test('hash route parse and build preserve route and search params', () => {
  const hash = buildHashRoute('stock', { yard: 'A', sku: 'T12', empty: '' });
  assert.equal(hash, '#/stock?yard=A&sku=T12');
  assert.deepEqual(parseHashRoute(hash), {
    route: 'stock',
    params: { yard: 'A', sku: 'T12' },
  });
  assert.deepEqual(parseHashRoute('#/unknown?x=1'), {
    route: 'overview',
    params: { x: '1' },
  });
});

test('formatFailureReason maps STALE_CUTOFF explicitly', () => {
  const info = formatFailureReason('STALE_CUTOFF');
  assert.equal(info.title, 'Older cutoff rejected');
});
