import { Router } from 'express';
import { AppError } from '../middleware/errorHandler.js';

const ALLOWED_POST_PATHS = new Set(['/sign-in/email', '/sign-up/email', '/sign-out']);
const ALLOWED_GET_PATHS = new Set(['/token']);

function normalizeBaseUrl(raw) {
  return String(raw ?? '').trim().replace(/\/+$/, '');
}

export function createAuthProxyRouter({
  config,
  fetchImpl = globalThis.fetch,
  timeoutMs = 15_000,
}) {
  const router = Router();
  const baseUrl = normalizeBaseUrl(config?.neonAuthBaseUrl);
  const trustedOrigin = config?.allowedOrigins?.[0] || 'https://vyapaar-one.vercel.app';

  async function forward(req, res, next, { method, subpath }) {
    if (!baseUrl) {
      next(new AppError(503, 'AUTH_PROXY_UNAVAILABLE', 'Authentication proxy is not configured.'));
      return;
    }

    const headers = {
      Origin: trustedOrigin,
      Accept: 'application/json',
    };
    if (method !== 'GET') {
      headers['Content-Type'] = 'application/json';
    }
    const cookie = req.headers.cookie;
    if (typeof cookie === 'string' && cookie.length > 0) {
      headers.Cookie = cookie;
    }

    let upstream;
    try {
      upstream = await fetchImpl(`${baseUrl}${subpath}`, {
        method,
        headers,
        body: method !== 'GET' ? JSON.stringify(req.body ?? {}) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      next(new AppError(502, 'AUTH_UPSTREAM_UNAVAILABLE', 'Could not reach the authentication service.'));
      return;
    }

    const setCookies = typeof upstream.headers?.getSetCookie === 'function'
      ? upstream.headers.getSetCookie()
      : [];
    if (setCookies.length > 0) {
      res.setHeader('Set-Cookie', setCookies);
    }

    res.setHeader('Cache-Control', 'no-store');
    const contentType = upstream.headers?.get('content-type') || 'application/json; charset=utf-8';
    res.setHeader('Content-Type', contentType);
    const bodyText = await upstream.text();
    res.status(upstream.status).send(bodyText);
  }

  router.post(['/sign-in/email', '/sign-up/email', '/sign-out'], (req, res, next) => {
    if (!ALLOWED_POST_PATHS.has(req.path)) {
      next(new AppError(404, 'NOT_FOUND', 'Route not found.'));
      return;
    }
    forward(req, res, next, { method: 'POST', subpath: req.path });
  });

  router.get('/token', (req, res, next) => {
    if (!ALLOWED_GET_PATHS.has(req.path)) {
      next(new AppError(404, 'NOT_FOUND', 'Route not found.'));
      return;
    }
    forward(req, res, next, { method: 'GET', subpath: req.path });
  });

  return router;
}
