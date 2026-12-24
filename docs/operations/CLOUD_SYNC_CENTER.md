# Cloud Sync Center

Operating reference for the desktop-only synchronization console.

Source of truth: `apps/tauri/src/pages/CloudSyncCenter.tsx`, `apps/tauri/src/syncApi.ts`,
`apps/tauri/src-tauri/src/core/{monitor,store,db,sync,worker,cloud}.rs`.
This document describes the implemented system. It was written from source in a
read-only pass; no UI run was performed while writing it.

## Where it lives

- Desktop shell only: routed at `/cloud-sync` in `apps/tauri/src/router.tsx`.
- Opened from the native menu entry **Cloud Sync Center** (the menu emits
  `skyview://navigate` with `/cloud-sync`) or by navigating to the route.
- It is not part of the Next.js web application and does not exist there.

## Local API: Tauri IPC instead of an HTTP server

The implementation spec described a local Axum `/api/sync/*` server inside the
desktop process. The shipped design exposes the same surface as Tauri commands
instead (`monitor.rs`). Reasons, as recorded in `docs/architecture/DESKTOP_ARCHITECTURE.md`:

- Tauri IPC is already a local, loopback-only transport between the webview and
  the Rust core. It is capability-scoped by the Tauri capability file and opens
  no listening port.
- A second HTTP server would duplicate that surface and open a local port for no
  functional gain, plus its own authentication problem.
- The Rust core is the only thing that touches SQLite; the page never opens the
  database itself.

Every reading on the page therefore comes from SQLite or a live network probe
through IPC. Nothing is mocked.

## Refresh model and stale data

Constants in `CloudSyncCenter.tsx`: `REFRESH_MS = 5000`, `STALE_MS = 20000`.

- **Overview + health** are refreshed every 5 seconds, on every tab, by the page
  shell (`sync_overview` and `sync_health` in parallel).
- **Live activity** also reloads every 5 seconds while it is open.
- The other tabs load when opened and when their own Refresh button is pressed.
- The header shows `Live · updated <n>s ago` while the last successful core
  refresh is younger than 20 seconds. After 20 seconds without a successful
  refresh it shows `Stale · last updated ...` in warning colour.
- If a refresh fails, the last successful data stays on screen and the error text
  is appended to the header. Stale data is never re-labelled as healthy.
- "Live" means polling, not a push stream. There is no WebSocket in this page.

## The ten sections

| # | Tab | What it shows | Tauri command(s) |
| --- | --- | --- | --- |
| 1 | Overview | Outbox/inbox counters, SQLite health, API reachability, workers, checkpoints, settings | `sync_overview`, `sync_health` |
| 2 | Live activity | Durable attempt log for both directions | `sync_activity` |
| 3 | Pending | Outbox rows waiting or in flight, paginated | `sync_pending`, `sync_event`, `sync_retry` |
| 4 | Stuck | `processing` rows whose lease expired (or is missing) | `sync_stuck`, `sync_retry_batch` |
| 5 | Failed | `failed`, `dead_letter` and `conflict` outbox rows | `sync_failed`, `sync_retry_batch`, `sync_event` |
| 6 | Comparison | Local-vs-cloud view per entity type, reconciliation | `sync_compare`, `sync_reconcile` |
| 7 | Conflicts | Open inbound and outbound conflicts, resolution dialog | `sync_conflicts`, `sync_resolve_conflict` |
| 8 | History | Completed and running sync batches | `sync_history` |
| 9 | Diagnostics | Integrity, backup, diagnostics export, health history, devices, audit trail | `sync_integrity_check`, `sync_backup`, `sync_export_diagnostics`, `sync_health_history`, `sync_devices`, `sync_audit` |
| 10 | Settings | Background sync toggle and allow-listed numeric settings | `sync_settings`, `sync_settings_patch` |

Header actions (always available): `sync_run` (**Sync now**), `sync_reconnect`
(**Reconnect**), `sync_pause` / `sync_resume` (**Pause/Resume**),
`sync_health_check` (**Health check**).

### 1. Overview

- Metric tiles: pending upload, processing, synced events, failed, dead letter,
  conflicts, pending download, failed download, last synced, last activity,
  schema version, cloud auth.
  - "Pending upload" is `pending + retry` outbox rows.
  - "Conflicts" is the count of **open `sync_conflicts` records** (inbound
    conflicts). Outbound 409 rows live in the outbox with status `conflict`;
    they appear in the Conflicts and Failed tabs but are not added to this tile.
  - "Pending/Failed download" are `sync_inbox` rows with status
    `pending` / `failed`.
  - "Schema version" is `PRAGMA user_version` (currently 2) and shows a short
    form of the database path.
  - "Cloud auth" only means an access token is present in the OS credential
    store. It does not prove the token is valid.
