import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createApp } from '../apps/api/src/app.js';
import { createMemoryIdentityRepo } from '../apps/api/src/repositories/identityRepo.js';
import { createMemoryPilotRepo } from '../apps/api/src/repositories/pilotRepo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixturePath = path.resolve(__dirname, '../fixtures/batch.json');

async function main() {
  const batch = JSON.parse(await readFile(fixturePath, 'utf8'));
  const identityRepo = createMemoryIdentityRepo();
  const pilotRepo = createMemoryPilotRepo();

  const app = createApp({
    config: Object.freeze({
      appEnv: 'development',
      port: 0,
      databaseUrl: '',
      authMode: 'fixture',
      importMode: 'fixture',
      postingEnabled: false,
      staleAfterSeconds: 900
    }),
    identityRepo,
    pilotRepo,
    checkReady: async () => true,
    clock: () => new Date('2026-12-23T05:05:00Z')
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // 1. Publish INPROD-001
    const pubRes = await fetch(`${baseUrl}/v1/fixture/batches?company=VYAPAAR-01`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer fixture-importer',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(batch)
    });
    console.log('1. Publish INPROD-001:', pubRes.status, await pubRes.json());

    // 2. Read stock positions
    const stockRes = await fetch(`${baseUrl}/v1/stock?company=VYAPAAR-01`, {
      headers: { Authorization: 'Bearer fixture-owner' }
    });
    const stock = await stockRes.json();
    console.log('2. Stock positions:', stock.items);

    // 3. Read dashboard summary
    const dashRes = await fetch(`${baseUrl}/v1/dashboard?company=VYAPAAR-01`, {
      headers: { Authorization: 'Bearer fixture-owner' }
    });
    console.log('3. Dashboard summary:', await dashRes.json());

    // 4. Attempt corrupted second batch (unknown SKU)
    const badBatch = structuredClone(batch);
    badBatch.batch = 'INPROD-002';
    badBatch.cutoff = '2026-12-23T05:02:00Z';
    badBatch.stock[0].sku = 'UNKNOWN-99';

    const badRes = await fetch(`${baseUrl}/v1/fixture/batches?company=VYAPAAR-01`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer fixture-importer',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(badBatch)
    });
    console.log('4. Corrupted INPROD-002 rejected:', badRes.status, await badRes.json());

    // 5. Confirm INPROD-001 is still served cleanly
    const verifyRes = await fetch(`${baseUrl}/v1/sync/status?company=VYAPAAR-01`, {
      headers: { Authorization: 'Bearer fixture-owner' }
    });
    console.log('5. Status after failure:', verifyRes.status, await verifyRes.json());
  } finally {
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
