# Progress | SS Associate

**Current stage — planning.** This tracker describes the supplied documentation. No repository implementation, Tally connection or production rollout has been verified.

## Prepared

- [x] Document product goals and pilot acceptance criteria.
- [x] Outline application roles, screens and proposed architecture.
- [x] Record inventory rules and unresolved policy decisions.
- [x] Define phased rollout and verification scenarios.

## Next milestone · Discovery

- [ ] Identify the pilot company, godown and accountant.
- [ ] Obtain an authorized backup and confirm it is isolated from live books.
- [ ] Select a TMT variant, a cement item and a partially paid bill.
- [ ] Record comparison reports with a common cutoff.
- [ ] Trace the order, weighbridge slip, challan and invoice for a split shipment.
- [ ] Confirm stock deduction, price lock and credit policies in Memory.md.

## Verification register

| Test | Expected result | Status |
|---|---|---|
| Import same snapshot twice | Identical counts and balances | Pending |
| Interrupt import | Previous complete data remains visible | Pending |
| 1,000 kg physical, 100 kg damaged, 500 kg reserved | 400 kg available | Pending |
| Dispatch 300 kg against that reservation | 700 physical, 200 reserved, 400 available | Pending |
| Retry identical dispatch | No additional deduction | Pending |
| Two users request the same last 100 kg | At most one full reservation succeeds | Pending |
| Dealer requests another dealer's invoice | Access denied | Pending |
| Voucher response lost | Reconcile before retry | Pending |

## Update convention

For each completed task, record the date, phase, change, evidence, result and next action. Mark blocked tasks with the missing decision or dependency. Keep planned tests pending until someone has executed them.

## Implementation checklist

| Ticket | Status | Evidence required before completion |
|---|---|---|
| S01 | Ready to start | Clean startup and health tests |
| S02 | Planned | Migration and access isolation tests |
| S03 | Planned | Fixture import and dashboard assertions |
| S04 | Planned | Flutter widget and navigation checks |
| S05 | Planned | Browser tests and sync failure screenshot |
| S06 | Needs office discovery | Reconciled backup-company reports |
| S07 | Needs stock policy | Rebuilt ledger comparison |
| S08 | Needs commercial rules | Concurrent approval results |
| S09 | Planned | Two-trip and retry evidence |
| S10 | Needs accounting review | Unknown posting recovery trace |
| S11 | Planned | Dealer isolation checks |
| S12 | Planned | Restore drill and pilot decision |

### Append one entry per implementation session

- Date and ticket
- Files changed and schema impact
- Commands run and actual results
- Skipped checks and exact reason
- Decision or discrepancy discovered
- Next action and dependencies

No product ticket is complete merely because a specification or test case exists.
