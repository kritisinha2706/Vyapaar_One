import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeBatchDigest } from '../packages/domain/src/index.js';
import { createApp } from '../apps/api/src/app.js';
import { createMemoryIdentityRepo } from '../apps/api/src/repositories/identityRepo.js';
import { createMemoryPilotRepo } from '../apps/api/src/repositories/pilotRepo.js';
import { createMemoryOpsRepo } from '../apps/api/src/repositories/opsRepo.js';
import { createMemoryFinanceRepo } from '../apps/api/src/repositories/financeRepo.js';
import { createDealerAccessStore } from '../apps/api/src/routes/dealer.js';

if (process.env.APP_ENV === 'production') {
  console.error('Refusing to start dev-server.js when APP_ENV=production.');
  process.exit(1);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const batchPath = path.resolve(__dirname, '../fixtures/batch.json');

const SS_DEMO_COMPANY_ID = '00000000-0000-4000-8000-000000000001';
const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';

async function seedDemoData({ pilotRepo, opsRepo }) {
  const raw = await fs.readFile(batchPath, 'utf8');
  const batch = JSON.parse(raw);
  const digest = computeBatchDigest(batch);

  await pilotRepo.publishBatch({
    companyId: SS_DEMO_COMPANY_ID,
    batchKey: batch.batch,
    digest,
    cutoff: batch.cutoff,
    businessDate: batch.date,
    sales: batch.sales,
    purchases: batch.purchases,
    stock: batch.stock,
    bills: batch.bills,
    actorRef: 'dev-server-seed',
    requestId: 'seed-001',
  });

  const now = new Date().toISOString();

  // Opening balances in yard A matching fixtures/batch.json
  const openings = [
    { godown: 'A', sku: 'T12', sellable: '1000' },
    { godown: 'A', sku: 'C50', sellable: '495' },
  ];
  for (const item of openings) {
    opsRepo.setBalance({
      companyId: SS_DEMO_COMPANY_ID,
      godown: item.godown,
      sku: item.sku,
      sellable: item.sellable,
      reserved: '0',
      damaged: '0',
      inTransit: '0',
      poPending: '0',
    });
    opsRepo.appendMovement({
      companyId: SS_DEMO_COMPANY_ID,
      godown: item.godown,
      sku: item.sku,
      eventKey: opsRepo.nextId('opening'),
      legNumber: 1,
      kind: 'OPENING',
      actorRef: 'dev-server-seed',
      occurredAt: now,
      sellableDelta: item.sellable,
      reservedDelta: '0',
      damagedDelta: '0',
      inTransitDelta: '0',
      poPendingDelta: '0',
      note: 'DEMO-001 seed',
    });
  }

  // Current prices for SS-DEMO variants (v1)
  opsRepo.setPrice({
    companyId: SS_DEMO_COMPANY_ID,
    sku: 'T12',
    rate: '62.00',
    unit: 'kg',
    version: 1,
    updatedBy: 'dev-server-seed',
    updatedAt: now,
  });
  opsRepo.setPrice({
    companyId: SS_DEMO_COMPANY_ID,
    sku: 'C50',
    rate: '380.00',
    unit: 'bag',
    version: 1,
    updatedBy: 'dev-server-seed',
    updatedAt: now,
  });

  // Dealer credit terms for D01
  opsRepo.setDealerTerms({
    companyId: SS_DEMO_COMPANY_ID,
    partyCode: 'D01',
    creditLimit: '500000.00',
    updatedBy: 'dev-server-seed',
    updatedAt: now,
  });
}

async function main() {
  const identityRepo = createMemoryIdentityRepo();
  const pilotRepo = createMemoryPilotRepo();
  const opsRepo = createMemoryOpsRepo();
  const financeRepo = createMemoryFinanceRepo();
  const dealerStore = createDealerAccessStore();

  await seedDemoData({ pilotRepo, opsRepo });

  const config = {
    appEnv: 'development',
    authMode: 'fixture',
    importMode: 'fixture',
    postingEnabled: false,
    staleAfterSeconds: 900,
    allowedOrigins: [],
  };

  const app = createApp({
    config,
    identityRepo,
    pilotRepo,
    opsRepo,
    financeRepo,
    dealerStore,
    checkReady: async () => true,
  });

  const server = app.listen(PORT, HOST, () => {
    console.log(
      JSON.stringify({
        event: 'dev_demo_server_started',
        host: HOST,
        port: PORT,
        company: 'SS-DEMO',
        authMode: config.authMode,
        importMode: config.importMode,
        postingEnabled: config.postingEnabled,
      })
    );
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start dev-demo server:', err instanceof Error ? err.message : err);
  process.exit(1);
});
