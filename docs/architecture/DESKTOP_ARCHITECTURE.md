# Desktop architecture

Status: implemented in `apps/tauri`. Describes the actual desktop runtime, not a plan.

## Shape

```
Windows desktop process (Tauri 2)
├─ WebView frontend  apps/tauri (Vite + React 19)
│   ├─ reuses the web App Router pages through import.meta.glob
│   └─ bridge.ts: typed window.posDesktop API over Tauri IPC
├─ Rust core  apps/tauri/src-tauri/src/core
│   ├─ commands.rs  POS commands (API proxy, outbox, cache, auth, printing)
│   ├─ monitor.rs   Cloud Sync Center commands (local monitoring API)
│   ├─ db.rs        SQLite open/migrate/backup/outbox
│   ├─ store.rs     inbox, conflicts, checkpoints, workers, health, audit, devices
│   ├─ sync.rs      outbound + inbound engines
│   ├─ cloud.rs     change-feed contract, error taxonomy, backoff
│   ├─ worker.rs    continuous background loop (15 s, cooperative shutdown)
│   ├─ http.rs      gateway client + token refresh
│   ├─ auth.rs      OS credential store (keyring)
│   ├─ hardware.rs  ESC/POS over TCP + cash drawer pulse
│   └─ network.rs   API reachability and internet heuristic
└─ SQLite  %APPDATA%\com.skyview.pos\skyview.sqlite (WAL)
```

The same Rust core also powers the native egui shell
(`src/bin/native.rs`, `skyview-desktop-native`) so both desktop targets share
the database, outbox, worker and credential store.

## Runtime rules

- One process, one window, one integrated backend. No Node.js server at runtime.
- SQLite initializes before the window is usable; the background worker starts
  after the database is open.
- The worker runs every 15 seconds: outbound drain, inbound pull (only with an
  access token), then a health snapshot. `auto_sync=false` in sync settings
  pauses the work without dropping anything.
- Shutdown is cooperative: `WorkerHandle::stop()` is called on
  `RunEvent::ExitRequested`/`Exit`; an in-flight batch completes first.
- The desktop talks to Supabase only through the authenticated API gateway. No
  service-role key, database password or JWT secret exists in the frontend or in
  the packaged app.

## Local API decision

The implementation spec described an Axum `/api/sync/*` server inside the
desktop process. This codebase already has a secure local transport: Tauri IPC
(loopback, capability-scoped, no listening port). Adding a second HTTP server
would duplicate that surface and open a local port for no functional gain, so
the monitoring API is exposed as Tauri commands. The mapping:

| Spec endpoint | Command |
| --- | --- |
| GET /api/sync/overview | `sync_overview` |
| GET /api/sync/health | `sync_health` |
| GET /api/sync/activity | `sync_activity` |
| GET /api/sync/stream | `sync_activity` polling (5 s) + durable attempt log |
| GET /api/sync/pending | `sync_pending` |
| GET /api/sync/stuck | `sync_stuck` |
| GET /api/sync/failed | `sync_failed` |
| GET /api/sync/events/{id} | `sync_event` |
| GET /api/sync/conflicts | `sync_conflicts` |
| POST /api/sync/conflicts/{id}/resolve | `sync_resolve_conflict` |
| GET /api/sync/history | `sync_history` |
| GET /api/sync/compare | `sync_compare` |
| POST /api/sync/reconcile | `sync_reconcile` |
| GET /api/sync/reconcile/{id} | `sync_reconcile_job` |
| POST /api/sync/run | `sync_run` |
| POST /api/sync/retry/{id} | `sync_retry` |
| POST /api/sync/retry-batch | `sync_retry_batch` |
| POST /api/sync/resume | `sync_resume` / `sync_pause` |
| POST /api/sync/reconnect | `sync_reconnect` |
| POST /api/sync/health-check | `sync_health_check` |
| POST /api/sync/integrity-check | `sync_integrity_check` |
| GET/PATCH /api/sync/settings | `sync_settings` / `sync_settings_patch` |

Additional local commands: `sync_backup`, `sync_health_history`, `sync_devices`,
`sync_register_device`, `sync_audit`, `sync_export_diagnostics`.

## Frontend isolation

- The web application is untouched. Desktop-only code lives in `apps/tauri`.
- The Cloud Sync Center is `apps/tauri/src/pages/CloudSyncCenter.tsx`, routed at
  `/cloud-sync` inside the Tauri router and opened from the native
  `Cloud Sync Center` menu entry. It is not part of the web app.
- `syncApi.ts` is the typed boundary; components never call `invoke` directly.

## Security

- Tauri capabilities are least-privilege (`core:default`, opener only).
- CSP restricts connect origins; no remote script is allowed.
- Tokens live in the OS credential store, never in SQLite or localStorage.
- Stored errors are sanitized (`db::sanitize`) before they reach the database,
  logs or the UI.
- Administrative actions write to `sync_audit_logs`.

## Known gaps

- True multi-terminal coordination (a local coordination server, WebSocket
  order routing) is not implemented; see `MULTI_DEVICE_COORDINATION.md`.
- The backend does not yet expose the durable change feed endpoint that the
  inbound engine consumes; inbound transport is verified against a mock server.
- Live activity uses durable polling, not a push WebSocket. The data source is
  the durable attempt log, so no event is lost between refreshes.
