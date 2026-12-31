import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createAuthMiddleware } from '../src/middleware/auth.js';
import { AppError, errorHandler } from '../src/middleware/errorHandler.js';
import { redactForLog } from '../src/middleware/logRedactor.js';

function makeReq(authHeader, requestId = 'req-test-1') {
  return {
    requestId,
    header(name) {
      return name.toLowerCase() === 'authorization' ? authHeader : undefined;
    },
  };
}

function makeRes() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function runAuth(middleware, req) {
  return new Promise((resolve) => {
    middleware(req, makeRes(), (err) => resolve(err ?? null));
  });
}

describe('auth middleware (verified mode)', () => {
  it('accepts a valid verified token and populates req.auth', async () => {
    const auth = createAuthMiddleware({
      authMode: 'verified',
      tokenVerifier: async (token) =>
        token === 'good-jwt' ? { subject: 'usr-42', isImporter: false } : null,
    });
    const req = makeReq('Bearer good-jwt');
    const err = await runAuth(auth, req);
    assert.equal(err, null);
    assert.deepEqual(req.auth, { subject: 'usr-42', isImporter: false });
  });

  it('rejects an invalid token (null or thrown error) with 401', async () => {
    const authNull = createAuthMiddleware({
      authMode: 'verified',
      tokenVerifier: async () => null,
    });
    const errNull = await runAuth(authNull, makeReq('Bearer bad-jwt'));
    assert.ok(errNull instanceof AppError);
    assert.equal(errNull.status, 401);
    assert.equal(errNull.code, 'UNAUTHENTICATED');

    const authThrow = createAuthMiddleware({
      authMode: 'verified',
      tokenVerifier: async () => {
        throw new Error('signature invalid');
      },
    });
    const errThrow = await runAuth(authThrow, makeReq('Bearer tampered'));
    assert.ok(errThrow instanceof AppError);
    assert.equal(errThrow.status, 401);
    assert.equal(errThrow.code, 'UNAUTHENTICATED');
  });

  it('rejects a missing Authorization header with 401', async () => {
    const auth = createAuthMiddleware({
      authMode: 'verified',
      tokenVerifier: async () => ({ subject: 'usr-42' }),
    });
    const err = await runAuth(auth, makeReq(undefined));
    assert.ok(err instanceof AppError);
    assert.equal(err.status, 401);
    assert.equal(err.code, 'UNAUTHENTICATED');
  });

  it('rejects when tokenVerifier is unconfigured with 401', async () => {
    const auth = createAuthMiddleware({ authMode: 'verified' });
    const err = await runAuth(auth, makeReq('Bearer some-jwt'));
    assert.ok(err instanceof AppError);
    assert.equal(err.status, 401);
    assert.equal(err.code, 'UNAUTHENTICATED');
  });
});

describe('auth middleware (fixture mode)', () => {
  it('sets isImporter=true for fixture-importer', async () => {
    const auth = createAuthMiddleware({ authMode: 'fixture' });
    const req = makeReq('Bearer fixture-importer');
    const err = await runAuth(auth, req);
    assert.equal(err, null);
    assert.deepEqual(req.auth, { subject: 'fixture-importer', isImporter: true });
  });

  it('rejects an invalid fixture token with 401', async () => {
    const auth = createAuthMiddleware({ authMode: 'fixture' });
    const err = await runAuth(auth, makeReq('Bearer not-a-fixture'));
    assert.ok(err instanceof AppError);
    assert.equal(err.status, 401);
    assert.equal(err.code, 'UNAUTHENTICATED');
  });
});

describe('errorHandler middleware', () => {
  it('returns structured JSON with requestId for AppError', () => {
    const req = makeReq(undefined, 'req-app-1');
    const res = makeRes();
    errorHandler(new AppError(409, 'KEY_REUSED', 'Key already used.'), req, res, () => {});
    assert.equal(res.statusCode, 409);
    assert.deepEqual(res.body, {
      code: 'KEY_REUSED',
      message: 'Key already used.',
      requestId: 'req-app-1',
    });
  });

  it('returns generic 500 JSON and logs redacted safe fields for unexpected errors', () => {
    const req = makeReq(undefined, 'req-500-1');
    const res = makeRes();
    const captured = [];
    const originalConsoleError = console.error;
    console.error = (...args) => captured.push(args.join(' '));

    try {
      const secretErr = new Error(
        'DB fail postgres://admin:s3cr3t@localhost/db with Bearer topsecret.token'
      );
      secretErr.code = 'ECONNRESET';
      errorHandler(secretErr, req, res, () => {});
    } finally {
      console.error = originalConsoleError;
    }

    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred.',
      requestId: 'req-500-1',
    });

    assert.equal(captured.length, 1);
    const logged = JSON.parse(captured[0]);
    assert.equal(logged.requestId, 'req-500-1');
    assert.equal(logged.code, 'ECONNRESET');
    assert.equal(logged.stack, undefined);
    assert.ok(!logged.message.includes('s3cr3t'));
    assert.ok(!logged.message.includes('topsecret.token'));
    assert.ok(logged.message.includes('[REDACTED]'));
  });

  it('maps Prisma P2002/P2023/P2003 codes to 409/400/400', () => {
    const cases = [
      ['P2002', 409, 'CONFLICT'],
      ['P2023', 400, 'INVALID_INPUT'],
      ['P2003', 400, 'INVALID_INPUT'],
    ];
    for (const [code, status, errCode] of cases) {
      const req = makeReq(undefined, `req-${code}`);
      const res = makeRes();
      errorHandler(Object.assign(new Error('db'), { code }), req, res, () => {});
      assert.equal(res.statusCode, status);
      assert.equal(res.body.code, errCode);
    }
  });

  it('redacts token and api key fields in logRedactor', () => {
    const out = redactForLog({
      apikey: 'k1',
      api_key: 'k2',
      access_token: 't1',
      refresh_token: 't2',
      id_token: 't3',
      ok: 'keep',
    });
    assert.equal(out.apikey, '[REDACTED]');
    assert.equal(out.api_key, '[REDACTED]');
    assert.equal(out.access_token, '[REDACTED]');
    assert.equal(out.refresh_token, '[REDACTED]');
    assert.equal(out.id_token, '[REDACTED]');
    assert.equal(out.ok, 'keep');
  });
});
