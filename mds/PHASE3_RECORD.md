# Phase 3 Record — S07 Inventory (Vyapaar One)

**Date:** 2026-12-24  
**Scope completed locally (synthetic / dev-test memory repo + real PostgreSQL migration SQL):**
- Pure domain rules for inventory availability, shortage surfacing, receipts, transfers, and ledger rebuild.
- PostgreSQL Group 03 schema & migration (13 operational stock & purchasing tables).
- Backend inventory service, repository, HTTP routes, and tests (`T13`, `T14`, `T15`, stock count self-approval denial, cross-company isolation).
- Office Web UI `InventoryView` with balances table, ledger rebuild check, opening stock, and PO creation forms.

## Files Created / Updated

- **Domain:** `packages/domain/src/inventory.js`, `packages/domain/src/index.js`, `packages/domain/test/inventory-orders.test.js`
  - `computeAvailable`, `applyInventoryDeltas`, `validateReceiptLine` (T13), `validateTransferLine` (T14), `rebuildBalanceFromMovements` (T15)
- **Database:** `apps/api/prisma/migrations/0002_inventory_and_orders/migration.sql` (Group 03 tables: `lots`, `balances`, `movements`, `purchase_orders`, `purchase_lines`, `receipts`, `receipt_lines`, `transfers`, `transfer_lines`, `counts`, `count_lines`, `returns`, `return_lines`) + `apps/api/prisma/schema.prisma`
  - Composite `(company_id, parent_id)` FKs, `NUMERIC(20,2/6)`, `CHECK` constraints, append-only `movements` trigger (`trg_movements_append_only`)
- **Backend API:** `apps/api/src/repositories/opsRepo.js`, `apps/api/src/services/inventoryService.js`, `apps/api/src/routes/ops.js`, `apps/api/src/app.js`, `apps/api/test/ops.http.test.js`
  - Routes: `GET /v1/inventory/balances`, `GET /v1/inventory/movements`, `POST /v1/inventory/opening`, `POST /v1/inventory/damage`, `POST /v1/inventory/dispose-damage`, `POST /v1/inventory/rebuild-check`, `POST /v1/purchase-orders`, `POST /v1/purchase-orders/:id/receipts`, `POST /v1/transfers`, `POST /v1/transfers/:id/ship`, `POST /v1/transfers/:id/receive`, `POST /v1/counts`, `POST /v1/counts/:id/approve`
- **Office Web UI:** `apps/web/src/opsApi.js`, `apps/web/src/views/InventoryView.jsx`, wired in `apps/web/src/App.jsx` & `apps/web/src/utils.js`

## Verification Evidence

- `npm run lint`: `Syntax check passed for 42 JS files.`
- `@vyapaar/domain`: **16/16 passed** (includes `T13`, `T14`, `T15` 7-event Rules.md invariant, shortage surfacing)
- `@vyapaar/api`: **27/27 passed, 1 skipped** (`T13`, `T14`, `T15` rebuild-check, count self-approval denial; `pg.integration.test.js` skipped — no `TEST_DATABASE_URL`)
- `apps/web`: `npm test` **7/7 passed** · `vite build` **exit 0** (1.81s)

## Not Checked / Remaining Risks

- `createPgOpsRepo(pool)` is a `503` skeleton; PostgreSQL DDL execution (`0002_inventory_and_orders`) and live concurrency/locking are **not** verified yet (requires `.env` credentials).
- Commercial policies in `Memory.md` (stock deduction timing, damage write-off procedure) remain unconfirmed.
- Flutter mobile yard receiving UI was not added in this pass.
- Root `.md` files (`Api.md`, `progress.md`, etc.) were absent from the root directory during final verification, so `verify.py` failed with `FileNotFoundError: Api.md`.
