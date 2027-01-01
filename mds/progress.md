# Progress | SS Associate

**Current stage — planning.** This tracker describes the supplied documentation. No repository implementation, Tally connection or production rollout has been verified.

## Prepared

- [x] Document product goals and pilot acceptance criteria.
- [x] Outline application roles, screens and proposed architecture.
- [x] Record inventory rules and unresolved policy decisions.
- [x] Define phased rollout and verification scenarios.

## Next milestone · Discovery

- [ ] Identify the pilot company, godown and accountant.
- [ ] Obtain an authorized backup and confirm it is isolated from live books.
- [ ] Select a TMT variant, a cement item and a partially paid bill.
- [ ] Record comparison reports with a common cutoff.
- [ ] Trace the order, weighbridge slip, challan and invoice for a split shipment.
- [ ] Confirm stock deduction, price lock and credit policies in Memory.md.

## Verification register

| Test | Expected result | Status |
|---|---|---|
| Import same snapshot twice | Identical counts and balances | Pending |
| Interrupt import | Previous complete data remains visible | Pending |
| 1,000 kg physical, 100 kg damaged, 500 kg reserved | 400 kg available | Pending |
| Dispatch 300 kg against that reservation | 700 physical, 200 reserved, 400 available | Pending |
| Retry identical dispatch | No additional deduction | Pending |
| Two users request the same last 100 kg | At most one full reservation succeeds | Pending |
| Dealer requests another dealer's invoice | Access denied | Pending |
| Voucher response lost | Reconcile before retry | Pending |

## Update convention

For each completed task, record the date, phase, change, evidence, result and next action. Mark blocked tasks with the missing decision or dependency. Keep planned tests pending until someone has executed them.

## Implementation checklist

| Ticket | Status | Evidence required before completion |
|---|---|---|
| S01 | Implemented (PG check pending creds) | Clean startup, env validation, syntax check and health tests passed; live PG check skipped (no `TEST_DATABASE_URL`) |
| S02 | Implemented (PG check pending creds) | Schema, migration SQL, seed script and scoped repos created; HTTP auth/isolation tests passed; live PG isolation test skipped |
| S03 | Implemented (PG check pending creds) | All 5 pilot routes, runtime validator, exact decimal math, replay/failure HTTP tests and `npm run demo` passed; live PG test skipped |
| S04 | Implemented (mock API widget tests) | `flutter analyze` clean; 9/9 widget/unit tests passed; live emulator/API check pending |
| S05 | Implemented (unit + build) | 7/7 utility tests passed, `vite build` succeeded, `GET /v1/sync/attempts` + CORS tested in `apps/api` (18/18 pass) |
| S06 | Adapter boundary ready; live reader blocked on Phase 0 | `apps/connector` fixture adapter + retry client (6/6 pass) & `tallyAdapter.stub` (`DISCOVERY_REQUIRED`); real Tally backup reconciliation pending |
| S07 | Implemented (synthetic + `0002` SQL) | Inventory domain, API (`T13`–`T15`), `InventoryView`; live PG check pending `.env` creds |
| S08 | Implemented (synthetic + `0002` SQL) | Orders/credit/quote domain, API (`T16`–`T18`), `OrdersView`; live PG check pending `.env` creds |
| S09 | Implemented (synthetic + Flutter `M03`) | Dispatch domain & API (`T19`–`T22`), `YardScreen` wired at `/yard` (`T23`); live emulator/PG pending |
| S10 | Implemented (fake writer + `0003` SQL + `W02`) | Accounting/posting API (`T24`–`T27`, `POSTING_ENABLED=false`), `AccountingView`; live Tally & PG pending |
| S11 | Implemented (synthetic + Flutter `M04`) | Dealer/sales isolation API (`T28`, `T30`), repeat-order repricing, `DealerCheckoutScreen` wired at `/dealer` |
| S12 | Implemented (local readiness checks) | `redactForLog` wired in `app.js`, `restore-check.js` (`T29`), `verify.py` updated for `mds/`; live rollout gate pending |

### Append one entry per implementation session

- Date and ticket
- Files changed and schema impact
- Commands run and actual results
- Skipped checks and exact reason
- Decision or discrepancy discovered
- Next action and dependencies

No product ticket is complete merely because a specification or test case exists.

### Session 2026-12-24 · S01–S03 (Phase 1 synthetic fixture backend)

- **Date and ticket:** 2026-12-24, S01–S03 (local synthetic checkpoint; full record in [PHASE1_RECORD.md](PHASE1_RECORD.md)).
- **Files changed and schema impact:** Created npm workspace (`package.json`, `package-lock.json`, `.env.example`, `.gitignore`), `packages/domain`, `packages/contracts`, `apps/api` (Express 5 + `pg`, Prisma reference schema + `0001_identity_and_read/migration.sql` covering Database.md groups 01–02, idempotent `seed.js`, PG + dev/test memory repos, middleware, services, routes, tests), `scripts/check-syntax.js`, and `scripts/demo.js`.
- **Commands run and actual results:**
  - `npm install`: added 82 packages, 0 vulnerabilities.
  - `npm run lint`: `Syntax check passed for 28 JS files.`
  - `npm test`: `@vyapaar/domain` 6/6 passed, `@vyapaar/contracts` 3/3 passed, `@vyapaar/api` 16/16 passed, 1 skipped (`pg.integration.test.js` — `PostgreSQL credentials not configured in TEST_DATABASE_URL`).
  - `npm run demo`: published `DEMO-001`, printed `C50` (`495 bag`) / `T12` (`1000 kg`) and exact `Api.md` dashboard summary, rejected corrupted `DEMO-002` with `422 UNKNOWN_MAPPING`, confirmed `DEMO-001` remained served with `lastAttempt: 'rejected'`.
  - `npm run verify:pack`: `Sample shapes, totals, references and local links passed.`
