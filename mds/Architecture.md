# Architecture | Proposed implementation

## Components

Use a modular Node.js and Express API in JavaScript. Keep inventory, orders, credit and dispatch in one PostgreSQL database so an approval can commit atomically. Prisma manages schema migrations. Introduce Redis and BullMQ when durable background processing is needed. PostgreSQL retains the authoritative job state.

```mermaid
flowchart TD
  Web[React office dashboard] --> API[Express API]
  Mobile[Flutter role based app] --> API
  API --> DB[(PostgreSQL)]
  API --> Files[Private document storage]
  PC[Office connector] -->|Outbound HTTPS| API
  PC <--> Tally[TallyPrime]
  Worker[Background worker] --> DB
  Worker --> Queue[Job queue]
```

The Windows connector initiates requests, uploads read batches and later polls for approved jobs. Keep the Tally interface local. Validate supported operations against the installed version before choosing the adapter.

## Data ownership

| Record                                    | Authority                 | Reconciliation rule                                                                            |
| ----------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------- |
| Posted vouchers, valuation, bill balances | TallyPrime                | Keep source identity, revision and cutoff. Never infer a payment from a delivery.              |
| Product and party mappings                | Backend                   | Map external IDs per company. Queue ambiguous matches for review.                              |
| Orders, allocations, slips and delivery   | Backend                   | Keep original records and append corrections.                                                  |
| Physical stock after operational cutover  | Inventory movement ledger | Start from a verified opening count. Match posted vouchers against movements already recorded. |

## Main relationships

- Organization contains branches and godowns. Memberships link users to roles and permitted locations.
- Product variants carry base units. Each stock balance is unique per godown and variant. Movements and reservations reference that pair.
- One order has many lines. A dispatch line references the order line it fulfills. Multiple trips can fulfill one line.
- Invoice allocations connect billed quantities to dispatch lines. Payment allocations connect receipts to invoices and support partial settlement.
- Sync batches hold company, cutoff, result and diagnostics. External mappings link local entities to verified source identifiers.

## Import protocol

1. Verify company identity. Fetch the agreed report set into staging under a new batch ID.
2. Normalize units and amounts. Preserve raw source references. Quarantine unknown mappings.
3. Check counts, totals and completeness. Publish a complete snapshot atomically. Keep the previous one on failure.
4. Reconcile edits, cancellations and missing rows against a complete source extract. Absence from a partial response is insufficient evidence of deletion.

## Transaction boundaries

For approval, lock the dealer exposure and affected inventory rows in a consistent order. Recalculate availability, credit and price validity. Persist the order transition, reservations, audit entry and outgoing event in one transaction. A conflict returns the latest state.

For dispatch, lock the order lines and inventory. Validate actual quantities, consume reservations, record physical issues and append the trip. Return the original response on a repeated request ID with identical contents. Reject reuse with a changed payload.

## Proposed API surface

| Method and path                      | Purpose                                  |
| ------------------------------------ | ---------------------------------------- |
| GET /v1/sync/status                  | Last complete cutoff and failed batches  |
| GET /v1/stock                        | Filtered godown positions and units      |
| GET /v1/parties/{id}/open-bills      | Authorized bill balances and due dates   |
| POST /v1/orders/{id}/approve         | Atomic credit and stock decision         |
| POST /v1/dispatches                  | Record one trip with its lines           |
| POST /v1/posting-jobs/{id}/reconcile | Verify an uncertain posting before retry |

Store source references before submission. If a response is lost, search for the original posting using a tested matching method. Where identity cannot be established, pause for accountant review.

## Implementation map

| Location | Owns | Forbidden dependencies |
| --- | --- | --- |
| `apps/api/src/routes` | HTTP routes (`health`, `pilot`, `ops`, `finance`, `dealer`), auth guards | UI state or device assumptions |
| `apps/api/src/services` | Domain orchestration (`pilot`, `inventory`, `orders`, `dispatch`, `accounting`) and shared `validation.js` | Direct HTTP responses |
| `apps/api/src/repositories` | PostgreSQL repos + dev/test memory repos (`identity`, `pilot`, `ops`, `finance`) | Business rule duplication |
| `apps/api/src/middleware` | `requestId`, `auth`, `errorHandler`, `logRedactor` | Secrets in logs/errors |
| `apps/api/prisma` | Reference `schema.prisma` (54 models) + SQL migrations `0001`–`0003` + dev `seed.js` | Prod seeding |
| `packages/domain` | Exact `BigInt` decimal math, aging, digest, freshness, inventory, orders, dispatch, accounting rules | Network or database clients |
| `packages/contracts` | Runtime OpenAPI validator matching `contracts/pilot.openapi.json` | Server secrets |
| `apps/web` | React 19, Vite 6, TanStack Query 5 (`Overview`, `Stock`, `Parties`, `Inventory`, `Orders`, `Accounting`, `Sync`) | Direct database access |
| `apps/mobile` | Flutter 3.47, Riverpod 3, GoRouter 18, Dio 5 (`M01`, `M02`, `M03` `/yard`, `M04` `/dealer`) | Connector credentials |
| `apps/connector` | Windows reader boundary (`fixtureAdapter`, `tallyAdapter.stub`, `syncClient`) | Direct cloud database credentials |
| `scripts/` | `check-syntax.js`, `demo.js`, `restore-check.js` (`T29`) | Production credentials |

