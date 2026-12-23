import { AppError } from './errorHandler.js';

const FIXTURE_TOKENS = new Set([
  'fixture-owner',
  'fixture-accountant',
  'fixture-other-owner',
  'fixture-disabled',
  'fixture-unauth',
  'fixture-importer'
]);

function extractBearerToken(headerValue) {
  if (typeof headerValue !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  if (!match) return null;
  const token = match[1].trim();
  return token.length > 0 ? token : null;
}

export function createAuthMiddleware({ authMode, identityRepo, tokenVerifier }) {
  if (authMode !== 'fixture' && authMode !== 'verified') {
    throw new Error('Invalid authMode passed to createAuthMiddleware.');
  }

  return async function authMiddleware(req, _res, next) {
    const token = extractBearerToken(req.header('authorization'));
    if (!token) {
      next(new AppError(401, 'UNAUTHENTICATED', 'Valid bearer token is required.'));
      return;
    }

    if (authMode === 'fixture') {
      if (!FIXTURE_TOKENS.has(token)) {
        next(new AppError(401, 'UNAUTHENTICATED', 'Invalid fixture token.'));
        return;
      }

      const isImporter = token === 'fixture-importer';
      let user = null;
      if (typeof identityRepo?.resolveSubject === 'function') {
        user = await identityRepo.resolveSubject(token);
      }

      req.auth = {
        subject: token,
        isImporter: Boolean(user?.isImporter ?? isImporter)
      };
      next();
      return;
    }

    if (typeof tokenVerifier !== 'function') {
      next(new AppError(401, 'UNAUTHENTICATED', 'Token verification is not configured.'));
      return;
    }

    try {
      const verified = await tokenVerifier(token);
      if (!verified || typeof verified.subject !== 'string' || verified.subject.length === 0) {
        next(new AppError(401, 'UNAUTHENTICATED', 'Invalid bearer token.'));
        return;
      }
      req.auth = {
        subject: verified.subject,
        isImporter: Boolean(verified.isImporter)
      };
      next();
    } catch {
      next(new AppError(401, 'UNAUTHENTICATED', 'Invalid bearer token.'));
    }
  };
}
