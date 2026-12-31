import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { createFixtureAdapter } from '../src/fixtureAdapter.js';
import { createTallyAdapter } from '../src/tallyAdapter.stub.js';
import { runSyncCycle } from '../src/syncClient.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixtureBatchPath = path.resolve(__dirname, '../../../fixtures/batch.json');

describe('fixtureAdapter', () => {
  it('loads fixtures/batch.json and exposes all 6 adapter methods cleanly', async () => {
    const adapter = createFixtureAdapter({
      batchPath: fixtureBatchPath,
      companyCode: 'VYAPAAR-01',
    });

    const company = await adapter.identifyCompany();
    assert.deepEqual(company, {
      externalCompanyKey: 'VYAPAAR-01',
      companyCode: 'VYAPAAR-01',
      source: 'fixture',
    });

    const masters = await adapter.readMasters();
    assert.equal(masters.godowns.length, 1);
    assert.equal(masters.variants.length, 2);
    assert.equal(masters.parties.length, 1);

    const positions = await adapter.readPositions('2026-12-23T05:00:00Z');
    assert.equal(positions.length, 2);
    assert.equal(positions[0].sku, 'T12');
    assert.equal(positions[0].quantity, '1000');

    const bills = await adapter.readBills('2026-12-23T05:00:00Z');
    assert.equal(bills.length, 3);
    assert.equal(bills[2].due, null);
    assert.equal(bills[2].open, '20000.00');

    const activity = await adapter.readActivity('2026-12-23');
    assert.equal(activity.sales, '180000.00');
    assert.equal(activity.purchases, '125000.00');

    const controls = await adapter.readControls('2026-12-23');
    assert.deepEqual(controls.counts, { stock: 2, bills: 3 });
    assert.equal(controls.totals.billsOpen, '120000.00');
    assert.equal(controls.totals.stockQuantity, '1495.000000');
  });

  it('preserves 6-decimal stock quantities in readControls without truncation', async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'vyapaar-connector-'));
    const batchFile = path.join(tmpDir, 'batch.json');
    try {
      await writeFile(
        batchFile,
        JSON.stringify({
          company: 'VYAPAAR-01',
          batch: 'B-DEC6',
          cutoff: '2026-12-23T05:00:00Z',
          date: '2026-12-23',
          sales: '100.00',
          purchases: '50.00',
          stock: [
            { yard: 'A', sku: 'T12', label: 'TMT 12', unit: 'mt', quantity: '1.0004' },
            { yard: 'A', sku: 'C50', label: 'Cement', unit: 'mt', quantity: '1.0006' },
            { yard: 'A', sku: 'W10', label: 'Wire', unit: 'mt', quantity: '0.000005' },
          ],
          bills: [],
        }),
        'utf8'
      );

      const adapter = createFixtureAdapter({ batchPath: batchFile, companyCode: 'VYAPAAR-01' });
      const controls = await adapter.readControls('2026-12-23');
      assert.equal(controls.totals.stockQuantity, '2.001005');
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('tallyAdapter.stub', () => {
  it('rejects every method with DISCOVERY_REQUIRED', async () => {
    const adapter = createTallyAdapter();
    const calls = [
      () => adapter.identifyCompany(),
      () => adapter.readMasters(),
      () => adapter.readPositions('2026-12-23T05:00:00Z'),
      () => adapter.readBills('2026-12-23T05:00:00Z'),
      () => adapter.readActivity('2026-12-23'),
      () => adapter.readControls('2026-12-23'),
    ];

    for (const call of calls) {
      await assert.rejects(call, (err) => {
        assert.equal(err.code, 'DISCOVERY_REQUIRED');
        assert.match(err.message, /Phase 0 discovery/i);
        return true;
      });
    }
  });
});

describe('syncClient', () => {
  it('retries a transient transport error reusing the exact same batchKey and succeeds on attempt 2', async () => {
    const adapter = createFixtureAdapter({
      batchPath: fixtureBatchPath,
      companyCode: 'VYAPAAR-01',
    });

    const seenBatchKeys = [];
    const delays = [];

    const result = await runSyncCycle({
      adapter,
      maxRetries: 3,
      delayFn: async (ms) => {
        delays.push(ms);
      },
      uploadBatch: async (payload) => {
        seenBatchKeys.push(payload.batchKey);
        if (seenBatchKeys.length === 1) {
          const err = new Error('network reset');
          err.code = 'ECONNRESET';
          throw err;
        }
      },
    });

    assert.equal(result.status, 'published');
    assert.equal(result.attempts, 2);
    assert.equal(seenBatchKeys.length, 2);
    assert.equal(seenBatchKeys[0], seenBatchKeys[1]);
    assert.equal(result.batchKey, seenBatchKeys[0]);
    assert.equal(delays.length, 1);
  });

  it('stops immediately (1 attempt) on 422 UNKNOWN_MAPPING', async () => {
    const adapter = createFixtureAdapter({
      batchPath: fixtureBatchPath,
      companyCode: 'VYAPAAR-01',
    });

    let attempts = 0;
    const result = await runSyncCycle({
      adapter,
      maxRetries: 3,
      delayFn: async () => {
        throw new Error('should not sleep on permanent error');
      },
      uploadBatch: async () => {
        attempts += 1;
        const err = new Error('unknown mapping');
        err.status = 422;
        err.code = 'UNKNOWN_MAPPING';
        throw err;
      },
    });

    assert.equal(attempts, 1);
    assert.equal(result.attempts, 1);
    assert.equal(result.status, 'paused');
    assert.equal(result.reason, 'UNKNOWN_MAPPING');
  });

  it('stops immediately (1 attempt) on 401 UNAUTHENTICATED', async () => {
    const adapter = createFixtureAdapter({
      batchPath: fixtureBatchPath,
      companyCode: 'VYAPAAR-01',
    });

    let attempts = 0;
    const result = await runSyncCycle({
      adapter,
      maxRetries: 3,
      delayFn: async () => {
        throw new Error('should not sleep on permanent error');
      },
      uploadBatch: async () => {
        attempts += 1;
        const err = new Error('unauthenticated');
        err.status = 401;
        err.code = 'UNAUTHENTICATED';
        throw err;
      },
    });

    assert.equal(attempts, 1);
    assert.equal(result.attempts, 1);
    assert.equal(result.status, 'paused');
    assert.equal(result.reason, 'UNAUTHENTICATED');
  });

  it('stops immediately (1 attempt) on 409 KEY_REUSED', async () => {
    const adapter = createFixtureAdapter({
      batchPath: fixtureBatchPath,
      companyCode: 'VYAPAAR-01',
    });

    let attempts = 0;
    const result = await runSyncCycle({
      adapter,
      maxRetries: 3,
      delayFn: async () => {
        throw new Error('should not sleep on permanent error');
      },
      uploadBatch: async () => {
        attempts += 1;
        const err = new Error('key reused');
        err.status = 409;
        err.code = 'KEY_REUSED';
        throw err;
      },
    });

    assert.equal(attempts, 1);
    assert.equal(result.attempts, 1);
    assert.equal(result.status, 'paused');
    assert.equal(result.reason, 'KEY_REUSED');
  });

  it('pauses without publishing when control totals drift during extraction', async () => {
    const base = createFixtureAdapter({
      batchPath: fixtureBatchPath,
      companyCode: 'VYAPAAR-01',
    });
    let controlCalls = 0;
    const driftingAdapter = {
      ...base,
      async readControls(period) {
        controlCalls += 1;
        const controls = await base.readControls(period);
        if (controlCalls === 2) {
          return {
            ...controls,
            totals: { ...controls.totals, billsOpen: '120001.00' },
          };
        }
        return controls;
      },
    };

    let uploaded = false;
    const result = await runSyncCycle({
      adapter: driftingAdapter,
      uploadBatch: async () => {
        uploaded = true;
      },
    });

    assert.equal(uploaded, false);
    assert.equal(result.status, 'paused');
    assert.equal(result.reason, 'CONTROL_TOTAL_DRIFT');
  });
});
