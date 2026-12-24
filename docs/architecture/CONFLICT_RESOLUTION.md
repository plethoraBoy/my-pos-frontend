# Conflict resolution

Generic last-write-wins is never applied to financial or inventory records.

## Detection

A conflict is recorded when:

- Inbound: the cloud version is older than the local mirror version.
- Inbound: a local outbox change for the same entity is still pending,
  retrying or processing, so applying the cloud copy would overwrite unsent
  work.
- Outbound: the cloud rejects an event with HTTP 409 (`VERSION_CONFLICT`); the
  outbox row becomes `conflict`.

Each record stores entity type and id, local and cloud versions, both payloads,
the reason, and timestamps (`sync_conflicts`).

## Resolution workflow

1. The Cloud Sync Center lists open conflicts with both payloads side by side.
2. An administrator chooses:
   - **Keep cloud** (`SERVER_WINS`): the cloud payload is applied to the local
     mirror; an outbound conflict row is marked synced without resending.
   - **Keep local** (`LOCAL_WINS`): the local change is requeued to the outbox
     and sent again.
3. The resolution, actor and timestamp are stored, and an audit entry is
   written (`conflict.resolve`).

Nothing is auto-resolved. A resolved conflict is never silently re-opened; a new
divergence creates a new record.

## Business rules

- **Payments/refunds/orders**: append-only. A conflict never replaces a
  financial record; it requires an explicit adjustment or reversal event.
  External payment operations are never replayed automatically.
- **Inventory**: stock movements are a ledger. Reconciliation compares the
  ledger, not a single stock number.
- **Products/configuration**: version-checked; the cloud copy wins only with an
  authorized decision.
- **Customers**: field-level merging is allowed in a future iteration; today
  the same keep-local/keep-cloud choice applies and is audited.

## Limits

- The desktop has no cloud snapshot endpoint, so it compares versions and
  payloads from the change feed and its local mirror. It cannot display a record
  that was never delivered by the feed.
- Automatic three-way merge is not implemented; resolution is explicit.
