import { it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const entry = fileURLToPath(new URL('../src/index.js', import.meta.url));

function start(env) {
  return spawnSync(process.execPath, [entry], {
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      APP_ENV: 'production',
      DATABASE_URL: 'postgresql://user:secret@localhost:1/none',
      STALE_AFTER_SECONDS: '900',
      ...env
    },
    encoding: 'utf8',
    timeout: 20_000
  });
}

it('startup fails when verified auth is incomplete', () => {
  const result = start({ AUTH_MODE: 'verified', NEON_AUTH_BASE_URL: 'https://auth.example.test' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Invalid NEON_AUTH_JWKS_URL/);
});

it('startup rejects fixture auth in production', () => {
  const result = start({ AUTH_MODE: 'fixture' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /fixture mode is only allowed/);
});
