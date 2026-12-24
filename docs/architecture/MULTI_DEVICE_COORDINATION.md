# Multi-device coordination

## Implemented

- **Device registry** (`sync_devices`): stable device id, name, role, branch,
  restaurant, status, registration time, last heartbeat and sync state.
  `sync_register_device` and `sync_devices` expose it to the desktop.
- **Per-device durable sync state**: every terminal has its own SQLite database,
  outbox, inbox and checkpoints, so a terminal can go offline without losing
  work.
- **Server-side idempotency**: outbox events carry idempotency keys, and the
  cloud schema has an `IdempotencyKey` table plus unique constraints (for
  example `Order.clientId`), so the same event cannot create two orders or two
  payments.
- **Processing leases**: only one worker processes a row, including across
  restarts of the same terminal.

## Not implemented

True local multi-terminal coordination is not present:

- No local coordination server or WebSocket order routing between terminals.
- No shared inventory reservation across disconnected terminals.
- No automatic reconciliation of two terminals that both sold the last item
  while offline.

This is a deliberate scope boundary, not a hidden feature. The implementation
spec itself warns that independently disconnected devices cannot maintain
perfect real-time shared inventory consistency.

## Safe operating rules today

- Each terminal keeps its own outbox; the cloud is the convergence point.
- Payments are prevented from duplicating by idempotency keys and unique
  constraints.
- Inventory should be reconciled at the cloud ledger after reconnection; the
  terminal never silently overwrites stock.
- The Cloud Sync Center shows pending, failed and conflicting events per
  terminal so an operator can act before service continues.

## Next step if coordination is required

A local coordination service (Axum + WebSocket on the main terminal) with
explicit inventory ownership rules would be the additive next step. It is not
implemented in this repository, and no claim of verification is made for it.
