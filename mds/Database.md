# PostgreSQL storage blueprint

## Conventions and migration order

Create migrations in the numbered groups below, as tickets need them. Each table has a UUID primary key and created_at timestamptz. Every company-owned row carries company_id and UNIQUE(company_id,id). Reference parents through (company_id,parent_id) to reject cross-company links even on a service bug. Keep external numbers as text, including leading zeros. Dates local to business operations use DATE. Instants use UTC. Store INR amounts as numeric(20,2), rates and quantities as numeric(20,6). Validate precision before storing. Never round a physical measurement silently.

Mutable records carry updated_at, version integer starting at 1 and status. Use restrictive deletes for referenced transactions. Disable masters instead of removing them. Preserve original source labels on historical documents. Below, ? means nullable. Names ending in _id are foreign keys unless explicitly external.

## 01 · Identity and access

| Table | Required business fields | Integrity |
|---|---|---|
| companies | code, display_name, time_zone, currency, active | Unique code |
| users | auth_subject, display_name, disabled_at? | Global, unique provider subject |
| memberships | user_id, role, active, all_locations | Unique company/user/role |
| branches | code, name | Unique company/code |
| godowns | branch_id, code, name | Unique company/code |
| membership_godowns | membership_id, godown_id | Unique pair |
| party_access | membership_id, party_id, relationship | Add after parties. Scope dealer and sales assignments explicitly. |
| audit_events | actor_kind, actor_ref, action, target_type, target_id, request_id, reason?, redacted_delta | Append only, index company/target/time |

Roles are OWNER, ADMIN, ACCOUNTANT, YARD, SALES and DEALER. Choose one effective membership per request. Deny location access if no assignment and no explicit all-locations grant. A dealer membership never inherits employee grants.

## 02 · Read model

| Table | Fields | Key or invariant |
|---|---|---|
| connectors | external_company_key, device_label, credential_ref, mode, last_seen_at?, revoked_at? | Unique active external binding per device |
| import_batches | external_batch_key, digest, source_cutoff, business_date, status, connector_id?, failure_code?, published_at? | Unique company/external_batch_key. Fixture rows have no connector. |
| current_snapshots | batch_id | One row per company. Update under lock. |
| parties | code, legal_name, kind, active | Unique company/code. A party can be customer and supplier. |
| variants | sku, brand, category, grade?, diameter_mm?, length_mm?, thickness_mm?, base_unit, active | Unique company/sku |
| external_maps | entity_kind, external_key, local_id, verified_by?, verified_at? | Unique company/kind/key. Validate local target with type-specific FK tables in implementation. |
| snapshot_stock | batch_id, godown_id, variant_id, quantity, unit, source_label | Unique batch/godown/variant after lot aggregation |
| snapshot_bills | batch_id, party_id, bill_key, reference, invoice_date, due_date?, open_amount | Unique batch/party/bill_key |
| snapshot_totals | batch_id, sales, purchases, period_start, period_end | One per batch in fixture mode |
| statement_rows | batch_id, party_id, external_entry_key, posted_date, sequence, debit, credit, reference | Stable order by date/sequence/key |
| statement_openings | batch_id, party_id, as_of, signed_balance | One per period start and party |
| import_issues | batch_id, kind, external_key?, field?, code, safe_detail, resolved_at? | Retain errors separately from rolled-back publication |

Index bills on (company_id,batch_id,party_id,due_date) and stock on (company_id,batch_id,godown_id,variant_id). Store snapshot labels needed for historical reports. Do not overwrite operational balances during a refresh. Negative source quantities should be flagged for review, never clamped to zero.

## 03 · Operational stock and purchasing

