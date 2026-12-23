import { randomUUID } from 'node:crypto';

export function requestIdMiddleware(req, res, next) {
  const incoming = req.header('x-request-id');
  const id = typeof incoming === 'string' && incoming.trim().length > 0 && incoming.trim().length <= 128
    ? incoming.trim()
    : randomUUID();
  req.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
}
