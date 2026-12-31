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

### Session 2026-12-30 · Issue #10 (Hide fixture authentication controls in production mobile builds)

- **Date and ticket:** 2026-12-30, GitHub Issue `#10` (branch `feature/tushar-issue-10-fixture-auth`).
- **Files changed:** `apps/mobile/lib/state.dart`, `apps/mobile/lib/screens/login_screen.dart`, `apps/mobile/test/owner_mobile_test.dart`, `apps/mobile/README.md`, `mds/progress.md`.
- **Changes made:**
  - Added compile-time `--dart-define=AUTH_MODE=fixture` gating via `resolveFixtureAuthEnabled`, `isFixtureAuthEnabled`, and `fixtureAuthEnabledProvider` in `apps/mobile/lib/state.dart` (defaults to verified auth; fails closed in `kReleaseMode`/`kProfileMode` and for missing/unsupported values).
  - Added session-level guard in `SessionNotifier.signIn` (`_canUseFixtureAuth`) so disabled or release/profile builds cannot establish or overwrite a session via fixture sign-in.
  - Replaced `initiallyExpanded: !kReleaseMode` with conditional rendering in `apps/mobile/lib/screens/login_screen.dart` so all fixture UI controls (`demo-mode-expansion`, identity/company selectors, `demo-signin-button`) are omitted unless explicitly enabled in debug/dev mode.
  - Updated `apps/mobile/test/owner_mobile_test.dart` with Issue #10 unit/widget tests and minimal `scrollUntilVisible` adjustments for two pre-existing `MoreScreen` `logout-button` viewport failures; documented default vs `--dart-define=AUTH_MODE=fixture` startup in `apps/mobile/README.md`.
- **Commands run and actual results:**
  - `flutter test --no-pub test/owner_mobile_test.dart`: **14/14 passed**.
  - `flutter analyze --no-pub`: **0 errors, 0 warnings, 32 info lints** (baseline unchanged).
  - `flutter test --no-pub`: **34/34 passed**.
  - `flutter build apk --release --no-pub --dart-define=AUTH_MODE=fixture --dart-define=API_BASE_URL=http://10.0.2.2:3000`: **Passed** (`50.4 MB` APK built in `435.7s`) using the local AGP `9.1.1` configuration (`apps/mobile/android/settings.gradle.kts`, kept separate from Issue `#10` auth changes pending maintainer approval), Android NDK `28.2.13676358`, and Android SDK Platform `36` revision `2`.
  - Manual release UI verification on `emulator-5554`: Confirmed email, password, verified sign-in, and account creation controls are visible; demo mode, fixture identities, fixture company selection, and demo sign-in controls are absent even with `--dart-define=AUTH_MODE=fixture`. No real credentials or live business data were used.
- **Skipped checks and remaining risks:** Live TallyPrime import and posting remain disabled. Local `AGP 9.1.1` update in `apps/mobile/android/settings.gradle.kts` is kept separate from Issue `#10` auth changes pending maintainer approval.

### Session 2026-12-31 · Issue #10 Merge Cleanup (`origin/main` + PR #13)

- **Branch & merge state:** `feature/tushar-issue-10-fixture-auth` merged with `origin/main` (`git merge --no-commit --no-ff origin/main`).
- **Changes made:** Resolved conflicts across `apps/mobile/lib/state.dart`, `apps/mobile/lib/screens/login_screen.dart`, and `apps/mobile/test/owner_mobile_test.dart`, preserving `origin/main` functionality (`_authOpCounter`, expanded roles, `VYAPAAR-01`/`MERIDIAN-02`) and Issue `#10` fixture gating; updated visible fixture card title to `'Demo mode (development fixtures)'` while keeping all widget keys and guards intact.
- **Verification (`apps/mobile`):**
  - `flutter analyze --no-pub`: **0 errors, 0 warnings, 36 info lints**.
  - `flutter test --no-pub`: **38/38 passed**.
  - Live TallyPrime import and posting remain disabled; synthetic data only.

### Session 2026-12-31 · Issue #10 & PR #13 Final Release Verification (`facac33`)

- **Merged revision:** `facac33` on `feature/tushar-issue-10-fixture-auth`.
- **Release build & install:** Initial build failed with `AccessDeniedException`; after cleaning the generated build folder, `flutter build apk --release --no-pub --dart-define=AUTH_MODE=fixture --dart-define=API_BASE_URL=http://10.0.2.2:3000` **passed** (`51.0 MB` APK in `91.6s`) and installed on `emulator-5554` via `adb install -r`.
- **Verification results:**
  - Manual release UI check on `emulator-5554`: Email, password, `Sign In`, and `Create an account` controls are visible, while all fixture login controls are absent.
  - Merged-code analysis & tests: `0` errors, `0` warnings, `36` info lints; `38/38` tests passed.
  - No real credentials were used; live TallyPrime import and posting remain disabled.

### Session 2026-12-31 · Issue #10 & PR #13 Final Release Verification (`facac33`)

- **Merged revision:** `facac33` on `feature/tushar-issue-10-fixture-auth`.
- **Release build & install:** Initial build failed with `AccessDeniedException`; after cleaning the generated build folder, `flutter build apk --release --no-pub --dart-define=AUTH_MODE=fixture --dart-define=API_BASE_URL=http://10.0.2.2:3000` **passed** (`51.0 MB` APK in `91.6s`) and installed on `emulator-5554` via `adb install -r`.
- **Verification results:**
  - Manual release UI check on `emulator-5554`: Email, password, `Sign In`, and `Create an account` controls are visible, while all fixture login controls are absent.
  - Merged-code analysis & tests: `0` errors, `0` warnings, `36` info lints; `38/38` tests passed.
  - No real credentials were used; live TallyPrime import and posting remain disabled.
