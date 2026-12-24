# Architecture audit — Skyview POS desktop

Status: Phase 1 audit, read-only, 2026-12-06. No runtime code was changed before this document.

Repositories inspected:

- `tvsrt-restaurant-pos` — Next.js web, Tauri desktop/mobile shell, shared packages. Branch `main`.
- `tvsrt-backend` — Rust/Axum microservices + Supabase PostgreSQL. Read-only in this
  workstream (owned by another session, per `AGENTS.md`); changes must go through the API
  contract.

## 1. Frontend

| Item | Actual state |
| --- | --- |
| Framework | Next.js 16.4.6, App Router, Turbopack; React 19.3.0 |
| Desktop frontend | `apps/tauri` Vite + React bundle that reuses the web `page.tsx` tree through `import.meta.glob` (`apps/tauri/src/router.tsx`) |
| State | Zustand stores (cart, auth, navigation, theme, theme builder, POS layout) + TanStack Query 5 |
| API client | `apps/web/src/lib/api.ts` (axios, `/api` base) and the unused-but-complete `packages/api-client` |
| Auth | JWT access/refresh in localStorage on web; OS credential store (`keyring`) on desktop |
| Realtime | Socket.IO singleton against the backend gateway |
| Existing sync UI | `apps/web/src/components/common/SyncStatus.tsx` (web IndexedDB queue only) |
| Cloud Sync Center | Does not exist |

Uncommitted web work exists on `main` (POS redesign files, `kot.ts`, `components/ui/`).
It is user work and must not be touched or reverted.

## 2. Desktop

| Item | Actual state |
| --- | --- |
| Shell | Tauri 2 (`apps/tauri/src-tauri`), capability set `core:default` + opener only |
| Second desktop target | `src/bin/native.rs` is a native egui/eframe POS shell sharing the same SQLite core |
| Rust core | `core/{db,sync,http,auth,hardware,network,device,commands,logging}.rs` |
| Local database | SQLite (rusqlite, WAL) at the OS app-data directory, one migration `001_offline.sql` |
| Local backend | None. The app calls the external Axum gateway over HTTP |
| Sync | Outbound-only drain of `offline_operations`; no inbox, no leases, no attempts table, no checkpoints, no conflict records |
| Printing | LAN ESC/POS over TCP + cash drawer pulse; no durable print queue |
| Packaging | NSIS target configured; previous installer was produced per `docs/tauri-migration/MIGRATION_REPORT.md` |

## 3. Backend (read-only here)

- One API gateway (`:8000`) in front of 12 Axum services (`:8001`–`:8012`), PostgreSQL/Supabase via SQLx.
- JWT auth middleware, per-service `/health` and `/ready`.
- No synchronization endpoints exist (no change feed, no outbox/inbox API). Grep of
  `services/**/*.rs` for sync/outbox/inbox/changes/delta returns only unrelated `Arc`/`sync`
  imports and normal CRUD handlers.
- Therefore a bidirectional cloud feed contract is missing and cannot be added from this
  repository. The desktop implementation must define the contract it consumes and be
  verifiable against a mock server until the backend provides it.

## 4. Databases

| Item | Actual state |
| --- | --- |
| Local | SQLite: `app_state`, `offline_operations` (unique idempotency key + payload hash), `local_orders` |
| Cloud | Supabase PostgreSQL, schema owned by `tvsrt-backend/migrations` (001–008 applied in production) |
| Local schema versioning | None (`CREATE TABLE IF NOT EXISTS` only), no backup-before-migration |
| UUID strategy | UUID v4 strings for operations and local orders |
| RLS | Backend/Supabase side; no desktop role |
| Credentials in environment | None available in this session (`DATABASE_URL`, `SUPABASE_*`, `JWT_SECRET` all absent) |

## 5. Business modules already present

