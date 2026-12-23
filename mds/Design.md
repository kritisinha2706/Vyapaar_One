# Interface design | SS Associate

## Design principles

Lead with the decision the user needs to make. Place quantity, unit, godown and timestamp together. Use large numbers, strong contrast and at least 48 logical pixels for yard controls. Pair every colour with a label or icon. Offer English and Hindi labels while preserving product codes and dealer names.

| Token | Value | Use |
|---|---|---|
| Ink | #142238 | Main text |
| Surface | #F5F7FA | Page background |
| Primary | #174EA6 | Main action |
| Success | #14633F | Confirmed or paid |
| Warning | #854D0E | Partial or awaiting review |
| Error | #A51D28 | Blocked or failed |

## Owner mobile

Bottom navigation includes Home, Stock, Parties and More. Put company and godown selection above the last successful sync. Show sales, purchases, outstanding and overdue totals. Tap a number to open the matching filtered list. Show approvals only after order management launches.

Stock detail shows the exact variant and source. During the pilot label the value “Tally stock”. After cutover show physical, damaged, reserved and available quantities with a calculation breakdown.

## Godown mobile

Open to assigned loads. Each card shows order number, dealer, material and remaining quantity. Selecting a load opens one form for the vehicle and individual material lines.

1. Enter gross and tare weights or the authorized direct quantity for counted materials.
2. Preview net weight. Allocate a mixed load across individual lines.
3. Attach the kanta parchi and optional loading proof.
4. Review “500 kg ordered · 300 kg this trip · 200 kg remaining”.
5. Confirm once. Display the trip reference after server acknowledgment. Preserve an unsent draft during connection loss.

## Dealer mobile

Home shows assigned prices, recent orders and outstanding balance. Catalogue rows group diameter options under the chosen brand and grade. Keep units beside editable quantities. Separate estimated material cost, freight and taxes. Ask the dealer to review changed rates on repeat orders.

Order detail shows each trip and the outstanding quantity. Label delivery separately from payment. Default to availability labels until exact stock disclosure is approved.

## Office web

Use a sidebar for Overview, Stock, Parties, Orders, Dispatch, Accounts and Sync. Hide unavailable modules. Tables support search, date filters and scoped exports. The sync screen groups failed, pending and uncertain jobs separately. Offer “Verify posting” for uncertain results.

## States to test

- A successful empty list says “No open bills”. A failed request says “Could not load bills”.
- An offline view shows the last complete time in local business time.
- A credit hold explains who can approve it without exposing internal notes to dealers.
- Test Hindi text, large fonts, outdoor readability and a small Android screen with the numeric keyboard open.

## Screen specifications and interactions

### W01 · Office overview and synchronization

Use a persistent company selector, business date, last published cutoff and connection indicator. Desktop has a left navigation area, main results and optional detail drawer. At narrow widths use a full-screen detail route. Browser back restores the previous search and scroll position. Never show a previous company's figures while fetching a newly selected company.

The sync table contains batch key, source cutoff, last attempt, record counts, failed section and status. Select a failed row to see a safe explanation and next action. “Resolve mapping” opens external and local candidates side by side. Preview their unit, branch and stable ID. Require a reviewer to confirm the link. Distinguish “Retry read” from “Verify voucher”. Do not offer a generic retry for an uncertain write.

### M01 · Owner home

Place a persistent “Demo data” badge in fixture mode. Show sales and purchases first, then open bills and overdue amount. Do not add overdue to outstanding. Beneath them show an “Unknown due date” row and stock search. Use ₹1,20,000.00 for the fixture and show the source cutoff as 23 Dec 2026, 10:30 IST. During refresh keep the last complete cards and show a small progress label. If no snapshot exists, replace cards with “Waiting for first import”.

### M02 · Party and ledger

Header contains dealer name, code and cutoff. Tabs separate Open bills, Statement and Orders. Hide unavailable tabs during pilot. Sort oldest due bill first and show “Due today” separately from “Overdue”. Filter chips use Due later/today, 1–30, 31–60, 61+ and Unknown. A bill opens a sheet showing original amount and allocations only when available. Never treat an open balance as the original invoice value.

### M03 · Yard form

| Control | Validation | Recovery |
|---|---|---|
| Vehicle | Trim and preserve the submitted identifier | Focus missing field before weight entry |
| Gross and tare | Same unit, gross greater than tare | Show both values, never auto-swap |
| Mixed load | Allocated weights equal net within approved precision | Show unallocated kg |
| Counted item | Whole bags or sheets unless SKU permits fractions | Preserve input with inline explanation |
| Slip | Upload complete and bound to this job | Retry only the failed attachment |
| Confirm | Latest reservation revision and server connection | Retain draft, refresh remaining quantities on conflict |

Example bilingual actions include “Confirm dispatch / प्रेषण की पुष्टि करें” and “Remaining / शेष”. Validate terminology with yard staff. Keep controls reachable with the keyboard visible. Announce validation errors and success to screen readers. Use explicit labels with icons and allow text scaling.

### M04 · Dealer checkout

Group variants by brand and grade with diameter rows, current unit rate, quantity stepper and direct numeric entry. Changing a unit recomputes the preview using approved conversions. The review screen lists ship-to address, requested date, freight payer, material amount, known charges and unresolved charges. If the server reprices the cart, highlight old and new amounts and require a new confirmation. Receipt shows order reference and “Awaiting approval”, never a delivery promise.

### W02 · Accountant matching desk

Left panel lists verified dispatches with unbilled quantities. Right panel displays voucher candidates with party, date, goods and totals. Show mismatch reasons in words. A partial allocation preserves the unlinked remainder. Disable self-approval. A successful review records the reviewer and timestamp and returns focus to the next exception.
