# Phase 4 Record — S08 Internal Orders (Vyapaar One)

**Date:** 2026-12-24  
**Scope completed locally (synthetic / dev-test memory repo + real PostgreSQL migration SQL):**
- Pure domain rules for exact line amount math, credit exposure checks (`Rules.md` 500k/550k example), remaining quantity, and quote freshness (`T18`).
- PostgreSQL Group 04 schema & migration (13 commerce tables).
- Backend orders service, repository, HTTP routes, and tests (`T16`, `T17` + `OWNER` override, `T18`, cancel remainder, `Idempotency-Key` replay/mismatch, cross-company isolation).
- Office Web UI `OrdersView` with orders list, new order form, submit / approve (with optional owner exception reason) / cancel-remainder actions.

## Files Created / Updated

- **Domain:** `packages/domain/src/orders.js`, `packages/domain/src/index.js`, `packages/domain/test/inventory-orders.test.js`
  - `computeLineAmount`, `computeCreditExposure`, `computeRemainingQty`, `isQuoteFresh` (T18)
- **Database:** `apps/api/prisma/migrations/0002_inventory_and_orders/migration.sql` (Group 04 tables: `price_lists`, `dealer_terms`, `addresses`, `prices`, `orders`, `order_lines`, `reservations`, `decisions`, `trips`, `dispatch_lines`, `proofs`, `deliveries`, `delivery_lines`) + `apps/api/prisma/schema.prisma`
  - Composite `(company_id, parent_id)` FKs, `NUMERIC(20,2/6)`, `CHECK` constraints (`ordered_qty > 0`, `consumed + released <= allocated`, `gross_kg >= tare_kg`)
- **Backend API:** `apps/api/src/repositories/opsRepo.js`, `apps/api/src/services/ordersService.js`, `apps/api/src/routes/ops.js`, `apps/api/src/app.js`, `apps/api/test/ops.http.test.js`
  - Routes: `GET /v1/orders`, `GET /v1/orders/:id`, `POST /v1/orders`, `POST /v1/orders/:id/submit`, `POST /v1/orders/:id/approve`, `POST /v1/orders/:id/cancel-remainder`, `POST /v1/pricing`, `POST /v1/dealer-terms`
  - Dev CORS updated to allow `Idempotency-Key` (and `pilot.http.test.js` assertion updated)
- **Office Web UI:** `apps/web/src/opsApi.js`, `apps/web/src/views/OrdersView.jsx`, wired in `apps/web/src/App.jsx` & `apps/web/src/utils.js`

## Verification Evidence

- `npm run lint`: `Syntax check passed for 42 JS files.`
- `@vyapaar/domain`: **16/16 passed** (includes credit exposure example, exact half-up rounding, `T18` stale quote)
- `@vyapaar/api`: **27/27 passed, 1 skipped** (`T16`, `T17`, `T18`, cancel remainder, idempotency replay/mismatch, isolation; `pg.integration.test.js` skipped — no `TEST_DATABASE_URL`)
- `apps/web`: `npm test` **7/7 passed** · `vite build` **exit 0** (1.81s)

## Not Checked / Remaining Risks

- `createPgOpsRepo(pool)` is a `503` skeleton; PostgreSQL concurrency, row-locking, and `0002_inventory_and_orders` DDL execution are **not** verified yet (requires `.env` credentials).
- `prices` non-overlapping effective intervals are indexed (`idx_prices_lookup`) rather than guarded by a `btree_gist` exclusion constraint.
- Commercial policies in `Memory.md` (price lock rules, credit/tax/freight inclusion) remain unconfirmed; live Tally posting stays disabled (`POSTING_ENABLED=false`).
- Flutter mobile owner approval screens were not added in this pass.
- Root `.md` files (`Api.md`, `progress.md`, etc.) were absent from the root directory during final verification, so `verify.py` failed with `FileNotFoundError: Api.md`.
