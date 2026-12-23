# Project memory | Decisions and unknowns

## Context

SS Associate distributes TMT bars, cement, sand, concrete and cement sheets. The project grew from a proposal combining mobile Tally visibility with dealer ordering and yard operations. “Godown” means warehouse. “Kanta parchi” means weighbridge slip. “Udhaar” refers to credit or an unpaid balance.

Magadh TMT is invite-only. Its private screens and approval sequence have not been verified. The proposed dealer flow is original and requires validation with SS Associate staff.

## Working direction

- Keep TallyPrime responsible for posted accounts and stock valuation.
- Begin with a read-only backup-company pilot. Keep data freshness visible when the office PC is offline.
- Prefer one role-based Flutter app and a React office dashboard. The proposed stack remains open to implementation review.
- Support orders entered by staff so dealer adoption does not block operations.
- Start with one business. Preserve company boundaries without building a subscription product.

## Decisions to obtain

| Ask | Question | Why it matters |
|---|---|---|
| Accountant | Which Tally version, companies, godowns and bill references are active? | Determines connector scope and matching keys. |
| Owner and accountant | Which document reduces book stock, challan or invoice? | Prevents double deductions at cutover. |
| Sales lead | When is a rate binding? Who absorbs price changes between trips? | Determines price snapshots and reapproval. |
| Yard supervisor | What weight variance is acceptable and who approves excess? | Determines dispatch validation. |
| Owner | Do freight and taxes count toward credit? Which overdue bills trigger holds? | Determines credit exposure. |
| Dealer and sales lead | Who arranges transport and can the remaining quantity be cancelled? | Determines checkout and cancellation controls. |

## Interview method

Trace one completed order and one partially dispatched order from the initial message to the slip, invoice and receipt. Record document references, who acted, which quantities changed and when. Use sanitized copies for development.

## Decision log format

Record date, decision, responsible person, evidence, affected requirements and any superseded rule. Keep unresolved assumptions clearly marked.

## Evidence and handoff

The input is SS_Associate_Business_App.pdf and the accompanying project discussion. A proposed architecture is a working default for synthetic development. There is no evidence of a connected office PC, signed-off rate rules, verified external APIs or an implemented repository in this pack.

| Policy | Safe behavior until confirmed | Evidence needed |
|---|---|---|
| Price lock | Preview only outside synthetic cases | Owner-approved quote and examples across a rate change |
| Dispatch versus invoice | Simulate ledger movements only | Matched challan, invoice and book stock timeline |
| Excess weight | Block automatic acceptance | Allowed variance, unit, reviewer and dealer consent |
| Damaged material | Quarantine, no automatic write-off | Inspection and disposal procedure |
| Tax and freight | Show unknown components explicitly | Approved calculation and rounding examples |
| Customer messaging | Local preview only | Approved sender, consent, language and budget |
| Pilot rollout | Use synthetic or isolated backup data | Pilot company, release owner and sign-off date |

### Terms that must stay distinct

- “As of” is the source cutoff. “Last attempt” can be newer and unsuccessful.
- “Ordered” is requested quantity. “Reserved” is committed but unshipped quantity. “Delivered” needs evidence after dispatch.
- “Outstanding” includes amounts not yet due. “Overdue” is only the past-due subset.
- “Posted” requires a verified source reference. A submitted request is insufficient.

### Session handoff template

Record ticket, branch and revision if known, implemented behavior, tests executed, deviations, open policy IDs and next independently actionable step. Do not store credentials, raw customer records, office access information or unredacted exports.
