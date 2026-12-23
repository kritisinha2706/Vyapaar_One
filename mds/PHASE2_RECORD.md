# Phase 2 Record — S04 & S05 (Vyapaar One)

**Date:** 2026-12-24  
**Scope completed locally:**
- **`S05` API extension (`apps/api`):** `GET /v1/sync/attempts?company=...` + dev/test-only localhost CORS.
- **`S05` Office review UI (`apps/web`):** React 19 + Vite 6 + TanStack Query 5 dashboard (`Overview`, `Stock`, `Parties`, `Sync`).
- **`S04` Owner mobile app (`apps/mobile`):** Flutter 3.47.5 + Riverpod 3 + GoRouter 18 + Dio 5 (`M01` Owner Home, Stock list/detail, `M02` Parties & open bills, More/Logout).

**Overall progress:** 5 of 12 tickets implemented locally (`S01`–`S05`). Remaining (`S06`–`S12`) require office discovery / backup Tally company, `.env` PostgreSQL credentials, and commercial policy sign-offs in [Memory.md](Memory.md).

## Subagents Used

| Subagent | Ownership | Verification |
|---|---|---|
| Backend Sync History Engineer | `apps/api/src/{repositories/pilotRepo,services/pilotService,routes/pilot,app}.js`, `apps/api/test/pilot.http.test.js` | `npm --workspace @vyapaar/api test`: 18/18 passed, 1 skipped (PG) |
| Office Web UI Engineer (`S05`) | `apps/web/**` | `npm test`: 7/7 passed · `npm run build`: exit 0 (1.91s) |
| Flutter Owner Mobile Engineer (`S04`) | `apps/mobile/**` | `flutter analyze`: no issues · `flutter test`: 9/9 passed |

## Key Technical Notes

- **API bug caught & fixed:** In `createMemoryPilotRepo.recordRejectedBatch`, `{ ...issue, companyId, batchId }` was fixed so `issue.batchId: null` no longer overwrites the assigned `batchId`.
- **Query/cache isolation:**
  - `apps/web`: TanStack Query keys scoped by `[actor, company, ...filters]`; Logout calls `queryClient.clear()`.
  - `apps/mobile`: Riverpod providers keyed by `(epoch, token, company, ...)`; Logout increments epoch and clears session so stale company data never flashes.
- **Exact decimal display:** Both web and mobile format INR totals from decimal strings (no float rounding).
- **Configurable URLs:**
  - Web: `VITE_API_BASE_URL` (default `http://localhost:3000`).
  - Mobile: `--dart-define=API_BASE_URL=...` (default `http://10.0.2.2:3000` for Android emulator).

## Not Checked / Remaining Risks

- Live PostgreSQL migration, seed, and `pg.integration.test.js` are still skipped (PostgreSQL 19 on `localhost:5432` requires credentials in `.env`).
- Live browser E2E against a running API and Android emulator/device testing were not run yet.
- `S06` (real TallyPrime connector) and `S07`–`S12` cannot be completed accurately without office discovery, a backup company, and approved commercial rules in [Memory.md](Memory.md).
