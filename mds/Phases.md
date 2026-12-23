# Delivery phases

The original proposal groups work into visibility, daily operations and dealer ordering. The smaller milestones below give each risky change its own acceptance test. Dates depend on access to the office setup and staff validation.

| Phase                  | Deliverable                                                | Exit check                                                                                   |
| ---------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 0 · Discovery          | Trace two real orders and inspect a backup company         | Accountant confirms company identity, report cutoff, units and expected totals.              |
| 1 · Read prototype     | Local connector, staging and mapping diagnostics           | Import twice, interrupt once and reconcile source edits without duplicate records.           |
| 2 · Visibility pilot   | Owner mobile dashboard, stock, statements and aging        | P1–P6 in Prd.md pass with the accountant. Disconnect test preserves the previous snapshot.   |
| 3 · Inventory          | Opening counts, purchases, damage, transfers and returns   | Reconcile one godown over an agreed trial period. Resolve all unexplained differences.       |
| 4 · Internal orders    | Staff entry, price history, credit review and reservations | Competing orders cannot reserve the same final units. Cancellation releases the remainder.   |
| 5 · Dispatch           | Trip records, weighment, attachments and delivery          | Fulfill a 500 kg order in two trips. A repeated confirmation produces one movement per trip. |
| 6 · Controlled posting | Approval queue, voucher references and reconciliation      | Simulate a lost acknowledgment on a backup company. Verify the result before any retry.      |
| 7 · Dealer pilot       | Invites, catalogue, repeat orders and personal statements  | Two test dealers cannot read each other's data. A changed price requires review.             |

## Rollout plan

Start with read-only access for the owner and accountant. Run the inventory pilot alongside current records with a single designated source for each movement. Obtain agreement on the cutover time and opening balances before switching.

Enable posting separately for each supported voucher type. If totals diverge, pause posting, preserve the queue and compare both systems. Reconcile any entries made manually during the pause before resuming.

## After the pilot

Prioritize reminders, additional companies, transport analytics and statutory integrations according to measured demand. Evaluate GPS and loyalty features separately.

## Codex backlog

Tickets below are implementation units. Discovery can proceed alongside S01–S05. The fixture path is intentionally independent of the office PC. Each ticket requires its own verification record in progress.md.

### S01 · Runnable foundation

Create a workspace with apps/api, packages/domain and packages/contracts. Add strict JavaScript, Express, environment validation, a local PostgreSQL service, migrations and a test runner. Provide scripts for dev, lint, typecheck, test, db:migrate and db:seed. Document exact commands and a placeholder-only environment example. Add GET /health/live and GET /health/ready. Readiness returns 503 when the database is unavailable. Verify startup rejects invalid mode combinations without printing secrets.

### S02 · Identity and read schema

Depends on S01. Implement Database groups 01–02 needed by the fixture. Seed SS-DEMO, D01, A, T12, C50 and an unrelated second company. Add owner, accountant, local importer and unauthorized identities. Implement scoped repositories, request IDs, structured error middleware and authorization before lookups. Test company switching, disabled membership and cross-company references with PostgreSQL. Keep local credentials out of production builds.

### S03 · Publish and query synthetic data

Depends on S02. Implement the five pilot operations, runtime schema validation, digest comparison, atomic snapshot swap and exact decimal calculations. Import fixtures/batch.json through the HTTP route during integration tests. Assert the dashboard response in Api.md. Test malformed batches, lost response replay, stale cutoff and unauthorized fixture access. Add a reproducible local demo command. This is the first backend checkpoint.

### S04 · Owner mobile experience

Depends on S03. Scaffold Flutter with Riverpod feature providers, GoRouter role guards and a typed API client. Implement M01 and M02 plus stock list and detail. Support empty, denied, offline, error and stale states. Test the fixture totals, a slow company switch and logout cache clearing. Provide emulator startup instructions with configurable base URL.

### S05 · Office review UI

Depends on S03. Build React routes for Overview, Stock, Parties and Sync. Implement query keys with actor, company and filters. Extend the API with a scoped attempt history before showing diagnostics. A failed batch should be visible with a safe reason while totals still refer to the last successful one. Test refresh and browser back.

### S06 · Isolated Tally reader and reports

Requires discovery and S03. Implement the reader adapter only after verifying source identity and reports. Add statement openings, transaction rows, source activity, reconciliation controls and a private statement PDF. Compare two periods and include a cancellation and partial payment. Add P&L, Day Book and Stock Summary only from verified report definitions. Complete P1–P6 before pilot sign-off.

### S07 · Operational inventory

Requires verified opening rules. Add movement and balance migrations, PO, GRN, returns, transfers, damage and count services. Expose office and yard forms. Run the stock scenarios in TestPlan.md including a rollback after the first write. Rebuild balances from movements and compare every position.

### S08 · Dealer terms and internal orders

Depends on S07. Add effective pricing, order revisions, access assignments, credit review and reservation services. Build office order entry and owner review. Test simultaneous approval on limited stock and concurrent orders against one dealer limit. Reject a stale quote before any commitment.

### S09 · Yard fulfillment

Depends on S08. Implement trip and proof upload, per-line actual quantities, partial fulfillment, pending remainder, return and delivery exceptions. Build M03 with offline draft recovery. Verify exactly one physical movement on replay and no duplicate after later invoice matching.

### S10 · Financial review and controlled posting

Depends on S06 and S09 plus accounting approval. Add payment allocation, invoice links, review queue and W02. First use a fake writer capable of accepting a voucher and dropping the response. Implement the verification state machine before enabling an isolated adapter. A live posting release requires separate authorization.

### S11 · Dealer and sales access

Depends on S08–S10. Implement invitations, sign-in, assigned prices, cart, M04, order timeline, statement access and repeat order repricing. Test two dealers and one reassigned salesperson. No external invitations during test runs.

### S12 · Readiness and later scope

Exercise backup restore, permissions, logging redaction, accessibility, Hindi labels and recovery. Run a staged rollout with one godown and named support contacts. Record incident owners and rollback criteria. Track messaging automation, advanced statutory workflows and GPS separately. Do not include them as invisible pilot dependencies.
