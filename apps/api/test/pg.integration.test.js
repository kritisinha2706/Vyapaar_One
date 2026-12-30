import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createPool, checkDatabaseReady } from '../src/db/client.js';
import { createPgIdentityRepo } from '../src/repositories/identityRepo.js';
import { createPgPilotRepo } from '../src/repositories/pilotRepo.js';
import { createApp } from '../src/app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixturePath = path.resolve(__dirname, '../../../fixtures/batch.json');

describe('PostgreSQL pilot integration', () => {
  it('publishes and reads snapshot against a real PostgreSQL instance', async (t) => {
    const connectionString = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || '';
    if (!connectionString) {
      t.skip('PostgreSQL credentials not configured in TEST_DATABASE_URL');
      return;
    }

    const pool = createPool(connectionString);
    try {
      const ready = await checkDatabaseReady(pool);
      if (!ready) {
        t.skip('PostgreSQL instance unreachable at TEST_DATABASE_URL');
        return;
      }

      const identityRepo = createPgIdentityRepo(pool);
      const pilotRepo = createPgPilotRepo(pool);
      const config = Object.freeze({
        appEnv: 'test',
        port: 0,
        databaseUrl: connectionString,
        authMode: 'fixture',
        importMode: 'fixture',
        postingEnabled: false,
        staleAfterSeconds: 900
      });
      const app = createApp({
        config,
        identityRepo,
        pilotRepo,
        checkReady: () => checkDatabaseReady(pool),
        clock: () => new Date('2026-12-23T05:05:00Z')
      });

      const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
      });
      try {
        const baseUrl = `http://127.0.0.1:${server.address().port}`;
        const batch = JSON.parse(await readFile(fixturePath, 'utf8'));

        const pubRes = await fetch(`${baseUrl}/v1/fixture/batches?company=VYAPAAR-01`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer fixture-importer',
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(batch)
        });
        assert.equal(pubRes.status, 200);

        const dashRes = await fetch(`${baseUrl}/v1/dashboard?company=VYAPAAR-01`, {
          headers: { Authorization: 'Bearer fixture-owner' }
        });
        assert.equal(dashRes.status, 200);
        const body = await dashRes.json();
        assert.equal(body.sales, '180000.00');
        assert.equal(body.outstanding, '120000.00');
      } finally {
        await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
      }
    } finally {
      await pool.end();
    }
  });
});
