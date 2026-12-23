# Phase 6 Record — S10 Controlled Posting (Vyapaar One)

**Date:** 2026-12-24  
**Scope completed locally (synthetic / dev-test memory repo + real PostgreSQL `0003` migration + fake writer):**
- Pure domain rules for payment allocation (`T26`), posting reconciliation state machine (`T24`, `T25`), and maker-checker self-approval guard (`T27`).
- PostgreSQL Group 05 migration `0003_accounting_and_reliability/migration.sql` + Prisma schema models (8 tables: `invoices`, `invoice_lines`, `invoice_links`, `payments`, `payment_allocations`, `posting_jobs`, `command_results`, `outbox`). Total schema now has **54 models** across Groups 01–05.
- Backend accounting & controlled posting service using an injectable **fake writer** capable of accepting a voucher and dropping the response; `POSTING_ENABLED` defaults to `false` (`503 POSTING_DISABLED`).
- Office Web **W02 · Accountant matching desk & posting queue** (`AccountingView.jsx` + `financeApi.js`) wired into `apps/web/src/App.jsx`.

## Files Created / Updated

- **Domain:** `packages/domain/src/accounting.js`, `packages/domain/src/index.js`, `packages/domain/test/dispatch-accounting.test.js`
- **Database:** `apps/api/prisma/migrations/0003_accounting_and_reliability/migration.sql`, `apps/api/prisma/schema.prisma`
  - Composite `(company_id, parent_id)` FKs, `CHECK (approved_by IS NULL OR approved_by <> prepared_by)`, partial index `idx_outbox_pending_available`
- **Backend API:** `apps/api/src/repositories/financeRepo.js`, `apps/api/src/services/accountingService.js`, `apps/api/src/routes/finance.js`, `apps/api/src/app.js`, `apps/api/test/finance.http.test.js`
  - Routes: `GET/POST /v1/invoices`, `POST /v1/invoices/:id/links`, `GET/POST /v1/payments`, `POST /v1/payments/:id/allocations`, `GET/POST /v1/posting-jobs`, `POST /v1/posting-jobs/:id/approve`, `POST /v1/posting-jobs/:id/submit`, `POST /v1/posting-jobs/:id/reconcile`
- **Office Web UI (`W02`):** `apps/web/src/financeApi.js`, `apps/web/src/views/AccountingView.jsx`, wired in `apps/web/src/App.jsx` & `apps/web/src/utils.js`

## Verification Evidence

- `npm run lint`: `Syntax check passed for 51 JS files.`
- `@vyapaar/domain`: **24/24 passed** (includes `T24`, `T25`, `T26`, `T27`)
- `@vyapaar/api`: **36/36 passed, 1 skipped** (includes `T24`, `T25`, `T26`, `T27`, no double stock deduction, default `POSTING_ENABLED=false`; `pg.integration.test.js` skipped — no `TEST_DATABASE_URL`)
- `apps/web`: `npm test` **7/7 passed** · `vite build` **exit 0** (1.78s)

## Not Checked / Remaining Risks

- Live TallyPrime posting remains **disabled** (`POSTING_ENABLED=false`); only the injectable fake writer was exercised. Real posting requires separate authorization and an isolated backup company after Phase 0 discovery (`S06`).
- `createPgFinanceRepo(pool)` is a `503` skeleton; `0003_accounting_and_reliability` DDL has not been run against live PostgreSQL (requires `.env` credentials).
- Prisma cannot express the partial `WHERE processed_at IS NULL` clause on `idx_outbox_pending_available` (`migration.sql` is the source of truth).
