import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateBatchBusinessRules, validateSchema } from '../src/index.js';

const fixtureBatch = JSON.parse(
  readFileSync(new URL('../../../fixtures/batch.json', import.meta.url), 'utf8'),
);

const apiSummaryExample = {
  meta: {
    company: 'VYAPAAR-01',
    batch: 'INPROD-001',
    cutoff: '2026-12-23T05:00:00Z',
    date: '2026-12-23',
    stale: false,
    fixture: true,
  },
  sales: '180000.00',
  purchases: '125000.00',
  outstanding: '120000.00',
  overdue: '60000.00',
  unknownDue: '20000.00',
};

test('validates fixtures/batch.json against Batch and Api.md example against Summary', () => {
  assert.deepEqual(validateSchema(fixtureBatch, 'Batch'), { ok: true, value: fixtureBatch });
  assert.deepEqual(validateSchema(apiSummaryExample, 'Summary'), {
    ok: true,
    value: apiSummaryExample,
  });
});

test('rejects extra properties, invalid decimals, invalid dates, and unauthorized nulls', () => {
  const withExtra = { ...fixtureBatch, extra: true };
  assert.equal(validateSchema(withExtra, 'Batch').ok, false);

  const badMoney = structuredClone(fixtureBatch);
  badMoney.sales = '180000.0';
  assert.equal(validateSchema(badMoney, 'Batch').ok, false);

  const badQty = structuredClone(fixtureBatch);
  badQty.stock[0].quantity = '1.1234567';
  assert.equal(validateSchema(badQty, 'Batch').ok, false);

  const numQty = structuredClone(fixtureBatch);
  numQty.stock[0].quantity = 1000;
  assert.equal(validateSchema(numQty, 'Batch').ok, false);

  const badDate = structuredClone(fixtureBatch);
  badDate.date = '2026-02-30';
  assert.equal(validateSchema(badDate, 'Batch').ok, false);

  const badDateTime = structuredClone(fixtureBatch);
  badDateTime.cutoff = '2026-12-23 05:00:00Z';
  assert.equal(validateSchema(badDateTime, 'Batch').ok, false);

  const nullIssued = structuredClone(fixtureBatch);
  nullIssued.bills[0].issued = null;
  assert.equal(validateSchema(nullIssued, 'Batch').ok, false);

  const validNullDue = structuredClone(fixtureBatch);
  validNullDue.bills[0].due = null;
  assert.equal(validateSchema(validNullDue, 'Batch').ok, true);
});

test('validateBatchBusinessRules checks company match, duplicate keys, and future cutoff', () => {
  const nowIso = '2026-12-23T05:05:00Z';
  assert.deepEqual(
    validateBatchBusinessRules(fixtureBatch, { queryCompany: 'VYAPAAR-01', nowIso }),
    { ok: true },
  );

  const missingCompany = validateBatchBusinessRules(fixtureBatch, {
    queryCompany: '',
    nowIso,
  });
  assert.equal(missingCompany.ok, false);
  assert.equal(missingCompany.code, 'INVALID_QUERY');

  const mismatch = validateBatchBusinessRules(fixtureBatch, {
    queryCompany: 'MERIDIAN-02',
    nowIso,
  });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.code, 'INVALID_BATCH');

  const dupStock = structuredClone(fixtureBatch);
  dupStock.stock.push({ ...dupStock.stock[0] });
  const dupStockRes = validateBatchBusinessRules(dupStock, {
    queryCompany: 'VYAPAAR-01',
    nowIso,
  });
  assert.equal(dupStockRes.ok, false);
  assert.equal(dupStockRes.code, 'INVALID_BATCH');

  const dupBill = structuredClone(fixtureBatch);
  dupBill.bills.push({ ...dupBill.bills[0] });
  const dupBillRes = validateBatchBusinessRules(dupBill, {
    queryCompany: 'VYAPAAR-01',
    nowIso,
  });
  assert.equal(dupBillRes.ok, false);
  assert.equal(dupBillRes.code, 'INVALID_BATCH');

  const future = validateBatchBusinessRules(fixtureBatch, {
    queryCompany: 'VYAPAAR-01',
    nowIso: '2026-12-23T04:59:59Z',
  });
  assert.equal(future.ok, false);
  assert.equal(future.code, 'INVALID_BATCH');
});
