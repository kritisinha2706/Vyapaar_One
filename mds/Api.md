# API behavior

## Synthetic pilot contract

Implement the five operations defined in contracts/pilot.openapi.json. The pilot deliberately has one published day, a small bounded sample and no multi-page exports. All calls require a bearer token and company query parameter. Resolve membership from the verified subject. A requested company is only a selector. A fixture importer is a separate local service identity with no human dashboard access.

| Request | Scope and behavior |
|---|---|
| POST /v1/fixture/batches?company=SS-DEMO | Development importer only. Validate the complete body before publishing. Hide route in all other modes. |
| GET /v1/sync/status?company=SS-DEMO | Owner or accountant. Last attempt and last good batch can differ. |
| GET /v1/dashboard?company=SS-DEMO | Owner or company-wide accountant. Return sales, purchases and bill totals from one snapshot. |
| GET /v1/stock?company=SS-DEMO&yard=A&sku=T12 | Authorized positions only. Exact optional filters. Sort by yard then SKU. |
| GET /v1/parties/D01/open-bills?company=SS-DEMO | Owner or authorized accountant. Order by due date, nulls last, then stable bill key. |

For the fixture, seed company SS-DEMO, yard A, T12 in kg, C50 in bags and dealer D01. Bind external keys explicitly. Use a test clock at 2026-12-23T05:05:00Z and a 900-second test freshness window. Expect this dashboard payload.

```json
{
  "meta": {"company":"SS-DEMO","batch":"DEMO-001","cutoff":"2026-12-23T05:00:00Z","date":"2026-12-23","stale":false,"fixture":true},
  "sales":"180000.00","purchases":"125000.00",
  "outstanding":"120000.00","overdue":"60000.00","unknownDue":"20000.00"
}
```

Age bills against the snapshot business date. A bill due today is current. A missing date contributes to outstanding and unknownDue only. Set stale when current time minus cutoff exceeds the configured threshold. An older snapshot cannot replace a newer one. Reject future cutoffs in the fixture. If no snapshot has been published return 409 NO_SNAPSHOT. Keep the previous data readable after a later failure.

### Error behavior

Return a safe code, user-readable message and requestId. Distinguish 400 INVALID_QUERY, 401 UNAUTHENTICATED, 403 FORBIDDEN, 404 NOT_FOUND for inaccessible records, 409 VERSION_CONFLICT or KEY_REUSED, 422 INVALID_BATCH or UNKNOWN_MAPPING and 503 DEPENDENCY_UNAVAILABLE. Do not expose source credentials or SQL. Return a successful empty list for valid filters without results.

Fixture replay uses company and batch ID plus a digest of canonical validated content. Same ID and content returns the original publication response without moving the pointer. Same ID with different content returns 409. Reject duplicate position or bill keys inside a batch. Enforce matching body and query company.

## Operational commands for later tickets

Use Idempotency-Key for every mutation. Require an expectedVersion for existing aggregate changes. Scope replay to the caller and operation. Return 201 for creation, 200 for a completed transition and 202 for queued work. IDs below represent opaque record keys. Define and review the corresponding schema before enabling each endpoint.

| Command under /v1 | Required inputs | Result or failure |
|---|---|---|
| POST /purchase-orders | supplierId, destinationId, lines with variantId, qty, unit, rate | Draft PO. Invalid conversion fails before storage. |
| POST /purchase-orders/{id}/receipts | supplierDoc, lines with purchaseLineId, accepted, damaged, rejected | Receipt and movements. Reject accidental duplicate supplier document. |
| POST /transfers | from, to, lines | Create transfer. Separate ship and receive commands check remaining quantity. |
| POST /orders | partyId, addressId, requestedDate, channel, quoteVersion, lines | Order draft with server-calculated amounts and price source. |
| POST /orders/{id}/submit | expectedVersion | Submitted or on hold. No stock movement. |
| POST /orders/{id}/approve | expectedVersion, exceptionDecisionId if needed | Reservations and updated credit exposure. Reject insufficient stock. |
| POST /orders/{id}/cancel-remainder | expectedVersion, lineIds, reason | Release unshipped quantity and corresponding exposure only. |
| POST /dispatches | vehicleNo, yardId, proofIds, weights, lines with reservationId, version and quantity | Trip, movements and new line balances. Reject stale reservation. |
| POST /dispatches/{id}/deliveries | expectedVersion, recipientRef, lines with accepted, disputed | Acknowledgment and optional dispute. No automatic stock return. |
| POST /payments | partyId, method, amount, allocations | Pending review with unapplied remainder. |
| POST /posting-jobs/{id}/reconcile | expectedVersion, evidenceRef, decision | Verified, unresolved or approved retry. Preserve all attempts. |

For growing lists add bounded cursor pagination ordered by stable key and bound to the original snapshot and filters. Before an export, recheck authorization and persist the exact filter and cutoff. Authorize again when downloading the result.

## Dealer invitations

- `POST /v1/dealer/invites?company=VYAPAAR-01` (`OWNER` or `ADMIN` only): Creates a pending dealer invite for `partyCode` (and optional `subject`). Returns `201` with `{ invite: { id, companyId, partyCode, subject, status, createdBy, createdAt, expiresAt, revokedAt, token } }`. The raw `token` is returned once and only its SHA-256 hash is stored.
- `POST /v1/dealer/invites/accept` (authenticated user, no existing membership required; importer identity forbidden): Accepts `{ token }` for the authenticated `req.auth.subject`, creates/links the `DEALER` membership and `DEALER_BINDING`, and returns `200` with `{ binding: { companyId, subject, partyCode, active: true } }`.
  - Same-user retry with the same `token` returns `200` idempotently.
  - Errors: `404 NOT_FOUND` (unknown token or restricted to another subject), `410 INVITE_EXPIRED`, `410 INVITE_REVOKED`, `409 INVITE_USED` (already claimed by another user), `409 CONFLICT` (user already bound to a different party), `403 FORBIDDEN` (disabled user, non-dealer membership, or importer).