- **Skipped checks and exact reason:** Live PostgreSQL migration, seed, and concurrency/isolation tests were skipped because PostgreSQL 19 on localhost:5432 requires credentials not present in the environment (`TEST_DATABASE_URL` / `.env` absent). Real TallyPrime reader (`S06`) remains blocked on office discovery and an isolated backup company.
- **Decision or discrepancy discovered:** `pilotRepo.js` normalized timestamps with `.toISOString()` (`.000Z`); trimmed trailing `.000Z` to `Z` to match `Api.md`'s exact `2026-12-23T05:00:00Z` cutoff format. Also note the working tree started with pre-existing unstaged deletions of prior S01 files from `origin/main` — those were not committed or reverted.
- **Next action and dependencies:** Provide `DATABASE_URL` and `TEST_DATABASE_URL` in `.env` to run `npm run db:migrate`, `npm run db:seed`, and `pg.integration.test.js`. Then start `S05` (React office UI) or `S04` (Flutter owner mobile UI).

### Session 2026-12-24 · S04 & S05 (Owner mobile + Office review UI)

- **Date and ticket:** 2026-12-24, `S04` (Flutter owner mobile), `S05` (React office review UI + `GET /v1/sync/attempts` API extension). Standalone record: [PHASE2_RECORD.md](PHASE2_RECORD.md).
- **Files changed:** Added `apps/web/**` (React 19, Vite 6, TanStack Query 5), `apps/mobile/**` (Flutter 3.47.5, Riverpod 3, GoRouter 18, Dio 5), and extended `apps/api/src/{repositories/pilotRepo,services/pilotService,routes/pilot,app}.js` + `apps/api/test/pilot.http.test.js`.
- **Commands run and actual results:**
  - `npm --workspace @vyapaar/api test`: 18/18 passed, 1 skipped (`pg.integration.test.js` — no `TEST_DATABASE_URL`).
  - `apps/web`: `npm test` 7/7 passed; `npm run build` exit 0 in 1.91s.
  - `apps/mobile`: `flutter analyze` — `No issues found!`; `flutter test` — 9/9 passed.
- **Skipped checks and exact reason:** Live browser E2E, Android emulator run, and PostgreSQL integration test were skipped (no `.env` PG credentials and no live API server started during this batch). `S06` (real Tally reader) remains blocked on office discovery and an isolated backup company.
- **Decision or discrepancy discovered:** Fixed a spread-order bug in `createMemoryPilotRepo.recordRejectedBatch` where `issue.batchId: null` overwrote the assigned `batchId`.
- **Next action and dependencies:** Now **5 of 12 tickets (`S01`–`S05`)** are implemented locally on synthetic data. Remaining tickets (`S06`–`S12`) require office discovery / Tally backup company, local PostgreSQL `.env` credentials, and owner-confirmed commercial policies in [Memory.md](Memory.md).

### Session 2027-01-01 · Issue #11 (Dealer invitation acceptance — Flutter & API tests)

- **Date and ticket:** 2027-01-01, GitHub issue #11 (`feature/invitation-acceptance`).
- **Files changed:** `apps/mobile/lib/{api_client,state}.dart`, `apps/mobile/lib/screens/{denied_screen,team_screen}.dart`, `apps/mobile/test/{api_client_test,invite_acceptance_test}.dart`, `apps/api/test/dealer.http.test.js`, `mds/Api.md`, `mds/progress.md`.
- **Commands run and actual results:**
  - `npm test` in `apps/api`: `80` tests total — `77` passed, `0` failed, `3` skipped (PostgreSQL integration tests skipped because `TEST_DATABASE_URL` is unset). Includes new `full createApp` test verifying a user with no membership can call `POST /v1/dealer/invites/accept`.
  - `flutter analyze --no-pub` in `apps/mobile`: `0` errors (pre-existing info-level lints only).
  - `flutter test --no-pub` in `apps/mobile`: `38/38` tests passed (including `acceptDealerInvite` client test and `invite_acceptance_test.dart` covering signup-grants-no-access, invite acceptance + role refresh to `DEALER`, invalid/expired/revoked/used error messages, retry on `/v1/me` failure, and admin one-time invite copy in `TeamScreen`).
- **Skipped checks and exact reason:** Live PostgreSQL integration tests in `apps/api` (`3` tests) were skipped because `TEST_DATABASE_URL` is not configured in this shell environment.
- **Next action and dependencies:** Run `node --test apps/api/test/prisma.repos.integration.test.js` against a throwaway `TEST_DATABASE_URL` if not yet executed, then review and open PR from `feature/invitation-acceptance`.
