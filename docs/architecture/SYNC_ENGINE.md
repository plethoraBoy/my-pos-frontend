# Synchronization engine

One engine (`core/sync.rs`), one outbox, one inbox, driven by the background
worker or an explicit "Sync now". Business operations never wait for it.

## Guarantees

- At-least-once delivery with idempotent processing.
- A local POS transaction and its outbox event commit atomically.
- A cloud failure never rolls back a committed local transaction.
- No event is silently discarded. Financial events cannot be deleted.
- Processing is leased; a crash cannot double-process or lose a row.
- Inbound events are deduplicated by event id and durable sequence.
- Checkpoints advance only after the corresponding work is committed.

## Outbound: SQLite → Supabase

1. `recover_expired_leases()` returns abandoned `processing` rows to `retry`.
   This is crash recovery, not failure.
2. `claim_batch(owner, limit, lease_seconds)` atomically selects due
   `pending`/`retry` rows and marks them `processing` with a lease. A second
   worker cannot claim the same row.
3. Each event is sent through the API gateway with its idempotency key. On 401
   the access token is refreshed once and the request retried.
4. A 2xx response marks the row `synced`, records the attempt and stores a
   truncated server response. A local order is confirmed in the same step.
5. A failure is classified (see below), an attempt row is written, and the row
   becomes `retry`, `failed`, `conflict` or `dead_letter` with a backoff time.

Backoff is exponential with bounded jitter (`cloud::backoff_seconds`), capped at
300 seconds. Defaults: batch 25, lease 120 s, max attempts 10; all configurable
in sync settings.

## Inbound: Supabase → SQLite

The durable source of truth is a cursor-based change feed
(`GET {api}/sync/changes?cursor=&limit=`), consumed by `HttpCloudFeed`:

1. Read `inbound_feed_cursor`.
2. Fetch a page of cloud events.
3. Insert each into `sync_inbox` (`INSERT OR IGNORE`, unique `seq`).
4. Advance the feed cursor only after the page is stored.
5. Apply pending inbox events in sequence order inside one transaction each.

Realtime notifications, when available, are only wake-up signals; a missed
notification is recovered by the durable cursor.

Applying an event compares the local mirror version and pending outbox:

| Condition | Outcome |
| --- | --- |
| no local copy, no pending local change | applied |
| same version | duplicate, marked applied |
| cloud version older than local | conflict recorded, local copy kept |
| local change waiting in outbox | conflict recorded, local copy kept |

The `inbound_cursor` checkpoint advances monotonically with the applied
sequence.

## Error taxonomy

`NETWORK_ERROR`, `CLOUD_UNAVAILABLE`, `AUTHENTICATION_ERROR`,
`AUTHORIZATION_ERROR`, `RLS_POLICY_ERROR`, `SCHEMA_MISMATCH`,
`VALIDATION_ERROR`, `DUPLICATE_EVENT`, `VERSION_CONFLICT`, `DATABASE_ERROR`,
`RATE_LIMIT_ERROR`, `TIMEOUT`, `UNKNOWN_ERROR`.

Transient categories retry with backoff. Validation, authorization, RLS and
schema errors stop for an administrator. A version conflict becomes a terminal
`conflict` row (never retried blindly). Every category carries an operator
guidance string shown in the event inspector.

## Monitoring

`sync_event_attempts` is the durable activity log; `sync_batches` records each
cycle; `sync_worker_status` holds heartbeats; `sync_health_history` keeps bounded
snapshots. The Cloud Sync Center reads these through Tauri commands, so a UI
refresh can never invent data.

## Verification

`cargo test --lib` covers: sync only after server acceptance, retry on 503,
terminal conflict on 409, backoff bounds, inbound cursor advance, replay
deduplication, cursor preservation on failure, conflict recording without
blocking later events, lease recovery and deduplication. The inbound HTTP
transport is tested against a local mock server because the production backend
does not yet expose the change feed.
