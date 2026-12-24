import { createRemoteJWKSet, jwtVerify } from 'jose';

/**
 * Verifies Neon Managed Better Auth EdDSA JWTs against the branch JWKS endpoint.
 */
export function createNeonTokenVerifier({ jwksUrl, issuer }) {
  if (!jwksUrl) {
    throw new Error('NEON_AUTH_JWKS_URL is required to create Neon token verifier.');
  }

  const jwks = createRemoteJWKSet(new URL(jwksUrl));
  const verifyOptions = issuer ? { issuer } : {};

  return async function verifyNeonToken(token) {
    const { payload } = await jwtVerify(token, jwks, verifyOptions);
    if (!payload || typeof payload.sub !== 'string' || payload.sub.length === 0) {
      return null;
    }
    return {
      subject: payload.sub,
      isImporter: false
    };
  };
}
