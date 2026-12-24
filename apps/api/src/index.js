import { loadConfig } from './config/env.js';
import { createPool, checkDatabaseReady } from './db/client.js';
import { createPgIdentityRepo } from './repositories/identityRepo.js';
import { createPgPilotRepo } from './repositories/pilotRepo.js';
import { createApp } from './app.js';
import { createNeonTokenVerifier } from './middleware/neonTokenVerifier.js';

const config = loadConfig(process.env);
const pool = createPool(config.databaseUrl);
const identityRepo = createPgIdentityRepo(pool);
const pilotRepo = createPgPilotRepo(pool);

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
  checkReady: () => checkDatabaseReady(pool),
  tokenVerifier
});

const server = app.listen(config.port, () => {
  console.log(
    `vyapaar-api listening on port ${config.port} (env=${config.appEnv}, auth=${config.authMode}, import=${config.importMode}, posting=${config.postingEnabled})`
  );
});

function shutdown() {
  const timer = setTimeout(() => process.exit(1), 10_000);
  timer.unref();
  server.close(async () => {
    try {
      await pool.end();
    } finally {
      clearTimeout(timer);
      process.exit(0);
    }
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
