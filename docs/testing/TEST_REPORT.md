# Test report

Date: 2026-12-06. Commands were run in this repository; results below are the
actual output, not expectations.

## Executed and passed

| Suite | Command | Result |
| --- | --- | --- |
| Rust unit tests | `cargo test --lib --manifest-path src-tauri/Cargo.toml` | **37 passed, 0 failed** |
| Rust all-target check | `cargo check --all-targets --manifest-path src-tauri/Cargo.toml` | passed, no warnings |
| Frontend tests | `bun run test` (apps/tauri) | **7 passed, 0 failed** (2 files) |
| TypeScript | `bun run typecheck` (apps/tauri) | passed (`tsc --noEmit`) |
| Production frontend build | `bun run build:frontend` (apps/tauri) | passed, static assets in `dist/` |

## Rust coverage (37 tests)

Database and outbox: schema migration and integrity, reopen keeps data,
transactional order + outbox, duplicate payload rejection, idempotency keys,
leased claims are exclusive, expired leases are recovered (not failed), failed
attempts record history and retry time, financial events cannot be deleted,
credential sanitization.

Sync engine: an operation is synced only after a 2xx, 503 schedules a retry and
keeps the event, 409 is terminal (conflict), backoff bounds, inbound applies and
advances the cursor, replay is deduplicated by sequence, failure keeps the
cursor, a conflict does not block later events.

Inbox and conflicts: dedupe by sequence, newer cloud version applied, older
cloud version becomes a conflict (no overwrite), pending local change blocks a
cloud overwrite, duplicate event applied once, server-wins resolution applies
the cloud payload, worker heartbeat upsert, health snapshot, event detail
redaction, comparison snapshot, last-synced timestamp.

Transport: ESC/POS bytes reach a local printer stub, unreachable probe reports
failure honestly, HTTP URL prefix handling, change-feed HTTP page parsing and
error classification against a mock server.

## Executed and failed (fixed during the session)

- Initial build errors from incomplete prior work (private `conn` field, missing
  rusqlite `backup` feature, unregistered modules) were fixed; the suite above
  is the result after the fixes.
- `sanitize_removes_tokens` initially failed because the token following
  `Bearer` was not redacted; the sanitizer now redacts the credential that
  follows an authorization marker.

## Not executed (blocked or out of scope)

| Item | Why |
| --- | --- |
| Live bidirectional cloud sync | The backend has no durable change feed endpoint yet; the inbound engine is verified against a mock feed server. No cloud credentials were used in this session. |
| Realtime notification recovery | No Realtime subscription exists in the desktop; the durable cursor is the recovery mechanism. |
| Physical receipt/KOT printer | No printer hardware in this environment; the TCP transport is tested against a local stub. |
| Multi-terminal coordination | Not implemented (see `MULTI_DEVICE_COORDINATION.md`). |
| Android / iOS builds | Out of scope for the Windows desktop deliverable. |
| Supabase destructive migrations | Prohibited; the migration plan is documentation only. |

## Implemented but not verified end-to-end

- Cloud Sync Center UI against a packaged build (typechecked and bundled, but
  the release installer run is reported separately).
- Printer failover and durable print queue (not implemented).

## Installer

`bun run build` completed in this environment: the release profile built and
NSIS produced `apps/tauri/src-tauri/target/release/bundle/nsis/Skyview POS_1.0.0_x64-setup.exe`
(10.86 MiB). The installer was **not installed and launched on a clean machine**
in this session; that remains unverified.
