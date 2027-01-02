import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config/env.js';

describe('loadConfig', () => {
  it('loads valid development fixture config', () => {
    const cfg = loadConfig({
      APP_ENV: 'development',
      PORT: '4000',
      DATABASE_URL: 'postgresql://user:secret@localhost:5432/vyapaar',
      AUTH_MODE: 'fixture',
      IMPORT_MODE: 'fixture',
      POSTING_ENABLED: 'false',
      STALE_AFTER_SECONDS: '900'
    });
    assert.equal(cfg.appEnv, 'development');
    assert.equal(cfg.port, 4000);
    assert.equal(cfg.authMode, 'fixture');
    assert.equal(cfg.importMode, 'fixture');
    assert.equal(cfg.postingEnabled, false);
    assert.equal(cfg.staleAfterSeconds, 900);
    assert.equal(Object.isFrozen(cfg), true);
  });

  it('rejects fixture AUTH_MODE in production', () => {
    assert.throws(
      () =>
        loadConfig({
          APP_ENV: 'production',
          DATABASE_URL: 'postgresql://user:supersecret@db/prod',
          AUTH_MODE: 'fixture',
          IMPORT_MODE: 'disabled',
          STALE_AFTER_SECONDS: '900'
        }),
      /fixture mode is only allowed/
    );
  });

  it('rejects fixture IMPORT_MODE in production', () => {
    assert.throws(
      () =>
        loadConfig({
          APP_ENV: 'production',
          DATABASE_URL: 'postgresql://user:supersecret@db/prod',
          AUTH_MODE: 'verified',
          IMPORT_MODE: 'fixture',
          STALE_AFTER_SECONDS: '900'
        }),
      /fixture mode is only allowed/
    );
  });

  it('rejects unknown AUTH_MODE and IMPORT_MODE', () => {
    assert.throws(
      () =>
        loadConfig({
          APP_ENV: 'test',
          AUTH_MODE: 'magic',
          STALE_AFTER_SECONDS: '900'
        }),
      /Invalid AUTH_MODE/
    );
    assert.throws(
      () =>
        loadConfig({
          APP_ENV: 'test',
          AUTH_MODE: 'verified',
          IMPORT_MODE: 'tally_live',
          STALE_AFTER_SECONDS: '900'
        }),
      /Invalid IMPORT_MODE/
    );
  });

  it('rejects missing or invalid STALE_AFTER_SECONDS', () => {
    assert.throws(
      () => loadConfig({ APP_ENV: 'test', AUTH_MODE: 'verified' }),
      /Invalid STALE_AFTER_SECONDS/
    );
    assert.throws(
      () => loadConfig({ APP_ENV: 'test', AUTH_MODE: 'verified', STALE_AFTER_SECONDS: '0' }),
      /Invalid STALE_AFTER_SECONDS/
    );
    assert.throws(
      () => loadConfig({ APP_ENV: 'test', AUTH_MODE: 'verified', STALE_AFTER_SECONDS: '-10' }),
      /Invalid STALE_AFTER_SECONDS/
    );
    assert.throws(
      () => loadConfig({ APP_ENV: 'test', AUTH_MODE: 'verified', STALE_AFTER_SECONDS: 'abc' }),
      /Invalid STALE_AFTER_SECONDS/
    );
  });

  it('never leaks DATABASE_URL secret in error messages', () => {
    const secret = 'postgresql://admin:UltraSecretPass123!@db.internal:5432/books';
    try {
      loadConfig({
        APP_ENV: 'production',
        DATABASE_URL: secret,
        AUTH_MODE: 'fixture',
        STALE_AFTER_SECONDS: '900'
      });
      assert.fail('Expected loadConfig to throw');
    } catch (err) {
      assert.equal(err.message.includes('UltraSecretPass123!'), false);
      assert.equal(err.message.includes(secret), false);
    }
  });
});

const verified = {
  APP_ENV: 'production',
  DATABASE_URL: 'postgresql://user:secret@db/prod',
  AUTH_MODE: 'verified',
  STALE_AFTER_SECONDS: '900',
  NEON_AUTH_BASE_URL: 'https://auth.example.test/neondb/auth',
  NEON_AUTH_JWKS_URL: 'https://auth.example.test/neondb/auth/.well-known/jwks.json'
};

describe('loadConfig verified auth', () => {
  it('accepts a complete configuration', () => {
    const cfg = loadConfig(verified);
    assert.equal(cfg.neonAuthBaseUrl, verified.NEON_AUTH_BASE_URL);
    assert.equal(cfg.neonAuthJwksUrl, verified.NEON_AUTH_JWKS_URL);
  });

  it('allows http://localhost outside production only', () => {
    const local = {
      ...verified,
      NEON_AUTH_BASE_URL: 'http://localhost:4000/auth',
      NEON_AUTH_JWKS_URL: 'http://localhost:4000/auth/jwks'
    };
    loadConfig({ ...local, APP_ENV: 'test' });
    assert.throws(() => loadConfig(local), /must use https/);
  });

  for (const name of ['NEON_AUTH_BASE_URL', 'NEON_AUTH_JWKS_URL']) {
    it(`rejects missing or invalid ${name} without leaking its value`, () => {
      const bad = [
        '',
        'not-a-url-s3cret',
        'http://auth.example.test/s3cret',
        'https://user:s3cret@auth.example.test',
        'https://auth.example.test/#s3cret'
      ];
      for (const value of bad) {
        assert.throws(
          () => loadConfig({ ...verified, [name]: value }),
          (err) => err.message.includes(name) && !err.message.includes('s3cret')
        );
      }
    });
  }
});