- SQLite health card: `PRAGMA integrity_check` result, file size, database path,
  pending outbox, pending inbox, open conflicts.
- "Supabase connection" card (the label is the UI's; the probe targets the
  configured API base, not Supabase directly): internet heuristic, API
  reachable, latency, authentication, endpoint, checked time.
  - API reachable means `GET {apiBase}/health` answered 2xx within 3 seconds
    (`network::reachable`).
  - "Internet" is a heuristic: API reachable, or the API host resolves on port
    443. It distinguishes "no network" from "network but API down".
- Workers table: worker name, status, last heartbeat, processed, failed, last
  error. Rows are `outbound`, `inbound`, or `background` (the last one is written
  as `stopped` on shutdown).
- Checkpoints: applied inbound sequence (`inbound_cursor`) and durable feed
  cursor (`inbound_feed_cursor`), plus the raw settings JSON.

Operational note (code-level, not measured): `sync_health` runs a full
`PRAGMA integrity_check` on each 5-second refresh. On a large database that is
not free; use the Diagnostics tab for a deliberate check if the UI feels heavy.

### 2. Live activity

Attempts from `sync_event_attempts`, newest first, with direction filter
(All / SQLite → Supabase / Supabase → SQLite). Columns: time, direction, entity,
event id, attempt number, status, error category, duration. This is the durable
attempt log, not an in-memory stream; nothing is lost between refreshes.

### 3. Pending

Outbox rows in `pending`, `retry` or `processing`, 50 per page with a total.
Columns: entity, status, attempts, created, last attempt, next retry, error,
actions. **Inspect** opens the event inspector (`sync_event`); **Retry** calls
`sync_retry`.

The inspector shows the event fields, operator guidance derived from the error
category, the payload, the server response and the full attempt history.
Credential-like tokens are stripped before storage, so the inspector never has
them to show. The Retry button is enabled only for `retry`, `failed`,
`dead_letter` and `conflict` rows.

### 4. Stuck

`processing` outbox rows whose `lease_expires_at` is missing or in the past,
oldest attempt first, up to 200. A row is stuck only when its processing lease
expired without a result; old queued work is deliberately not listed.

The real recovery is automatic: `recover_expired_leases` runs at the start of
every outbound cycle and returns expired rows to `retry` (error category
`PROCESS_LEASE_EXPIRED`). The **Retry** control on this tab goes through
`sync_retry`, which accepts only `retry`, `failed`, `dead_letter` or `conflict`
rows, so a row still marked `processing` is rejected until the requeue happens.
"Retry all eligible" does not touch `processing` rows either.

### 5. Failed

Outbox rows in `failed`, `dead_letter` or `conflict`, paginated, with the same
inspector. **Retry all eligible** calls `sync_retry_batch`, which requeues
`retry`, `failed` and `dead_letter` rows (not `conflict`; resolve those from the
Conflicts tab). Per-row Retry does accept a `conflict` row and resends it.

### 6. Comparison

Per entity type: local mirror rows, pending outbound, failed outbound, open
conflicts. It explicitly does **not** show cloud record counts; the returned
field says the backend exposes no snapshot endpoint. **Run reconciliation**
creates an `incremental` job (`sync_reconciliation_jobs`), computes the same
snapshot, stores it on the job and writes an audit entry. The returned job id can
be read with `sync_reconcile_job`, but the page does not currently display job
details.

### 7. Conflicts

Open conflicts from two sources:

- Inbound: rows in `sync_conflicts`, with local and cloud versions and both
  payloads.
- Outbound: outbox rows with status `conflict` (HTTP 409). Cloud version and
  payload are shown as empty because the desktop does not have the cloud record;
  the local payload is the queued event.

The resolve dialog shows both payloads side by side and offers:

- **Keep the cloud copy** (`SERVER_WINS`): for inbound, the cloud payload is
  written into `local_entities`; for outbound, the row is marked `synced`
  without resending.
- **Keep the local copy and resend it** (`LOCAL_WINS`): for outbound, the row is
  requeued to `pending`; for inbound, the resolution is recorded but no resend is
  performed.

Every resolution is stored on the record and written to `sync_audit_logs`
(`conflict.resolve`). The actor defaults to `local-admin` because the command
does not receive a signed-in user identity.

Code-reading caveat, not runtime-verified: the inbound apply path leaves the
inbox row `pending` when it records a conflict. Choosing the cloud copy lets
the event later apply as a duplicate and drain; choosing the local copy does not
change the local mirror, so watch "Pending download" after resolving rather than
assuming the inbox row is gone.

### 8. History

`sync_batches` rows (direction filter): started, completed, direction, attempted,
succeeded, failed, result (`success`, `partial`, `empty`, or `running` when
completed is null).

### 9. Diagnostics

