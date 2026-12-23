# `@vyapaar/connector`

Windows TallyPrime connector adapter boundary specified in `mds/Tally.md`. Zero external dependencies (Node `>=22` built-ins only, strict ESM).

> **Important:** Live TallyPrime access is **disabled** until Phase 0 discovery verifies the deployed TallyPrime release, backup company identity, and report definitions. `src/tallyAdapter.stub.js` intentionally rejects every method with `code: 'DISCOVERY_REQUIRED'`.

## Structure

- `src/fixtureAdapter.js` — `createFixtureAdapter({ batchPath, companyCode })`: implements the 6-method reader interface (`identifyCompany`, `readMasters`, `readPositions`, `readBills`, `readActivity`, `readControls`) over a local fixture JSON batch.
- `src/tallyAdapter.stub.js` — `createTallyAdapter()`: same 6-method interface; every call fails with `DISCOVERY_REQUIRED`.
- `src/syncClient.js` — `runSyncCycle({ adapter, uploadBatch, maxRetries })`: verifies company identity and control-total consistency before/after reads, reuses the same `batchKey` on transient transport retries with bounded exponential backoff, and stops immediately on permanent errors (`401`, `403`, `422`, `DISCOVERY_REQUIRED`).
- `test/connector.test.js` — `node:test` suite covering the adapter contract, stub enforcement, retry semantics, permanent error stops, and drift detection.

## Test

```bash
node --test apps/connector/test/*.test.js
```
