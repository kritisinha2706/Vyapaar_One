# Phase 8 / Readiness & Rollout Record — S12 (Vyapaar One)

**Date:** 2026-12-24  
**Scope completed locally:**
- Structured log redactor (`apps/api/src/middleware/logRedactor.js`) stripping tokens, passwords, `DATABASE_URL`, raw XML, addresses, and payloads while preserving operational fields (`requestId`, `route`, `durationMs`, `batchId`, `code`).
- Backup/restore parity check script (`scripts/restore-check.js`) implementing **`T29`** (`cutoff`, `movementSum`, `rowCount`, order-independent `proofDigests`, plus `POSTING_ENABLED !== 'true'` and `IMPORT_MODE !== 'approved_reader'` guards).
- Updated `verify.py` to support docs located in `mds/` (and still work if docs are in root).
- Readiness & restore unit tests (`apps/api/test/readiness.test.js`).

## Overall Local Implementation Status (11 of 12 tickets)

| Ticket | Status |
|---|---|
| `S01`–`S05` | Implemented locally (domain, contracts, `0001` migration, pilot API, Flutter owner app, React office UI) |
| `S06` | **Blocked on Phase 0** (requires office TallyPrime backup company & accountant report definitions) |
| `S07`–`S10` | Implemented locally (`0002` & `0003` migrations, domain, backend APIs, web `Inventory`/`Orders`/`Accounting`, mobile `M03` yard) |
| `S11`–`S12` | Implemented locally (dealer/sales isolation API, mobile `M04` dealer checkout, `T29` restore check, log redactor, `verify.py` fix) |

## Verification Evidence (Full Final Run)

- `npm run lint`: `Syntax check passed for 56 JS files.`
- `@vyapaar/domain`: **24/24 passed**
- `@vyapaar/contracts`: **3/3 passed**
- `@vyapaar/api`: **49/49 passed, 1 skipped** (`pg.integration.test.js` — no `TEST_DATABASE_URL`)
- `apps/web`: `npm test` **7/7 passed** · `vite build` **exit 0** (2.33s)
- `apps/mobile`: `flutter test` **18/18 passed**
- `npm run verify:pack` (`python verify.py`): `Sample shapes, totals, references and local links passed.`
- `node scripts/restore-check.js`: `T29 restore drill PASS: cutoff=2026-12-23T18:30:00Z movementSum=125400.50 rowCount=42 digests=2 posting=disabled importMode=fixture`

## Remaining Steps Before Production Rollout

1. **Office Discovery (Phase 0 / `S06`):** Obtain isolated TallyPrime backup company, trace two real orders, confirm commercial policies in `mds/Memory.md`, and build the real read-only Windows connector.
2. **Live PostgreSQL Verification:** Set `DATABASE_URL` and `TEST_DATABASE_URL` in `.env`, apply migrations `0001`–`0003`, replace the `503` skeletons (`createPgOpsRepo`, `createPgFinanceRepo`) with real SQL repos, and run `pg.integration.test.js` + concurrency checks.
3. **Wire Remaining Mobile Routes:** Mount `yard_screen.dart` (`M03`) and `dealer_screen.dart` (`M04`) inside `apps/mobile/lib/router.dart` with role guards, wire `redactForLog` into the HTTP request logger, and test on an Android emulator/device.
4. **Live Rollout Gate:** Run staged single-godown pilot with named support contacts and rollback criteria while keeping `POSTING_ENABLED=false` until separately authorized.