- lots(variant_id, batch_code, received_date, expiry_date?) supports cement batches. For lot tracking use a separate lot breakdown whose totals equal the godown balance.
- balances(godown_id, variant_id, physical, damaged, reserved, version) has one row per position. Enforce physical >= damaged >= 0 and reserved >= 0. Surface any reservation shortfall as an incident.
- movements(godown_id, variant_id, lot_id?, physical_delta, damaged_delta, reserved_delta, kind, source_line_key, event_key, reversal_of?, occurred_at, actor_id) is append-only. Unique company/event_key/leg_number with an explicit leg_number on each movement. Index by position and time. Its sums must equal balances including opening movements.
- purchase_orders(supplier_id, destination_id, number, expected_on, status) and purchase_lines(po_id, variant_id, ordered_qty, rate, unit). Unique company/number.
- receipts(po_id, supplier_doc, received_by, received_at) and receipt_lines(receipt_id, purchase_line_id, accepted, damaged, rejected). Enforce 0 <= damaged <= accepted. Match variant and destination to PO.
- transfers(source_id, destination_id, status) with transfer_lines(transfer_id, variant_id, shipped, received, loss_approved). Different locations. Sum received and approved loss cannot exceed shipped.
- counts(godown_id, cutoff, counted_by, approved_by?, status) and count_lines(count_id, variant_id, expected, counted, reason). Require different approver.
- returns(kind, party_id, origin_ref, received_at?, approved_by?) and return_lines(return_id, variant_id, original_line_ref, quantity, condition). Total returns cannot exceed the verified original quantity.

## 04 · Commerce

| Table | Fields and relationship |
|---|---|
| dealer_terms | party_id, limit_inr, credit_days, price_list_id, effective_from, effective_to? |
| addresses | party_id, label, address_lines, locality, state, postal_code, active |
| price_lists | code, name, currency, active |
| prices | price_list_id, variant_id, unit, rate, starts_at, ends_at?. Prevent overlapping effective intervals for each key. |
| orders | number, party_id, revision, submitted_by, channel, ship_to_snapshot, requested_date, freight_payer, status, approved_at? |
| order_lines | order_id, position, variant_id, ordered_qty, approved_qty, cancelled_qty, unit, rate_snapshot, price_ref, estimated_charges |
| reservations | order_line_id, godown_id, allocated, consumed, released. Remaining = allocated − consumed − released. |
| decisions | order_id, revision, kind, outcome, reviewer_id, amount_limit?, reason, decided_at |
| trips | godown_id, vehicle_no, driver_ref?, gross_kg?, tare_kg?, dispatched_at, confirmed_by, status |
| dispatch_lines | trip_id, reservation_id, qty_base, measured_kg?, unit. One trip may carry multiple lines. |
| deliveries | trip_id, confirmed_at, recipient_ref, proof_id? |
| delivery_lines | delivery_id, dispatch_line_id, accepted, disputed, reason? |
| proofs | storage_key, digest, media_type, byte_length, uploader_id, owner_kind, owner_ref, verified_at? |

Index orders by company/party/date and reservations by position via order_lines. Require positive order and dispatch quantities. Guard cumulative allocations by locking the parent line. A row-level CHECK alone cannot enforce sums across siblings.

## 05 · Accounting and reliability

- invoices(party_id, number, currency, total, state, external_voucher_key?, issued_on, due_on?). invoice_lines(invoice_id, variant_id, quantity, unit, rate, amount). invoice_links(invoice_line_id, dispatch_line_id, allocated_qty) supports split and combined invoices. Only link compatible parties and products.
- payments(party_id, amount, method, received_on, external_ref?, state). payment_allocations(payment_id, invoice_id, amount, reversal_of?) must use the same party. Lock both parents before allocation.
- posting_jobs(entity_kind, entity_id, revision, correlation_ref, immutable_payload, digest, state, attempts, lease_until?, confirmed_ref?). Unique company/entity/revision and company/correlation_ref. Keep attempt history separately.
- command_results(actor_ref, operation, command_key, request_digest, response_code, response_body) unique within company/actor/operation/key. Store minimal replay-safe responses. Reauthorize before replay.
- outbox(event_key, topic, entity_id, revision, available_at, processed_at?, attempts) unique company/event_key. Index pending rows by available_at. Workers must tolerate duplicate delivery.

## Safe migration practice

Add a nullable column first, backfill in bounded company-scoped batches and verify counts before enforcing required values. Rehearse migrations on disposable data. Avoid mixing a destructive schema change with a release that still reads old fields. Keep fixture seeds repeatable and explicitly disabled outside development.