The web app bundles 40 page routes (POS, orders, kitchen, tables, inventory, customers,
reservations, staff, branches, shifts, stations, discounts, taxes, waste, purchase orders,
refunds, reports, audit, settings, theme designer, …) and the backend exposes matching CRUD
services. The desktop shell reuses all of them. Nothing needs to be rewritten to add sync.

## 6. Reusable modules (do not duplicate)

- `Database` + `offline_operations` outbox (already transactional with order creation).
- `SyncEngine::run_once` outbound drain, `http::perform` + `refresh_access`.
- `Secrets` (OS keyring), `hardware` ESC/POS transport, `logging`.
- Shared UI package, tokens, `@restaurant-pos/hardware` receipt builders.
- `docs/tauri-migration` decisions: no Node server inside the desktop app, static frontend.

## 7. Missing functionality (this workstream)

1. Sync schema: inbox, attempts, worker status, checkpoints, conflicts, health history,
   audit, reconciliation jobs, devices, batches; outbox leases/attempt columns.
2. Schema versioning + backup-before-migration + integrity checks.
3. Inbound engine and durable cloud cursor; realtime as wake-up only.
4. Lease-based crash recovery, error classification, dead-letter handling.
5. Local Axum monitoring API (`/api/sync/*`) with local authentication.
6. Cloud Sync Center page with real data.
7. Conflict records and business-aware resolution workflow.
8. Durable print queue.
9. Multi-device registration/heartbeat; true multi-terminal coordination is not present.
10. Automated tests for the above and documentation.

## 8. Security issues found

- Local API does not exist yet; when added it must bind loopback and require a token.
- CSP already restricts connect origins; the monitoring origin must be added explicitly.
- No service-role key is present in the desktop bundle (verified by reading `tauri.conf.json`,
  `bridge.ts`, and the Rust core). Keep it that way.
- The outbox payload is stored unencrypted in SQLite; it contains business records, not
  credentials. Tokens stay in the OS keyring (verified in `auth.rs`).

## 9. Performance issues

- Single SQLite connection behind a `Mutex`; acceptable at POS write rates, but long
  transactions must be avoided.
- Frontend bundle is one 2.5 MB chunk (documented in the migration report).
- Monitoring must use indexed queries and bounded pages; no full-table scans per refresh.

## 10. Migration risks

- Users already have `skyview.sqlite` with data: migrations must be additive and must back up
  the file before changing `user_version`.
- `offline_operations` is the durable outbox; renaming or replacing it would lose pending
  transactions. Extend it instead.
- Tauri build artifacts were cleaned from this checkout; a full release build is expensive.
- NSIS bundling previously needed manually downloaded helper archives.

## 11. Proposed implementation structure

```
apps/tauri/src-tauri/
  migrations/001_offline.sql      (unchanged, already applied)
  migrations/002_sync.sql         (additive)
  src/core/db.rs                  schema versioning, backup, outbox/inbox/conflict queries
  src/core/sync.rs                outbound + inbound engines, error classification
  src/core/cloud.rs               cloud feed contract (HTTP) + trait for tests
  src/core/monitor.rs             Axum router, local token auth, rate limit
  src/core/worker.rs              background loop, heartbeat, graceful shutdown
apps/tauri/src/pages/CloudSyncCenter.tsx   desktop-only page
apps/tauri/src/syncApi.ts                  typed monitoring client
```

## 12. Files that must remain untouched

- Everything under `tvsrt-backend/` (read-only workstream).
- `apps/web/**` including the uncommitted POS redesign work.
- `apps/mobile/**`, `apps/desktop/**` (Electron reference), `packages/**` unless a shared
  contract genuinely needs it.
- `DESIGN.md`, `AGENTS.md`, lockfiles, existing migrations 001–008 in the backend.

## 13. Environment limits found

- No Supabase/Postgres/JWT credentials in this session → live cloud verification is blocked.
- The backend has no sync feed → inbound transport is verified against a mock server.
- Rust 1.100.1, Bun 1.4.5, Node 24.22.1 are installed.
