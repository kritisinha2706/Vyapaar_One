# Acceptance and failure tests

Use a disposable database and a fixed clock. Build fixtures independently for each case. Capture request IDs, resulting rows and independent expected values. Run parallel requests on separate database connections with a barrier before the contested operation.

## Pilot

| ID | Action | Expected |
|---|---|---|
| T01 | Start without a published batch | 409 NO_SNAPSHOT. Owner sees a waiting state. |
| T02 | Submit fixtures/batch.json once | Two stock rows, three bills, one publication. Dashboard equals Api.md. |
| T03 | Replay identical content after losing the response | Same batch result, no new rows or events. |
| T04 | Change T12 quantity under the same batch key | 409 KEY_REUSED. Original remains visible. |
| T05 | Send a newer batch containing an unknown SKU | 422. Issue recorded, pointer unchanged. |
| T06 | Fail immediately before the snapshot pointer update | No partial publication. Existing readers still see the prior batch. |
| T07 | Advance the test clock by 16 minutes past cutoff | Stale label appears. Monetary values unchanged. |
| T08 | Publish newer batch and then send older distinct batch | Older batch cannot replace current pointer. |
| T09 | Set due dates at 0, 1, 30, 31, 60 and 61 days past due plus null | Current, first, first, second, second, third, unknown respectively. |
| T10 | Request another company's stock and use its key in an import | No data disclosed or changed. |
| T11 | Disable a membership with a previously valid token | Next scoped request fails. Cached data removed after logout. |
| T12 | Compare opening ₹1,000 debit plus ₹600 invoice less ₹300 receipt | Closing debit ₹1,300 in statement and export. |

## Inventory and sales

| ID | Action | Expected |
|---|---|---|
| T13 | Receive 495 of 500 bags with 10 damaged | 485 available, 5 pending. Duplicate receipt has no effect. |
| T14 | Ship 100 sheets, receive 98 including 3 cracked | Destination gains 95 sellable and 3 damaged. Two remain in transit. |
| T15 | Run the seven events from Rules.md | Every intermediate quantity matches. Ledger rebuild equals stored balances. |
| T16 | Two sellers simultaneously reserve the last 100 kg | Exactly one approval succeeds. The other sees a conflict. |
| T17 | Dealer has ₹1,00,000 available. Concurrent orders each cost ₹70,000 | At most one passes without override. |
| T18 | Change a rate after a dealer loads a cart | Revised quote requires review. No old-rate submission. |
| T19 | Enter gross 12,850 kg and tare 8,500 kg. Allocate 4,300 kg | Net 4,350. Resolve 50 kg discrepancy before dispatch. |
| T20 | Two devices confirm the same 300 kg trip | Same key replays original response. Different key with stale version fails. |
| T21 | Approve 500 kg then attempt 512 kg | Hold for explicit excess decision. No negative remainder. |
| T22 | Deliver 290 of 300 kg with 10 disputed | Record dispute. No physical return movement until receipt. |
| T23 | Disconnect mid-upload and restart the device | Resume draft, no stock mutation, revalidate version before confirmation. |

## Accounting, access and recovery

| ID | Action | Expected |
|---|---|---|
| T24 | Fake source accepts voucher then disconnects | Unknown state. Lookup finds one exact match. No second submit. |
| T25 | Lookup finds two candidates or a different amount | Hold for review. Neither auto-confirm nor repost. |
| T26 | Allocate ₹50,000 from a ₹70,000 receipt | ₹20,000 remains unapplied. Concurrent over-allocation fails. |
| T27 | Maker tries to approve own billing request | Denial recorded. No job submitted. |
| T28 | Dealer B requests Dealer A's invoice URL, export and slip | No access to files, counts or private metadata. |
| T29 | Restore into an isolated environment | Match cutoff, movement totals and proof digests. External side effects stay disabled. |
| T30 | Revoke a salesperson's dealer assignment | Previously visible dealer disappears from search, direct reads and exports. |

Do not report these scenarios as passed until executed against the corresponding software. The offline package checker covers only the sample calculations and document consistency.
