# Product requirements | SS Associate

## Problem and outcome

A phone order, a paper weighbridge slip and a Tally invoice may describe the same sale. Staff need to connect those records so they can tell a dealer what remains to ship and the owner what remains to collect.

The first release answers three questions from the owner's phone. What stock did Tally last report? Which bills remain unpaid? When did those figures last match the office computer?

## Pilot scope

Start with one company and one godown on a backup copy. Provide read-only access to the owner and assigned accountant. Exclude voucher posting, automated reminders, dealer access and stock mutations from this release.

| ID | Requirement | Acceptance check |
|---|---|---|
| P1 | Import items, godowns, parties and open bills | Repeating an unchanged import creates no extra records. Unmapped items appear in a review list. |
| P2 | Show sales, purchases and outstanding totals | Match agreed Tally reports for the same company, period and cutoff. Drill into supporting rows. |
| P3 | Search stock by brand, grade, diameter and location | Two sizes of the same brand appear separately with their recorded units. Unknown damage data stays unknown. |
| P4 | Show dealer statements and aging | A partial payment reduces the open bill. A missing due date appears under “Due date unknown”. |
| P5 | Expose data freshness | Disconnecting the PC preserves the last complete snapshot. A failed import never advances its timestamp. |
| P6 | Export a filtered statement | PDF shows party, period, opening balance, transactions, closing balance and data cutoff. Export respects access scope. |

## Operational release

1. **Purchasing.** Office staff issue purchase orders. Godown staff record actual receipts, rejected units and shortages. Of 500 bags ordered and 495 accepted including 10 damaged, record 485 sellable, 10 damaged and 5 outstanding.
2. **Order entry.** A salesperson records a phone order or an invited dealer submits one. Capture source, dealer, location, requested date, variant, quantity, unit and agreed rate. Retain rate history.
3. **Approval.** Check stock and credit again on approval. Show the owner the projected excess and record the reason for any override. Rejecting an order leaves no reservation.
4. **Dispatch.** Record weighed quantity, vehicle, operator and slip per trip. Show the remaining quantity per line. Delivery confirmation records a separate event.
5. **Accounting.** An accountant reviews linked dispatches and prepares a voucher. Only a verified posting changes the displayed posting state. Unmatched entries require review.
6. **Dealer access.** Invited dealers see only their own rates, orders, invoices and balances. Repeat order creates a draft and refreshes rates before submission.

## How to measure value

During the pilot, record mismatched balances and time spent answering stock inquiries. After dispatch rollout, count unresolved partial orders and duplicate postings weekly. Establish a baseline before claiming improvements. Resolve every unexplained reconciliation difference before enabling writes.

## Deferred scope

GPS, loyalty, AI forecasting, direct weighbridge hardware, multi-business subscriptions and automated statutory filing need separate evaluation.

## Detailed user journeys and acceptance criteria

### V01 · Owner checks the business before opening

Default to the configured business date in Asia/Kolkata. Restore the previously selected authorized company. With multiple companies and no preference require a selection. Show today's posted sales and purchases, outstanding as of the last cutoff, an overdue subset, branch coverage and last sync. A date filter changes period activity. Balances remain explicitly labeled with the snapshot date. A missing report cannot produce a zero-value card. Never aggregate kg, pieces and bags into one headline quantity.

Select sales to see included documents, date, counterparty, source number, amount and posting state when verified document data is available. The fixture cut supports aggregate sales only. Disable document drill-down with a reason until S06. Include cancelled and reversed samples in report comparisons. The accountant must approve the exact source report filters and treatment of returns before release.

### V02 · Accountant follows up with a dealer

Search by business name or dealer code. Select the correct ledger when names collide. Show invoice reference, original date, due date, amount outstanding and overdue days. Keep unknown due dates separate. Present unapplied receipts separately from open invoices until allocation is verified. Compare ledger closing balance and bill summary with distinct source reports. Explain differences rather than silently distributing advances.

