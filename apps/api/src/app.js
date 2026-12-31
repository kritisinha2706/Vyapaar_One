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
import { createAuthProxyRouter } from './routes/authProxy.js';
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
  rateLimitMax,
  clock = () => new Date()
}) {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (config.appEnv === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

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

  if (!(config.appEnv === 'test' && rateLimitMax === undefined)) {
    const windowMs = 60_000;
    const maxRequests = rateLimitMax ?? 120;
    const maxEntries = 5_000;
    const hits = new Map();
    app.use('/v1', (req, _res, next) => {
      const now = clock().getTime();
      if (hits.size > 1000) {
        for (const [k, entry] of hits) {
          if (now >= entry.resetAt) hits.delete(k);
        }
      }
      const key = req.ip || 'unknown';
      const entry = hits.get(key);
      if (!entry || now >= entry.resetAt) {
        if (!entry) {
          while (hits.size >= maxEntries) {
            hits.delete(hits.keys().next().value);
          }
        }
        hits.set(key, { count: 1, resetAt: now + windowMs });
        next();
        return;
      }
      entry.count += 1;
      if (entry.count > maxRequests) {
        next(new AppError(429, 'RATE_LIMITED', 'Too many requests. Please try again shortly.'));
        return;
      }
      next();
    });
  }

  const pilotService = createPilotService({
    pilotRepo,
    staleAfterSeconds: config.staleAfterSeconds,
    clock
  });

  // Unauthenticated proxy for allowlisted Neon Auth endpoints (still covered by /v1 rate limit).
  if (config.neonAuthBaseUrl || config.authMode === 'verified') {
    app.use('/v1/auth', createAuthProxyRouter({ config }));
  }

  const authMiddleware = createAuthMiddleware({
    authMode: config.authMode,
    identityRepo,
    tokenVerifier
  });

  app.use('/v1', authMiddleware, createPilotRouter({ config, identityRepo, pilotService }));

  let ordersService = null;
  if (opsRepo) {
    const inventoryService = createInventoryService({ opsRepo, clock });
    ordersService = createOrdersService({ opsRepo, clock });
    app.use('/v1', authMiddleware, createOpsRouter({ identityRepo, inventoryService, ordersService, opsRepo }));
  }

  if (financeRepo && opsRepo) {
    const dispatchService = createDispatchService({ financeRepo, opsRepo, clock });
    const accountingService = createAccountingService({
      financeRepo,
      postingEnabled: config.postingEnabled,
      postingWriter,
      clock
    });
    app.use('/v1', authMiddleware, createFinanceRouter({ identityRepo, dispatchService, accountingService, opsRepo }));
  }

  if (dealerStore && opsRepo) {
    app.use('/v1/dealer', authMiddleware, createDealerRouter({ identityRepo, opsRepo, dealerStore, ordersService, clock }));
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
