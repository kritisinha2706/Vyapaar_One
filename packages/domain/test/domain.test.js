import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  addMoney,
  canonicalJson,
  classifyAgingBucket,
  computeBatchDigest,
  daysPastDue,
  formatDecimal,
  isSnapshotStale,
  normalizeQuantity,
  parseDecimal,
  summarizeBills,
  sumMoney,
} from '../src/index.js';

const fixtureBatch = JSON.parse(
  readFileSync(new URL('../../../fixtures/batch.json', import.meta.url), 'utf8'),
);

test('decimal arithmetic is exact with no floating-point drift', () => {
  assert.equal(addMoney('0.10', '0.20'), '0.30');
  assert.equal(sumMoney(['0.10', '0.20', '0.30']), '0.60');
  assert.equal(sumMoney([]), '0.00');
  assert.equal(parseDecimal('12345678901234567890.12', 2), 1234567890123456789012n);
  assert.equal(formatDecimal(1234567890123456789012n, 2), '12345678901234567890.12');
  assert.equal(formatDecimal(0n, 2), '0.00');
  assert.equal(parseDecimal('-0.00', 2), 0n);
});

test('decimal rejects invalid inputs and supports negative quantities', () => {
  for (const bad of [12.34, null, undefined, '', ' 1.00', '1.00 ', '1e2', 'NaN', 'Infinity', '+1.00', '1.', '.5', '1.005']) {
    assert.throws(() => parseDecimal(bad, 2));
  }
  assert.equal(normalizeQuantity('1000'), '1000');
  assert.equal(normalizeQuantity('12.340000'), '12.34');
  assert.equal(normalizeQuantity('-5.500'), '-5.5');
  assert.equal(normalizeQuantity('-0.000000'), '0');
  assert.equal(normalizeQuantity('0.000001'), '0.000001');
  assert.throws(() => normalizeQuantity('0.0000001'));
  assert.throws(() => normalizeQuantity('1e-3'));
});

test('T09 aging buckets match 0, 1, 30, 31, 60, 61 days past due and null', () => {
  const businessDate = '2026-12-23';
  const cases = [
    ['2026-12-24', -1, 'current'],
    ['2026-12-23', 0, 'current'],
    ['2026-12-22', 1, '1-30'],
    ['2026-11-23', 30, '1-30'],
    ['2026-11-22', 31, '31-60'],
    ['2026-10-24', 60, '31-60'],
    ['2026-10-23', 61, '61+'],
    [null, null, 'unknown'],
  ];

  for (const [due, expectedDays, expectedBucket] of cases) {
    assert.equal(daysPastDue(due, businessDate), expectedDays, `due=${due}`);
    assert.equal(classifyAgingBucket(due, businessDate), expectedBucket, `due=${due}`);
  }
  assert.throws(() => daysPastDue('2026-02-30', businessDate));
});

test('summarizeBills on fixtures/batch.json matches Api.md totals', () => {
  assert.deepEqual(summarizeBills(fixtureBatch.bills, fixtureBatch.date), {
    outstanding: '120000.00',
    overdue: '60000.00',
    unknownDue: '20000.00',
  });
});

test('canonicalJson and computeBatchDigest are deterministic across key order and sensitive to changes', () => {
  const a = { b: 1, a: { y: '2', x: '1' }, list: [{ z: 1, a: 2 }] };
  const b = { list: [{ a: 2, z: 1 }], a: { x: '1', y: '2' }, b: 1 };
  assert.equal(canonicalJson(a), canonicalJson(b));
  assert.equal(computeBatchDigest(a), computeBatchDigest(b));

  const modified = structuredClone(fixtureBatch);
  modified.stock[0].quantity = '1001';
  assert.notEqual(computeBatchDigest(fixtureBatch), computeBatchDigest(modified));

  assert.equal(canonicalJson({ a: 1, b: undefined }), '{"a":1}');
  assert.equal(canonicalJson([1, undefined, 2]), '[1,null,2]');
  assert.equal(
    canonicalJson({ at: new Date('2026-12-23T05:00:00.000Z') }),
    '{"at":"2026-12-23T05:00:00.000Z"}',
  );
});

test('isSnapshotStale respects threshold boundary', () => {
  const cutoff = '2026-12-23T05:00:00Z';
  assert.equal(isSnapshotStale({ cutoff, now: '2026-12-23T05:00:00Z', staleAfterSeconds: 900 }), false);
  assert.equal(isSnapshotStale({ cutoff, now: '2026-12-23T05:15:00Z', staleAfterSeconds: 900 }), false);
  assert.equal(isSnapshotStale({ cutoff, now: '2026-12-23T05:15:01Z', staleAfterSeconds: 900 }), true);
  assert.equal(isSnapshotStale({ cutoff, now: '2026-12-23T05:16:00Z', staleAfterSeconds: 900 }), true);
});
