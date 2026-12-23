# Business and engineering rules

These are proposed implementation constraints. Confirm unresolved commercial policies in Memory.md before enabling the affected operation.

## Inventory

1. Track each variant in a defined base unit. Keep the original quantity, unit and conversion used. Use decimal arithmetic for quantities and monetary amounts.
2. Available = physical − damaged − active reservations. This assumes damaged units are still physically present. A later disposal removes both the physical and damaged quantities.
3. Incoming orders add no stock until receipt. A transfer moves through an in-transit state and cannot appear in both godowns at once.
4. Keep weight and volume separate unless an approved conversion exists. Never assume one bundle weight for all TMT sizes.
5. Flag a shortage if damage affects reserved stock. Block additional allocations until the shortage is resolved.

## Orders and dispatch

- Approval reserves material. Physical dispatch consumes the corresponding reservation and reduces physical stock once. A matched invoice cannot deduct it again.
- Remaining quantity = approved quantity − confirmed dispatches − authorized cancellations. Preserve the original order and every adjustment.
- Require explicit review for an excess load until a tolerance policy is approved. Reject negative net weight and inconsistent mixed-load totals.
- Track fulfillment, delivery, posting and payment independently. A paid order can still await dispatch.
- After confirmation, correct a mistake with a linked reversal or adjustment carrying a reason and actor.

## Credit and pricing

Count open receivables and committed unbilled amounts once. When a commitment is invoiced, replace its billed portion with the corresponding receivable. If data is stale, route credit-sensitive decisions for review. Retain the approved rate, unit and effective time on each line.

## Access and development

- Derive permitted companies, godowns and dealer accounts from authenticated membership. Check scope on every read, write, export and attachment request.
- Keep credentials and identifiable customer records out of source control, logs and test fixtures.
- Use private attachments and expiring access links. Record sensitive changes with actor, time, reason and reference.
- Validate input on the server. Apply dependent writes in a database transaction. Make retries safe through stable request identifiers.
- Keep live posting disabled during development. Test changes with a backup company. Verify restore procedures before rollout.
- Include success, denial, retry and failure tests with each affected workflow. Update progress.md with actual results.

## Worked invariants

| Event | Physical kg | Damaged kg | Reserved kg | Available kg |
|---|---:|---:|---:|---:|
| Opening | 1,000 | 0 | 0 | 1,000 |
| Identify damaged bars | 1,000 | 100 | 0 | 900 |
| Approve 500 | 1,000 | 100 | 500 | 400 |
| Ship 300 | 700 | 100 | 200 | 400 |
| Match invoice for 300 | 700 | 100 | 200 | 400 |
| Cancel the last 200 | 700 | 100 | 0 | 600 |
| Dispose of damaged 100 | 600 | 0 | 0 | 600 |

When raw availability is negative, show the exact shortage internally, advertise zero allocatable units to new customers and require a supervisor to resolve affected commitments. Disposal of previously classified damage cannot reduce available stock again.

## Material-specific constraints

- TMT is identified by brand, grade, diameter and length. Preserve estimated piece weight separately from actual scale quantity. A piece estimate alone cannot settle a weight-based bill.
- Cement receipts keep brand, grade, batch and declared bag mass. An unopened bag is a counted unit. Use a 50 kg conversion only for a variant explicitly configured that way.
- Sand weight and CFT require a recorded conversion basis agreed for that material. No default density.
- Track RMC in cubic metres by grade and delivery. Keep aggregates separate. Do not represent an unfulfilled ready-mix order as damage.
- Sheets use size, thickness and integer pieces. Broken units cannot return to sellable stock without inspection.

## Lifecycle boundaries

| Entity | Allowed forward transitions | Exception |
|---|---|---|
| Order | Draft → submitted → approved → partial → dispatched | Full single trip may skip partial. Holds require release. Close cancelled remainder separately. |
| Trip | Draft → confirmed → delivered | Delivery dispute stays open until resolved. Void only before confirmation. |
| Posting | Prepared → reviewed → submitted → confirmed | Unknown requires reconciliation. Rejected correction requires a new revision. |
| Payment | Recorded → verified → allocated | Partial allocation leaves an unapplied amount. Reverse by compensating entry. |
| Batch | Staged → validated → published | Rejected batches never become current. |

Maintain separate state for each entity. A customer payment before loading does not release inventory. Billing before dispatch, if approved, must link later fulfillment without another stock issue.

## Exposure example

Limit ₹5,00,000. Posted outstanding ₹3,50,000. Approved unbilled ₹50,000. New commitment ₹1,50,000. Projected exposure ₹5,50,000 requires a ₹50,000 exception. When ₹30,000 of the older commitment posts, the comparable state is ₹3,80,000 outstanding and ₹20,000 unbilled. The total is unchanged. Reconcile both changes at the same cutoff. If the imported invoice cannot be matched, hold the decision for review.

## Permission checks

Owner reviews credit and commercial exceptions. Accountant prepares financial entries. A different authorized reviewer confirms posting. Yard staff may record quantities only in assigned locations and cannot read margin fields. Sales staff act within assigned dealer scope. Admin can manage memberships but cannot self-grant owner access. Dealers never choose their party ID as proof of identity. Test exports, attachments, counts and notifications under the same constraints as detail endpoints.
