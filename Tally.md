# Connector implementation and verification plan

## Discovery on an isolated copy

Record product release, license setup, company identity, financial year, godown structure, supported local interfaces and available report definitions. Have the accountant identify the reports used to close a day. Copy only sanitized samples into development. Do not assume the deployed product exposes any specific field or protocol.

| Object | Verify against the office setup | Failure policy |
|---|---|---|
| Company | Stable identifier across restart, restore and year split | Pause on unexpected identity change |
| Stock | Item identity, alias, unit, location, lot and signed closing quantity | Unknown conversion enters review |
| Party | Stable ledger identity and duplicate names | Require explicit mapping |
| Bills | Reference uniqueness, invoice date, due date, debit/credit convention and allocations | Preserve missing due date and separate advances |
| Activity | Posting date, cancellation, return, voucher type and inclusion in totals | Reconcile report definition before publishing |
| Voucher write | Searchable persistent correlation, accepted response, reversal and manual edit | Keep writes disabled if safe verification is unavailable |

## Adapter boundary

Implement a fixture source first. A real reader needs identifyCompany(), readMasters(), readPositions(cutoff), readBills(cutoff), readActivity(period) and readControls(period). Return normalized records plus external keys, source timestamps, counts and totals. Keep the pilot JSON an internal format. A raw Tally export must pass through a verified adapter.

Start with complete, bounded reads. If the source cannot guarantee a consistent cutoff, compare control totals before and after extraction and retry on drift. Withhold publication if consistency remains uncertain. Add incremental reads only after tests cover edits, deletes, backdated entries, renamed masters and restored companies. Periodically compare against a complete extract.

## Import state machine

1. The connector authenticates with a per-device credential and verifies its company binding. Store secrets in protected local storage.
2. Capture a batch key and cutoff before extraction. Persist the local manifest until cloud acknowledgment. Serialize units and decimal amounts exactly.
3. Stage all expected sections. For large inputs record section, sequence, count and digest. An identical chunk replay is harmless. Conflicting contents invalidate the batch.
4. Verify totals and references. Keep unresolved mappings in the issue list. A partial extract never erases missing rows.
5. Within a transaction lock the company snapshot pointer, reject stale batches, publish the validated batch and record the cutoff. Advance the device checkpoint only after acknowledgment.
6. On network failure reuse the original batch identity. Retry temporary transport errors with bounded exponential delay and jitter. Authentication, mapping and permission problems require intervention.

## Posting after pilot approval

Create an immutable posting request with entity revision, source references and expected accounting totals. A different authorized employee approves it. The connector claims a time-bounded lease and records submission intent before contacting the local system. Search for preexisting linked entries before submitting.

| Observation | Next action |
|---|---|
| Exactly one matching voucher and matching totals | Persist verified external reference and mark confirmed |
| Matching reference but different party or amount | Freeze and open conflict |
| More than one candidate | Require accountant reconciliation |
| Explicit rejection before creation | Store safe reason. Correct by a new approved revision. |
| Timeout, crash or lost response after submission began | Mark unknown. Check source before authorizing any retry. |
| No reliable way to establish absence | Leave unresolved. Do not retry automatically. |

A lease expiring cannot prove that a voucher was never created. Compare later manual changes against the last verified revision. Keep accounting corrections distinct from physical returns.

## Cutover and recovery

Agree on the opening time, count stock by position, list open reservations and unbilled trips and match all existing vouchers. Record opening movements exactly once. Match each later book issue to a dispatch allocation. A manually posted unmatched issue needs investigation before any automatic inventory change.

If discrepancies appear, disable new posting jobs, record the last confirmed reference and export pending and unknown jobs for review. Keep the last good read snapshot visible with its cutoff. Before resuming, reconcile manual entries and verify that all jobs have a unique disposition.
