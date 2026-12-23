# Phase 1 Record — SS Associate (Vyapaar One)

**Date:** 2026-12-24  
**Scope completed:** `S01` (Runnable foundation), `S02` (Identity & read schema), `S03` (Publish & query synthetic data)  
**Scope NOT completed (blocked externally):** `S06` real TallyPrime connector (requires office discovery and an isolated backup company); live PostgreSQL test execution (requires local PG credentials in `.env`).

> This is the standalone record requested for Phase 1 work. It lives inside this workspace root instead of an external repository outside `Vyapaar_One`.

## Subagents Used

| Subagent | Ownership | Result |
|---|---|---|
| Domain and Contracts Engineer | `packages/domain/**`, `packages/contracts/**` | Implemented exact BigInt decimal math, aging (T09), canonical SHA-256 digest, freshness check, and runtime OpenAPI validator. 9/9 tests passed. |
| Database and Schema Engineer | `apps/api/prisma/**`, `apps/api/src/db/**`, `apps/api/src/repositories/**` | Created Prisma reference schema, PostgreSQL `0001_identity_and_read/migration.sql` (Database.md groups 01–02), migration runner, idempotent seed, and PG + dev/test memory repos. All 5 JS files passed `node --check`. |
| API and Server Engineer | `apps/api/src/{config,middleware,services,routes}/**`, `apps/api/src/{app,index}.js`, `apps/api/test/**`, `scripts/demo.js` | Implemented strict env validation, request IDs, auth verifier interface, safe error handler, pilot service, health + 5 pilot routes, HTTP/env/PG tests, and local demo script. All 13 JS files passed `node --check`. |

## Integration Fix (Coordinator)

- Aligned `apps/api/src/routes/pilot.js` and `apps/api/src/services/pilotService.js` to the repository contract (`resolveMembership({ authSubject, companyCode })`, `listCompanyContext`, `publishBatch`, `recordRejectedBatch`, `getSyncStatus`, `getDashboard`, `getStock`, `getOpenBills`).
- Fixed `toIsoUtc` in `apps/api/src/repositories/pilotRepo.js` to trim `.000Z` to `Z` so `cutoff` matches `Api.md` (`2026-12-23T05:00:00Z`).
- Removed two unused sorting helpers from `apps/api/src/services/pilotService.js`.

## Verification Evidence

All commands run from `c:\Users\KIIT\Vapyaar\Vyapaar_One` (Node `v24.18.0`, npm `11.16.0`, Python `3.14.6`):

| Command | Outcome |
|---|---|
| `npm install` | Added 82 packages (`express`, `pg`), 0 vulnerabilities |
| `npm run lint` | `Syntax check passed for 28 JS files.` |
| `npm test` | `@vyapaar/domain`: 6/6 passed · `@vyapaar/contracts`: 3/3 passed · `@vyapaar/api`: 16/16 passed, 1 skipped (`pg.integration.test.js` — no `TEST_DATABASE_URL`) |
| `npm run demo` | Published `DEMO-001`, showed `C50` (`495 bag`) & `T12` (`1000 kg`), showed exact `Api.md` summary (`sales: 180000.00`, `purchases: 125000.00`, `outstanding: 120000.00`, `overdue: 60000.00`, `unknownDue: 20000.00`), rejected corrupted `DEMO-002` (`422 UNKNOWN_MAPPING`), kept `DEMO-001` with `lastAttempt: rejected` |
| `npm run verify:pack` | `Sample shapes, totals, references and local links passed.` |

## Files Created

- Root: `package.json`, `package-lock.json`, `.env.example`, `.gitignore`, `scripts/check-syntax.js`, `scripts/demo.js`, `PHASE1_RECORD.md`
- `packages/domain`: `package.json`, `src/{decimal,aging,digest,freshness,index}.js`, `test/domain.test.js`
- `packages/contracts`: `package.json`, `src/{schemas,index}.js`, `test/contracts.test.js`
- `apps/api`: `package.json`, `prisma/schema.prisma`, `prisma/migrations/0001_identity_and_read/migration.sql`, `prisma/seed.js`, `src/config/env.js`, `src/db/{client,migrate}.js`, `src/middleware/{requestId,auth,errorHandler}.js`, `src/repositories/{identityRepo,pilotRepo}.js`, `src/services/pilotService.js`, `src/routes/{health,pilot}.js`, `src/{app,index}.js`, `test/{env,pilot.http,pg.integration}.test.js`

## Environment Notes & Remaining Risks

- PostgreSQL 19 is running on `localhost:5432`, but requires a password not present in the environment. No credentials were guessed or bypassed. Copy `.env.example` to `.env`, set `DATABASE_URL` and `TEST_DATABASE_URL`, then run:
  ```powershell
  npm run db:migrate
  npm run db:seed
  npm test
  ```
- In-memory repositories (`createMemoryIdentityRepo`, `createMemoryPilotRepo`) are strictly for offline HTTP/contract tests and do **not** prove PostgreSQL concurrency or cross-company isolation guarantees.
- Live Tally posting remains disabled (`POSTING_ENABLED=false`).
- Note: `git status` originally showed unstaged deletions from an earlier `origin/main` S01 commit; nothing was committed, pushed, or force-reset.
- **Next incomplete tickets:** Run PG integration checks once `.env` is configured, then proceed to `S05` (React office review UI) or `S04` (Flutter owner mobile UI).
