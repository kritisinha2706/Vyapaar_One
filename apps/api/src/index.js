import { loadConfig } from './config/env.js';
import { createPool, checkDatabaseReady } from './db/client.js';
import { createPrismaClient } from './db/prisma.js';
import { createPgIdentityRepo } from './repositories/identityRepo.js';
import { createPgPilotRepo } from './repositories/pilotRepo.js';
import { createPgOpsRepo } from './repositories/opsRepo.js';
import { createPgFinanceRepo } from './repositories/financeRepo.js';
import { createPgDealerStore } from './repositories/pgDealerStore.js';
import { createPgMembershipRepo } from './repositories/membershipRepo.js';
import { createApp } from './app.js';
import { createNeonTokenVerifier } from './middleware/neonTokenVerifier.js';

const config = loadConfig(process.env);
if (config.authMode === 'verified' && !config.neonAuthJwksUrl) {
  throw new Error('NEON_AUTH_JWKS_URL is required when AUTH_MODE=verified.');
}
if (config.authMode === 'verified' && !config.neonAuthBaseUrl) {
  throw new Error('NEON_AUTH_BASE_URL is required when AUTH_MODE=verified.');
}
const pool = createPool(config.databaseUrl);
const prisma = createPrismaClient(config.databaseUrl);
const identityRepo = createPgIdentityRepo(pool);
const pilotRepo = createPgPilotRepo(pool);
const opsRepo = createPgOpsRepo(prisma);
const financeRepo = createPgFinanceRepo(prisma);
const dealerStore = createPgDealerStore(prisma);
const membershipRepo = createPgMembershipRepo(prisma);

const tokenVerifier =
  config.authMode === 'verified' && config.neonAuthJwksUrl
    ? createNeonTokenVerifier({
        jwksUrl: config.neonAuthJwksUrl,
        issuer: config.neonAuthBaseUrl || undefined
      })
    : undefined;

const app = createApp({
  config,
  identityRepo,
  pilotRepo,
  opsRepo,
  financeRepo,
  dealerStore,
  membershipRepo,
  checkReady: () => checkDatabaseReady(pool),
  tokenVerifier
});

const server = app.listen(config.port, () => {
  console.log(
    `vyapaar-api listening on port ${config.port} (env=${config.appEnv}, auth=${config.authMode}, import=${config.importMode}, posting=${config.postingEnabled})`
  );
});

server.on('error', (err) => {
  console.error(JSON.stringify({ code: err?.code || 'SERVER_ERROR', message: err?.message || 'HTTP server error' }));
  process.exit(1);
});

function shutdown() {
  const timer = setTimeout(() => process.exit(1), 10_000);
  timer.unref();
  server.close(async () => {
    try {
      await prisma.$disconnect();
      await pool.end();
    } finally {
      clearTimeout(timer);
      process.exit(0);
    }
  });
}

process.on('unhandledRejection', (reason) => {
  console.error(JSON.stringify({ code: 'UNHANDLED_REJECTION', message: reason instanceof Error ? reason.message : String(reason) }));
  shutdown();
});
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
