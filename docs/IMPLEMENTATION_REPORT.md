# Skyview POS desktop implementation report

Date: 2026-12-06. Scope: Windows desktop (`apps/tauri`), offline-first SQLite +
existing Supabase, bidirectional sync, Cloud Sync Center, packaging.

Status vocabulary: **IMPLEMENTED AND VERIFIED** · **IMPLEMENTED BUT NOT
VERIFIED** · **PARTIALLY IMPLEMENTED** · **NOT IMPLEMENTED** · **BLOCKED BY
EXTERNAL DEPENDENCY**.

## 1. Original architecture audit

Recorded in `docs/architecture/ARCHITECTURE_AUDIT.md`. Two repositories:
`tvsrt-restaurant-pos` (Next.js web, Tauri desktop, shared packages) and
`tvsrt-backend` (Rust/Axum microservices + Supabase, read-only in this
workstream). Next.js 16 App Router, React 19, Zustand + TanStack Query, Tauri 2
shell, SQLite via rusqlite, API gateway on `:8000`.

## 2. Existing Supabase inspection

Read-only inspection through the Supabase MCP on the live project:
71 tables in `public`, 599 columns, 88 foreign keys, 173 indexes, no views,
enums or triggers, migrations 001–008 applied. RLS is enabled on every table.

## 3–5. Table, column, relationship inventory

`docs/architecture/EXISTING_SUPABASE_SCHEMA.md`: per-table columns with actual
PostgreSQL types, primary keys, foreign keys, RLS status, indexes, constraints,
grants and functions.

## 6. RLS and authentication findings

`docs/architecture/SUPABASE_SECURITY_AUDIT.md`:

- RLS enabled on 71/71 tables, **0 policies**.
- `anon` and `authenticated` hold ALL table privileges (including TRUNCATE) on
  all tables; `service_role` bypasses RLS.
- Application auth lives in `public.User` / `RefreshToken` /
  `PasswordResetOtp` (hashed passwords, rotating refresh tokens).
- These are pre-existing facts. The desktop never uses anon/service keys; it
  goes through the authenticated gateway. Fixing the policies is a backend
  owner decision; an additive plan is documented, not applied.

## 7. Reused database objects

`AuditLog` (audit trail), `RegisteredDevice` (device registry shape),
`IdempotencyKey` + unique constraints such as `Order.clientId` (duplicate
prevention), `RefreshToken` (auth rotation). No duplicate tables were created in
Supabase.

## 8. New tables and columns

- Supabase: **none created**. `SUPABASE_MIGRATION_PLAN.md` proposes additive
  change-log/sync tables; they require explicit owner approval and were not
  applied.
- Desktop SQLite: `002_sync.sql` adds `sync_inbox`, `sync_event_attempts`,
  `sync_worker_status`, `sync_checkpoints`, `sync_conflicts`,
  `sync_health_history`, `sync_audit_logs`, `sync_reconciliation_jobs`,
  `sync_devices`, `sync_batches`, `local_entities`, `sync_settings`, plus
  lease/attempt/error columns on the existing `offline_operations` outbox.

## 9. Final architecture

