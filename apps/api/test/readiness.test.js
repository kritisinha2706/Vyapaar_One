import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { redactForLog } from '../src/middleware/logRedactor.js';
import { verifyRestoreParity } from '../../../scripts/restore-check.js';

const sha = (v) => createHash('sha256').update(v).digest('hex');

const baseSnapshot = () => ({
  cutoff: '2026-12-23T18:30:00Z',
  movementSum: '125400.50',
  rowCount: 42,
  proofDigests: [sha('doc-1'), sha('doc-2')],
});

describe('redactForLog', () => {
  it('redacts sensitive keys and inline bearer tokens / DB passwords while preserving operational fields', () => {
    const input = {
      requestId: 'req-123',
      route: '/api/v1/batches/import',
      durationMs: 84,
      batchId: 'batch-001',
      code: 'OK',
      headers: {
        authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.secret.sig',
        note: 'Auth header was Bearer top-secret-token-value',
      },
      databaseUrl: 'postgresql://vyapaar:superSecretPass@db.internal:5432/vyapaar',
      DATABASE_URL: 'postgres://admin:otherPass@localhost:5432/app',
      connectionNote: 'connected via postgres://svc:inlinePass99@10.0.0.5:5432/main',
      rawXml: '<ENVELOPE><HEADER>secret</HEADER></ENVELOPE>',
      xml: '<VOUCHER/>',
      address: '12 MG Road, Bengaluru',
      shipToSnapshot: { line1: '44 Park St', pin: '700016' },
      payload: { gstin: '29ABCDE1234F1Z5' },
      immutablePayload: { party: 'Acme' },
      token: 'tok_live_123',
      password: 'pw',
      secret: 'sec',
      credential: 'cred',
    };

    const out = redactForLog(input);

    assert.equal(out.requestId, 'req-123');
    assert.equal(out.route, '/api/v1/batches/import');
    assert.equal(out.durationMs, 84);
    assert.equal(out.batchId, 'batch-001');
    assert.equal(out.code, 'OK');

    assert.equal(out.headers.authorization, '[REDACTED]');
    assert.equal(out.headers.note, 'Auth header was Bearer [REDACTED]');
    assert.equal(out.databaseUrl, '[REDACTED]');
    assert.equal(out.DATABASE_URL, '[REDACTED]');
    assert.equal(out.connectionNote, 'connected via postgres://svc:[REDACTED]@10.0.0.5:5432/main');
    assert.equal(out.rawXml, '[REDACTED]');
    assert.equal(out.xml, '[REDACTED]');
    assert.equal(out.address, '[REDACTED]');
    assert.equal(out.shipToSnapshot, '[REDACTED]');
    assert.equal(out.payload, '[REDACTED]');
    assert.equal(out.immutablePayload, '[REDACTED]');
    assert.equal(out.token, '[REDACTED]');
    assert.equal(out.password, '[REDACTED]');
    assert.equal(out.secret, '[REDACTED]');
    assert.equal(out.credential, '[REDACTED]');

    // Original object is not mutated
    assert.equal(input.address, '12 MG Road, Bengaluru');
  });

  it('handles circular references safely', () => {
    const obj = { requestId: 'req-cyc' };
    obj.self = obj;
    const out = redactForLog(obj);
    assert.equal(out.requestId, 'req-cyc');
    assert.equal(out.self, '[CIRCULAR]');
  });
});

describe('T29 verifyRestoreParity', () => {
  it('passes on matching snapshot (order-independent proofDigests) with disabled side effects', () => {
    const source = baseSnapshot();
    const restored = { ...source, proofDigests: [...source.proofDigests].reverse() };
    const result = verifyRestoreParity({
      source,
      restored,
      env: { POSTING_ENABLED: 'false', IMPORT_MODE: 'fixture' },
    });
    assert.equal(result.ok, true);
    assert.deepEqual(result.mismatches, []);
  });

  it('fails on cutoff drift', () => {
    const source = baseSnapshot();
    const restored = { ...source, cutoff: '2026-12-23T19:00:00Z' };
    const result = verifyRestoreParity({ source, restored, env: {} });
    assert.equal(result.ok, false);
    assert.ok(result.mismatches.some((m) => m.includes('cutoff')));
  });

  it('fails on movement sum mismatch', () => {
    const source = baseSnapshot();
    const restored = { ...source, movementSum: '125400.49' };
    const result = verifyRestoreParity({ source, restored, env: {} });
    assert.equal(result.ok, false);
    assert.ok(result.mismatches.some((m) => m.includes('movementSum')));
  });

  it('fails on proof digest mismatch', () => {
    const source = baseSnapshot();
    const restored = { ...source, proofDigests: [sha('doc-1'), sha('doc-tampered')] };
    const result = verifyRestoreParity({ source, restored, env: {} });
    assert.equal(result.ok, false);
    assert.ok(result.mismatches.some((m) => m.includes('proofDigests')));
  });

  it('fails when POSTING_ENABLED=true', () => {
    const source = baseSnapshot();
    const result = verifyRestoreParity({
      source,
      restored: { ...source },
      env: { POSTING_ENABLED: 'true' },
    });
    assert.equal(result.ok, false);
    assert.ok(result.mismatches.some((m) => m.includes('POSTING_ENABLED')));
  });

  it('fails when IMPORT_MODE=approved_reader', () => {
    const source = baseSnapshot();
    const result = verifyRestoreParity({
      source,
      restored: { ...source },
      env: { IMPORT_MODE: 'approved_reader' },
    });
    assert.equal(result.ok, false);
    assert.ok(result.mismatches.some((m) => m.includes('IMPORT_MODE')));
  });
});
