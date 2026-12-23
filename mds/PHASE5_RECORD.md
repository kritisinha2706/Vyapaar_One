# Phase 5 Record — S09 Yard Dispatch (Vyapaar One)

**Date:** 2026-12-24  
**Scope completed locally (synthetic / dev-test memory repo + Flutter M03 screen):**
- Pure domain rules for net weight, mixed-load allocation check (`T19`), excess load hold (`T21`), and delivery dispute split without auto stock return (`T22`).
- Backend dispatch service, routes, proof metadata, `Idempotency-Key` replay & stale-version protection (`T20`), single reservation consumption + physical stock deduction (`DISPATCH` movement), and HTTP tests (`T19`–`T22`).
- Flutter **M03 · Yard dispatch form** (`yard_screen.dart`) with bilingual labels (`"Confirm dispatch / प्रेषण की पुष्टि करें"`, `"Remaining / शेष"`), live net weight preview, never auto-swapping gross/tare, and offline draft preservation callbacks (`T23`).

## Files Created / Updated

- **Domain:** `packages/domain/src/dispatch.js`, `packages/domain/src/index.js`, `packages/domain/test/dispatch-accounting.test.js`
- **Backend API:** `apps/api/src/repositories/financeRepo.js`, `apps/api/src/services/dispatchService.js`, `apps/api/src/routes/finance.js`, `apps/api/src/app.js`, `apps/api/test/finance.http.test.js`
  - Routes: `GET /v1/dispatches`, `POST /v1/dispatches`, `POST /v1/dispatches/:id/deliveries`
- **Mobile (`M03`):** `apps/mobile/lib/screens/yard_screen.dart`, `apps/mobile/test/yard_screen_test.dart`

## Verification Evidence

- `npm run lint`: `Syntax check passed for 51 JS files.`
- `@vyapaar/domain`: **24/24 passed** (includes `T19`, `T21`, `T22`)
- `@vyapaar/api`: **36/36 passed, 1 skipped** (includes `T19`, `T20`, `T21`, `T22`, no double stock deduction; `pg.integration.test.js` skipped — no `TEST_DATABASE_URL`)
- `apps/mobile`: `flutter test` **14/14 passed** (includes 5 `yard_screen_test.dart` tests for `T19`, `T21`, `T23`)

## Not Checked / Remaining Risks

- `yard_screen.dart` is built and widget-tested as a standalone screen; it is not yet wired into `apps/mobile/lib/router.dart` or tested on a live Android emulator with real camera/file upload.
- `createPgFinanceRepo(pool)` is a `503` skeleton; live PostgreSQL row-locking and concurrency are not verified yet (requires `.env` credentials).
- Excess weight variance tolerance remains unconfirmed in `mds/Memory.md` (currently held strictly via `EXCESS_LOAD_HOLD`).
