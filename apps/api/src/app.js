import express from 'express';
import { requestIdMiddleware } from './middleware/requestId.js';
import { redactForLog } from './middleware/logRedactor.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { AppError, errorHandler } from './middleware/errorHandler.js';
import { createHealthRouter } from './routes/health.js';
import { createPilotRouter } from './routes/pilot.js';
import { createOpsRouter } from './routes/ops.js';
import { createFinanceRouter } from './routes/finance.js';
import { createDealerRouter } from './routes/dealer.js';
import { createMembershipsRouter } from './routes/memberships.js';
import { createPilotService } from './services/pilotService.js';
import { createInventoryService } from './services/inventoryService.js';
import { createOrdersService } from './services/ordersService.js';
import { createDispatchService } from './services/dispatchService.js';
import { createAccountingService } from './services/accountingService.js';

export function createApp({
  config,
  identityRepo,
  pilotRepo,
  opsRepo,
  financeRepo,
  dealerStore,
  membershipRepo,
  postingWriter = null,
  checkReady = async () => false,
  tokenVerifier,
  clock = () => new Date()
}) {
  const app = express();

  app.use(express.json({ limit: '1mb' }));
  app.use(requestIdMiddleware);

  // Structured access log passed through redactForLog (no credentials, XML, addresses, or payloads).
  if (config.appEnv !== 'test') {
    app.use((req, res, next) => {
      const startMs = Date.now();
      res.on('finish', () => {
        const entry = redactForLog({
          requestId: req.requestId,
          method: req.method,
          route: req.route?.path ?? req.path,
          statusCode: res.statusCode,
          durationMs: Date.now() - startMs
        });
        console.log(JSON.stringify(entry));
      });
      next();
    });
  }

  const devOriginRe = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
  const allowedOriginSet = new Set(config.allowedOrigins ?? []);
  const isDevOrTest = config.appEnv === 'development' || config.appEnv === 'test';
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    const allowed = typeof origin === 'string' && (
      (isDevOrTest && devOriginRe.test(origin)) || allowedOriginSet.has(origin)
    );
    if (allowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Request-Id, Idempotency-Key');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  app.use('/health', createHealthRouter({ checkReady }));

  const pilotService = createPilotService({
    pilotRepo,
    staleAfterSeconds: config.staleAfterSeconds,
    clock
  });

  const authMiddleware = createAuthMiddleware({
    authMode: config.authMode,
    identityRepo,
    tokenVerifier
  });

  app.use('/v1', authMiddleware, createPilotRouter({ config, identityRepo, pilotService }));

  if (opsRepo) {
    const inventoryService = createInventoryService({ opsRepo, clock });
    const ordersService = createOrdersService({ opsRepo, clock });
    app.use('/v1', authMiddleware, createOpsRouter({ identityRepo, inventoryService, ordersService }));
  }

  if (financeRepo && opsRepo) {
    const dispatchService = createDispatchService({ financeRepo, opsRepo, clock });
    const accountingService = createAccountingService({
      financeRepo,
      postingEnabled: config.postingEnabled,
      postingWriter,
      clock
    });
    app.use('/v1', authMiddleware, createFinanceRouter({ identityRepo, dispatchService, accountingService }));
  }

  if (dealerStore && opsRepo) {
    app.use('/v1/dealer', authMiddleware, createDealerRouter({ identityRepo, opsRepo, dealerStore, clock }));
  }

  if (membershipRepo) {
    app.use('/v1', authMiddleware, createMembershipsRouter({ identityRepo, membershipRepo }));
  }

  app.use((_req, _res, next) => {
    next(new AppError(404, 'NOT_FOUND', 'Route not found.'));
  });

  app.use(errorHandler);

  return app;
}