Select a period for the statement. Preview opening balance, debit, credit, running balance and closing balance. Confirm party, number and message before sharing. A user can cancel before handing off to a messaging app. A handoff does not establish delivery. Automated messages require separate enrollment, template, budget and opt-out decisions.

### O01 · Receive a split purchase

Buyer creates a PO with supplier, destination, expected date, lines, costs and terms. Receiver finds the PO and records delivery document, receipt date, accepted quantity, damage included in accepted quantity, rejected-at-gate quantity and proof per line. Reject damage above accepted. Require approval for over-receipt. A second receipt covers only the outstanding quantity. A supplier return references the receipt and its condition bucket. Closing a short PO requires a reason. Never erase previous receipts.

### O02 · Move, count and correct stock

A transfer identifies source, destination and variant. Source dispatch creates in-transit stock. Destination receipt consumes only what arrived. For 100 sheets shipped and 98 received, keep two in transit pending investigation. Cracked sheets accepted at destination enter damaged stock. A stock count captures a movement cutoff. If movements occur before approval, recompute expected quantity at the count cutoff or require recount. A second authorized person approves the difference with evidence.

### O03 · Sell from the office before dealer rollout

Staff choose a dealer, shipping address, transport payer, requested date and products. Preview pricing source, validity, unit, quantity, estimated freight and unresolved charges. A price change between preview and submission requires review. Submission records the actor and customer separately. Approval binds a version of the quote. Editing quantity, price, delivery godown or customer after approval requires a new review and atomic reservation adjustment. Preserve prior versions.

A credit exception grants permission for one order revision and amount. It expires on material changes. A credit approval does not authorize a stock deficit. If insufficient, show unallocated quantities and offer revision. Do not silently split a line among godowns.

### O04 · Fulfill an order in two vehicles

A 500 kg line is approved from Yard A. Driver one takes 300 kg. Display 300 dispatched and 200 pending even if the first trip has not reached the customer. A delivery confirmation can mark 290 received and 10 disputed. A dispute creates an exception. Only a verified physical return increases stock. The second trip may take the remaining 200 kg. Alternatively, an authorized cancellation releases just those 200 kg. Preserve the original 500 kg commitment in history.

### O05 · Billing and collections

The accountant selects eligible quantities by dispatch line under the approved billing policy. Show already linked quantities and forbid over-allocation. A second reviewer checks party, units, totals and supporting references before submission. Preserve submitted payloads. A mismatched manual Tally voucher enters review. A ₹70,000 receipt against ₹50,000 of eligible invoices leaves ₹20,000 unapplied until explicitly assigned. Reversals reference their original allocations.

### D01 · Dealer self-service

Staff invite an existing ledger-linked customer. Verify the intended contact and membership before revealing any pricing. Support revocation and contact replacement. A suspended account loses access on the next request. A sales officer may select only assigned dealers. A repeated order copies product choices and quantities, then revalidates rates, eligibility, availability and address. Exclude unavailable products visibly and require confirmation before submitting the revised cart.

### Reporting and rollout acceptance

| Report | Primary question | Required grouping or filter |
|---|---|---|
| Stock movement | Why did the balance change? | Godown, variant, movement, date, actor and reference |
| Pending loads | What can the yard ship now? | Assigned yard, promised date and remaining quantity |
| Collections | Who needs follow-up? | Dealer, due date, aging group and assigned officer |
| Supplier variance | Which receipt was short? | Supplier, purchase order, received and rejected units |
| Sync exceptions | What differs from the books? | Company, batch, object type and reason |
| P&L and Day Book | What did the accountant post? | Verified source report, period and company |

Pilot sign-off requires reconciled samples, scope tests and visible stale data handling. P&L, Day Book, Excel exports and reminders are follow-on reporting work. Do not derive profit from sales minus purchases without verified valuation and expense data.
