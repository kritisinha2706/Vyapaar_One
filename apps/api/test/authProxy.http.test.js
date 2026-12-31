import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createAuthProxyRouter } from '../src/routes/authProxy.js';

async function withServer(router, fn) {
  const app = express();
  app.use(express.json());
  app.use('/v1/auth', router);
  app.use(errorHandler);
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('auth proxy forwards allowlisted sign-up and Set-Cookie headers', async () => {
  let captured = null;
  const fakeFetch = async (url, init) => {
    captured = { url, init };
    const headers = new Headers({ 'content-type': 'application/json' });
    headers.append('set-cookie', 'session=abc; Path=/; HttpOnly');
    headers.append('set-cookie', 'csrf=xyz; Path=/');
    return new Response(JSON.stringify({ user: { id: 'u1', email: 'a@b.com', name: 'Test' } }), {
      status: 200,
      headers,
    });
  };

  const router = createAuthProxyRouter({
    config: {
      neonAuthBaseUrl: 'https://auth.example.test/neondb/auth/',
      allowedOrigins: ['https://vyapaar-one.vercel.app'],
    },
    fetchImpl: fakeFetch,
  });

  await withServer(router, async (base) => {
    const res = await fetch(`${base}/v1/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Test', email: 'a@b.com', password: 'password123' }),
    });
    assert.equal(res.status, 200);
    assert.equal(captured.url, 'https://auth.example.test/neondb/auth/sign-up/email');
    assert.equal(captured.init.headers.Origin, 'https://vyapaar-one.vercel.app');
    assert.deepEqual(res.headers.getSetCookie(), [
      'session=abc; Path=/; HttpOnly',
      'csrf=xyz; Path=/',
    ]);
    const body = await res.json();
    assert.equal(body.user.id, 'u1');
  });
});

test('auth proxy forwards Cookie on GET /token and blocks non-allowlisted paths', async () => {
  let capturedCookie = null;
  const fakeFetch = async (_url, init) => {
    capturedCookie = init.headers.Cookie;
    return new Response(JSON.stringify({ token: 'jwt-123' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  const router = createAuthProxyRouter({
    config: {
      neonAuthBaseUrl: 'https://auth.example.test/neondb/auth',
      allowedOrigins: ['https://vyapaar-one.vercel.app'],
    },
    fetchImpl: fakeFetch,
  });

  await withServer(router, async (base) => {
    const okRes = await fetch(`${base}/v1/auth/token`, {
      headers: { Cookie: 'session=abc' },
    });
    assert.equal(okRes.status, 200);
    assert.equal(capturedCookie, 'session=abc');
    const body = await okRes.json();
    assert.equal(body.token, 'jwt-123');

    const badRes = await fetch(`${base}/v1/auth/list-users`);
    assert.equal(badRes.status, 404);
  });
});

test('auth proxy returns 503 when unconfigured and 502 on upstream failure', async () => {
  const unconfigured = createAuthProxyRouter({
    config: { neonAuthBaseUrl: '', allowedOrigins: [] },
  });
  await withServer(unconfigured, async (base) => {
    const res = await fetch(`${base}/v1/auth/token`);
    assert.equal(res.status, 503);
  });

  const failing = createAuthProxyRouter({
    config: {
      neonAuthBaseUrl: 'https://auth.example.test/neondb/auth',
      allowedOrigins: ['https://vyapaar-one.vercel.app'],
    },
    fetchImpl: async () => {
      throw new Error('DNS failed');
    },
  });
  await withServer(failing, async (base) => {
    const res = await fetch(`${base}/v1/auth/token`);
    assert.equal(res.status, 502);
  });
});