- **Integrity check**: `PRAGMA integrity_check`. If the result is `ok`, a
  WAL-safe backup is written immediately and its path is returned. If not, no
  backup is written and the problem is reported.
- **Backup database**: writes a backup through the SQLite backup API.
- **Export diagnostics**: writes a JSON bundle to
  `<app data dir>\diagnostics\skyview-diagnostics-<timestamp>.json`, containing
  version, schema version, counters, workers, settings, health history,
  activity, failed rows, conflicts, batches and audit entries.
- **Current health** card, **health history** (last 100 shown; the database keeps
  at most 500 snapshots), **registered devices** (read-only; the
  `sync_register_device` command exists but this page has no registration
  control), **audit trail** (last 100 administrative actions).

### 10. Settings

- **Continuous background sync** (`auto_sync`). Off means the background loop
  skips its cycles; queued work is kept. Manual actions such as Sync now still
  run.
- `batch_size` (1–500), `max_attempts` (1–50), `lease_seconds` (30–3600),
  `inbound_limit` (1–1000). The UI enforces those ranges; the Rust command only
  enforces type (boolean for `auto_sync`, integer for the rest) and an allow-list.
- Settings live in the local `sync_settings` table. Business configuration is
  not editable here.

## Status meanings

Outbox (`offline_operations.status`):

| Status | Meaning |
| --- | --- |
| `pending` | Queued, due now. |
| `retry` | An attempt failed transiently; a backoff time is set. |
| `processing` | Leased by a worker. Expired lease = abandoned work. |
| `synced` | The server accepted it (2xx), or a conflict was resolved cloud-wins. |
| `failed` | Permanent category (validation, authorization, RLS, schema) or manual. |
| `conflict` | HTTP 409 version conflict; needs a human decision. |
| `dead_letter` | `max_attempts` reached; no automatic retry. |

Inbox (`sync_inbox.status`): `pending` (stored, not yet applied), `applied`
(applied or an exact duplicate), `failed` (apply error recorded).

Worker (`sync_worker_status.status`): `running` after a cycle heartbeat,
`stopped` written on cooperative shutdown.

Conflict (`sync_conflicts.status` / `resolution`): `open` → `resolved` with
`SERVER_WINS`, `LOCAL_WINS` or `MANUAL`.

Health snapshot fields: `sqliteOk` from `PRAGMA quick_check`, `cloudReachable`
from the API probe, pending out/in, failed, conflicts.

## Administrative actions and their effects

| Action | Command | Effect |
| --- | --- | --- |
| Sync now | `sync_run` | One outbound batch, then one inbound page if a token exists. Leases and records attempts. |
| Retry | `sync_retry` | Requeue one `retry`/`failed`/`dead_letter`/`conflict` row; audited. |
| Retry all eligible | `sync_retry_batch` | Requeue all `retry`/`failed`/`dead_letter` rows; audited. |
| Pause / Resume | `sync_pause` / `sync_resume` | Sets `auto_sync`; audited. |
| Reconnect | `sync_reconnect` | Refreshes the access token if a refresh token exists, probes the API, captures health; audited. |
| Health check | `sync_health_check` | Probes the API, captures a health snapshot, returns history; audited. |
| Integrity check | `sync_integrity_check` | Runs the full check; on success also writes a backup; audited. |
| Backup database | `sync_backup` | SQLite backup API; audited with the path. |
| Run reconciliation | `sync_reconcile` | Creates and completes a reconciliation job from the local snapshot; audited. |
| Export diagnostics | `sync_export_diagnostics` | Writes the JSON bundle; audited. |
| Resolve conflict | `sync_resolve_conflict` | Applies the chosen side as described above; audited. |
| Save settings | `sync_settings_patch` | Writes allow-listed keys; audited. |

Retry does not fix the cause of an error. A validation or authorization failure
will fail again until the underlying record or permission is corrected.

## What is read-only

- Every table, metric, payload, attempt and audit entry is display-only.
- The event inspector is read-only apart from its Retry button.
- There is no delete, edit or clear control on this page. The outbox delete
  commands (`offline_remove`, `offline_clear`) exist elsewhere in the IPC surface,
  and even there `order`, `payment` and `refund` rows are refused by the database
  layer.
- There is no restore action. Restoring a backup is a manual file operation
  documented in `BACKUP_AND_RESTORE.md`.

## Limits (not implemented)

- No push/WebSocket stream; activity is durable polling.
- No cloud record counts; the backend has no snapshot endpoint.
- No automatic three-way merge and no auto-resolution of conflicts.
- No local multi-terminal coordination server.
- The production backend does not yet expose the `/sync/changes` feed the
  inbound engine consumes; inbound transport is verified against a mock server.
- Device registration is an IPC command without a control on this page.