`docs/architecture/DESKTOP_ARCHITECTURE.md`. Tauri 2 shell + Vite React
frontend reusing the web pages; Rust core with SQLite, a 15 s background worker,
outbox/inbox engines and the monitoring command surface; Supabase reached only
through the API gateway. Local monitoring is Tauri IPC (mapping table for the
spec's `/api/sync/*` endpoints is in the doc).

## 10. Implemented functionality

**IMPLEMENTED AND VERIFIED**

- SQLite operational database with versioned migrations, pre-migration backup,
  WAL, integrity check, WAL-safe backup.
- Transactional outbox; business write + outbox row commit atomically.
- Outbound engine: leasing, crash recovery, idempotency keys, retry with
  exponential backoff and jitter, error classification, dead-letter, attempts
  history, batch history.
- Inbound engine: durable change-feed cursor, transactional inbox, dedupe by id
  and sequence, version-aware apply, conflict recording, monotonic checkpoints.
- Continuous background worker with cooperative shutdown.
- Conflict detection and audited resolution (cloud-wins / local-wins) for both
  directions.
- Cloud Sync Center: 10 sections, real data, stale indicators, event inspector
  with retry, queue views, comparison, reconciliation, history, diagnostics,
  settings, export.
- Administrative actions: sync now, retry one/batch, pause/resume, reconnect,
  health check, integrity check + backup, database backup, conflict resolve,
  diagnostics export, device registry.
- Credential security: OS keyring, sanitized errors, audit trail.
- Documentation set (architecture, operations, testing, deployment).

**IMPLEMENTED BUT NOT VERIFIED**

- End-to-end synchronization against the live Supabase-backed gateway. The
  backend has no durable change feed endpoint yet; the inbound HTTP transport is
  verified against a mock server and the outbound engine against mock HTTP
  responses.
- The packaged installer was built but not installed and launched on a clean
  machine in this session.
- Physical receipt/KOT printing (TCP transport tested against a local stub; no
  printer hardware available).

**PARTIALLY IMPLEMENTED**

- Multi-device: device registry and per-terminal durable state exist; a local
  coordination server, shared inventory reservations and cross-terminal order
  routing do not (`MULTI_DEVICE_COORDINATION.md`).

**NOT IMPLEMENTED**

- Durable print queue with duplicate prevention. Printing is direct ESC/POS over
  TCP with the existing transport; a print queue remains future work.
- Automatic three-way merge for customer conflicts.

**BLOCKED BY EXTERNAL DEPENDENCY**

- Realtime push updates and cloud change feed: the backend must expose the
  durable feed (contract documented in `core/cloud.rs`).
- Live cloud verification: no production credentials were used in this
  session.

## 11. SQLite implementation details

`docs/architecture/DATABASE_DESIGN.md`. Database at the Tauri app-data
directory, `PRAGMA user_version` schema version 2, single pooled connection,
WAL, foreign keys, 5 s busy timeout, backup before migration.

## 12. Supabase integration details

The desktop authenticates like the web client (access/refresh tokens in the OS
credential store) and calls the API gateway. No direct Postgres connection, no
service-role key. Local schema mirrors the cloud logical model (UUID → TEXT,
timestamp → RFC 3339 UTC text, JSONB → validated JSON text).

## 13. Outbound synchronization results

Verified by unit tests: synced only after 2xx, retry on 503, terminal conflict
on 409, lease exclusivity and expiry recovery, duplicate payload rejection,
attempt history. Live gateway run not verified (credentials/endpoint).

## 14. Inbound synchronization results

Verified by unit tests and a mock HTTP feed: cursor advance after durable
storage, replay dedupe, cursor preserved on failure, conflict recorded without
blocking later events, older cloud version never overwrites a newer local one.
Live run blocked by the missing backend feed endpoint.

## 15. Offline and recovery test results

Verified: expired lease recovery, reopening a database keeps data, transactional
order + outbox, financial rows cannot be deleted, migration idempotence,
integrity check. Offline POS operation is inherent (SQLite is the only store on
the write path); a full offline billing session was not exercised through the UI
in this session.

## 16. Cloud Sync Center implementation

`apps/tauri/src/pages/CloudSyncCenter.tsx` + `syncApi.ts` +
`src-tauri/src/core/monitor.rs`. Every figure comes from SQLite or a live probe;
refresh every 5 s with overlap guard, marked stale after 20 s. Opened from the
native `Cloud Sync Center` menu at `/cloud-sync`. See
`docs/operations/CLOUD_SYNC_CENTER.md`.

## 17. Security implementation

Least-privilege Tauri capabilities, strict CSP, OS keyring tokens, sanitized
error storage, audit logging, allow-listed settings, no secrets in the bundle,
financial events undeletable. Supabase RLS findings are documented above.

## 18. Multi-device implementation

Device registry + per-terminal durable queues + server idempotency. No local
coordination service. Status: **PARTIALLY IMPLEMENTED**.

## 19. Performance improvements

WAL, busy timeout, indexed queue queries (`status, next_attempt_at`;
`status, lease_expires_at`; entity lookups), bounded pages (max 500), bounded
health history (500 rows), batched outbound claims, incremental comparison
(no full-table scans per refresh), overlap guard on the 5 s monitor refresh.

## 20. Automated test results

- Rust: **37 passed, 0 failed** (`cargo test --lib`).
- Frontend: **7 passed, 0 failed** (`vitest`, 2 files).
- TypeScript: passed. Production Vite build: passed.
- `cargo check --all-targets`: passed with no warnings.

Details in `docs/testing/TEST_REPORT.md`.

## 21. Failed or blocked tests

Live cloud sync, realtime recovery, physical printer, multi-terminal
coordination, clean-machine install. Reasons in `TEST_REPORT.md`.

## 22. Known limitations

- Inbound requires a backend change feed that does not exist yet.
- Activity is durable polling, not a push WebSocket.
- Print queue not implemented.
- Multi-terminal coordination not implemented.
- Reconciliation cannot show cloud record counts without a snapshot endpoint;
  it shows local mirror, pending, failed and conflicts, and says so.
- The supabase RLS/privilege posture is unchanged (backend owner decision).

## 23. Modified files

Desktop: `apps/tauri/src-tauri/{Cargo.toml, Cargo.lock, src/lib.rs,
src/bin/native.rs, src/core/{mod,db,sync,store,cloud,worker,monitor,commands,
network}.rs, migrations/002_sync.sql}`, `apps/tauri/src/{bridge.ts, router.tsx,
syncApi.ts, pages/CloudSyncCenter.tsx}`. Docs under `docs/`. The web app was not
modified; uncommitted web work in the tree is the user's and was left untouched.

## 24. Database migrations

- SQLite: `002_sync.sql` (additive, backup before apply). `PRAGMA user_version`
  = 2.
- Supabase: none applied. Proposal only in `SUPABASE_MIGRATION_PLAN.md`.

## 25. Production build results

- `bun run build:frontend`: passed.
- `cargo check --all-targets`: passed.
- `bun run build` (Tauri release + NSIS): passed; `release` profile built in
  2m36s after dependencies.

## 26. Installer location

`apps/tauri/src-tauri/target/release/bundle/nsis/Skyview POS_1.0.0_x64-setup.exe`
(10.86 MiB). Release executable: `apps/tauri/src-tauri/target/release/skyview-tauri.exe`.

## 27. Installation and upgrade instructions

`docs/operations/INSTALLATION_GUIDE.md` and `UPGRADE_GUIDE.md`: run the NSIS
installer, launch once, SQLite initializes in the app-data directory, the
database is never touched by upgrades, migrations run with an automatic backup.