### Current implementation status vs. production gaps

- **Live-ready locally (synthetic/dev):** All 5 workspaces (`@vyapaar/domain`, `@vyapaar/contracts`, `@vyapaar/api`, `@vyapaar/connector`, `@vyapaar/web`) + `apps/mobile` build and pass unit/HTTP/widget tests.
- **Pending before production deploy:**
  1. Replace the `503` PostgreSQL skeletons (`createPgOpsRepo`, `createPgFinanceRepo`, `createDealerAccessStore`) with real SQL repos and mount them in `apps/api/src/index.js`.
  2. Supply `tokenVerifier` for `AUTH_MODE=verified` (e.g. Supabase Auth) in `apps/api/src/index.js`.
  3. Run migrations `0001`–`0003` and `pg.integration.test.js` against a live PostgreSQL instance via `.env`.
  4. Replace `tallyAdapter.stub.js` after Phase 0 office discovery (`S06`) and wire `M03`/`M04` mobile screens to live API + local draft storage.
  5. Configure private `STORAGE_BUCKET` for proofs/slips and `ALLOWED_ORIGINS` for cross-origin production web deploys.

A proposed pilot may keep the worker inside the API process until asynchronous work exists. Use a local PostgreSQL container or local PostgreSQL 19 for integration tests. A managed PostgreSQL deployment, Supabase Auth and private object storage are proposed deployment options. Keep identity behind a verifier interface. A local fixture identity is valid only in an explicitly isolated development mode.

## Request path and failure semantics

Authenticate the caller, resolve current membership, select the company and intersect requested locations with grants. Validate the payload before running a transaction. Lock command identity first, then dealer, order, lines and stock positions sorted by stable ID. Recheck record versions after locks. Write domain changes, audit evidence, response and outbox together. Publish notifications only after commit. Handle deadlocks with bounded whole-transaction retries and the same command key. Never repeat an external side effect inside a retried transaction.

A Flutter draft keeps local_id, captured_at, last_seen_version, fields and pending attachment IDs. A draft cannot reserve stock. After reconnect, fetch current state, show differences and require confirmation when quantities or prices changed. Clear user-scoped caches on logout. Scope query keys by company, membership, snapshot and filters.

## Configuration contract

| Variable            | Local behavior                                                                                 |
| ------------------- | ---------------------------------------------------------------------------------------------- |
| APP_ENV             | development or test. Reject fixture auth outside these values.                                 |
| DATABASE_URL        | Required private server variable. Use a separate integration database.                         |
| AUTH_MODE           | fixture or verified. Reject an unknown value at startup.                                       |
| IMPORT_MODE         | fixture, disabled or approved_reader. Default disabled.                                        |
| POSTING_ENABLED     | Default false. A true value alone never overrides company authorization.                       |
| STALE_AFTER_SECONDS | Required positive threshold agreed for the deployment. Use 900 only as a synthetic test value. |
| ALLOWED_ORIGINS     | Optional comma-separated HTTPS origins allowed by CORS in production.                          |
| STORAGE_BUCKET      | Private bucket name when attachments are enabled.                                              |
| REDIS_URL           | Required only when queue processing is enabled.                                                |

## Operations

Emit request ID, route template, duration, batch ID and safe error code. Exclude credentials, addresses, exact financial payloads and raw source XML. Track age of last successful publication, failed batches, unknown postings and oldest pending outbox record. A healthy API process does not imply a healthy connector. Show these independently.

Deploy reader-only first. Back up PostgreSQL and protected documents, then restore into an isolated environment and compare row counts, snapshot pointer, movement sums and attachment digests. Keep connector and outbound communications disabled during restore. Obtain owner-approved recovery objectives and retention periods before live use.
