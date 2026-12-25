import { createRemoteJWKSet, jwtVerify } from 'jose';

/**
 * Verifies Neon Managed Better Auth EdDSA JWTs against the branch JWKS endpoint.
 */
export function createNeonTokenVerifier({ jwksUrl, issuer }) {
  if (!jwksUrl) {
    throw new Error('NEON_AUTH_JWKS_URL is required to create Neon token verifier.');
  }

  const jwks = createRemoteJWKSet(new URL(jwksUrl));
  const issuers = issuer ? [...new Set([issuer, new URL(issuer).origin])] : undefined;
  const verifyOptions = {
    algorithms: ['EdDSA'],
    ...(issuers ? { issuer: issuers, audience: new URL(issuer).origin } : {}),
  };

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
