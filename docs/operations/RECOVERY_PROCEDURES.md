# Recovery procedures

Field recovery guide for the Skyview POS desktop app. Every procedure assumes
the Cloud Sync Center (`/cloud-sync`) is the primary diagnostic surface and that
the local SQLite outbox is the durable record of everything the POS sold.

Derived from `apps/tauri/src-tauri/src/core/{db,store,sync,cloud,worker,monitor}.rs`,
the migrations, and `docs/architecture/SYNC_ENGINE.md`. No procedure below was
executed in this documentation pass; statements about behavior come from the
source and from tests recorded in `docs/`.

## Ground rules

1. **Never delete financial events.** `order`, `payment` and `refund` outbox rows
   cannot be deleted by the application (`Database::remove` refuses them). Do not
   delete them with an external SQLite tool either.
2. **Never replay payments blindly.** Outbox events keep their idempotency key
   across retries, and `Order.clientId` is unique on the cloud, but
   `docs/architecture/SCHEMA_COMPATIBILITY.md` reports that Payment has no
   idempotency column and no unique index on its reference. A re-sent payment can
   therefore duplicate a payment row. Confirm the cloud state before retrying or
   resolving a payment event, and never copy payment payloads into new rows or
   re-enter the payment in the UI to "fix" a queue entry.
3. **Export diagnostics before changing anything**: Cloud Sync Center →
   Diagnostics → Export diagnostics. The JSON bundle is written to
   `%APPDATA%\com.skyview.pos\diagnostics\`.
4. **Keep a copy before you repair.** Archive `skyview.sqlite` together with its
   `-wal` and `-shm` files; together they are the live database.
5. Prefer the documented actions (Sync now, Retry, Reconnect, integrity check,
   backup) over editing the database.

Useful locations:

```
%APPDATA%\com.skyview.pos\skyview.sqlite          database (+ -wal, -shm)
%APPDATA%\com.skyview.pos\skyview.backup-*.sqlite backups
%APPDATA%\com.skyview.pos\diagnostics\            exported bundles
%LOCALAPPDATA%\com.skyview.pos\logs\skyview-pos.log
```

## 1. Offline mode

**Symptom:** Sales continue locally; header shows the API unreachable; outbox
"Pending upload" grows; attempts show `NETWORK_ERROR` or `CLOUD_UNAVAILABLE`.

**Diagnosis:** Overview → Supabase connection card. `internetAvailable` false
means no route/DNS; `apiReachable` false with internet true means the gateway is
down or the address is wrong. Outbox rows in `retry` confirm the events are
queued, not lost.

**Safe steps:**
1. Keep taking orders. Local order + outbox row commit in one transaction
   (`enqueue_order`), so a crash cannot separate them.
2. Do not stop the app to "reset" the connection.
3. The background worker runs every 15 seconds; failed events are retried when
   their backoff time is due (exponential, capped at 5 minutes). The renderer
   also triggers a sync on the browser `online` event and on enqueue.
4. When the network returns, press **Sync now** once to skip the backoff wait.
5. Confirm pending counts fall and new `success` rows appear in Live activity.

**Do not:** clear offline data, remove events, uninstall/reinstall, or restore an
older database just because the app is offline. Reinstalling does not remove the
queue but restoring an old backup does lose sales made after it.

## 2. Network restoration

**Symptom:** The API was unreachable and is now reachable again, but rows still
sit in `retry`, or authentication errors appear.

**Diagnosis:** Press **Reconnect** (it refreshes the token if a refresh token
exists, probes `GET {apiBase}/health`, and records a health snapshot) or
**Health check**. Check `next_attempt_at` on retry rows: backoff may still be
pending.

**Safe steps:**
1. Reconnect, then Sync now.
2. If attempts show `AUTHENTICATION_ERROR`, follow section 7.
3. If attempts show `TIMEOUT`, retry: timeouts are transient.
4. Watch Live activity for `success` entries and confirm "Pending upload" drops.

**Do not:** repeatedly hammer Sync now in parallel with a running batch. Leases
and idempotency keys protect against double effects, but overlapping runs make
diagnosis harder.

## 3. Expired processing leases

**Symptom:** Stuck tab lists rows; status `processing`; attempt errors include
`PROCESS_LEASE_EXPIRED` after recovery.

**Diagnosis:** A `processing` row with `lease_expires_at` in the past (or missing)
means a worker claimed it and never recorded a result, typically because the
process died or a request hung. Default lease is 120 seconds
(`lease_seconds`, configurable 30–3600 in Settings).

**Safe steps:**
1. Wait one worker cycle. `recover_expired_leases` runs at the start of every
   outbound cycle and returns expired rows to `retry` with the lease cleared.
2. Press Sync now to force a cycle.
3. The row is then processed normally, under the same idempotency key.
4. If a row is `processing` with a NULL lease, automatic recovery does not match
   it (the query requires an expired non-null lease). Export diagnostics and
   escalate; do not hand-edit the lease columns.

**Do not:** set `status` or `lease_expires_at` by hand, and do not delete the row.
The lease exists so a crashed worker's work is retried, not lost.

## 4. Crash during sync

**Symptom:** App closed or killed mid-batch; on restart some rows are
`processing`, some attempts are missing, or an order shows locally but not in
the cloud.

**Diagnosis:** SQLite runs in WAL mode; committed transactions survive. Leased
rows are recovered by section 3. Inbound events are deduplicated by event id and
sequence, and the feed cursor only advances after a page is stored.

**Safe steps:**
1. Restart the app normally.
2. Open Cloud Sync Center → Stuck and Pending.
3. Wait for lease expiry, then Sync now.
4. Check Live activity for the event: a `success` attempt means the server
   accepted it. If an order was sent twice, the idempotency key and
   `Order.clientId` unique constraint on the cloud prevent a duplicate order.
5. Check Conflicts for any 409 that resulted.

**Do not:** restore a backup over a database that merely has leased rows, and do
not re-create the order in the UI. The outbox copy is the same transaction; let
the queue retry it.

## 5. Failed and dead-letter events

**Symptom:** Failed tab has `failed` or `dead_letter` rows; "Retry all eligible"
does not empty the tab.

**Diagnosis:** Open Inspect. The error category drives the meaning
(`cloud.rs::ErrorCategory`):

| Category | Handling |
| --- | --- |
| `VALIDATION_ERROR` | Terminal until the record is corrected. |
| `AUTHORIZATION_ERROR`, `RLS_POLICY_ERROR` | Terminal until roles/branch/restaurant permissions are fixed. |
| `SCHEMA_MISMATCH` | Terminal until app and cloud migrations match. |
| `VERSION_CONFLICT` | Terminal `conflict`; resolve in the Conflicts tab. |
| `NETWORK_ERROR`, `CLOUD_UNAVAILABLE`, `TIMEOUT`, `RATE_LIMIT_ERROR` | Transient; retried automatically. |
| `AUTHENTICATION_ERROR` | Refresh or sign in, then retry. |
| `DATABASE_ERROR` | Check local integrity, then retry. |
| `UNKNOWN_ERROR` | Read the detail and server response. |

`dead_letter` means `max_attempts` (default 10) was reached. Retry resets the row
to `pending`; it does not change why it failed.

**Safe steps:**
1. Inspect the event and read the guidance line.
2. Fix the cause first (permission, schema version, record data, auth).
3. Retry the row, or "Retry all eligible" after a systemic fix.
4. Watch the attempt history for a new outcome.

**Do not:** mark rows as synced by hand, delete them, or retry a validation error
without a fix; it will fail the same way. Conflicts are not included in the batch
retry by design.

## 6. Conflicts

**Symptom:** Conflicts tab non-empty; outbound rows with status `conflict`; open
rows in `sync_conflicts`.

**Diagnosis:** Three causes, recorded with versions and payloads:
- inbound cloud version is older than the local mirror,
- a local change for the same entity is still pending in the outbox,
- the cloud rejected an outbound event with HTTP 409.

**Safe steps:**
1. Open Resolve and read both payloads.
2. For an inbound conflict: choose **Keep the cloud copy** if the cloud is
   authoritative; choose **Keep the local copy** only if the local version is
   known-good.
3. For an outbound conflict (source `outbound`): **Keep the cloud copy** marks
   the row synced without resending; **Keep the local copy** requeues it and
   sends it again.
4. Check that the conflict count drops and the related queue row is no longer
   pending.
5. For financial records, do not treat a conflict as permission to overwrite. If
   the payment/refund/order already exists in the cloud, resolve cloud-wins and
   correct the books with an explicit adjustment or reversal in the normal
   business flow.

**Do not:** resolve a payment conflict local-wins without first confirming the
cloud row does not already exist, and do not replay a payment to "make it match".

## 7. Authentication expiry

**Symptom:** Attempts fail with `AUTHENTICATION_ERROR`; inbound sync stops; the
Overview card says the token is present, but Reconnect reports
`credentialsRefreshed: false` and requests keep returning 401.

**Diagnosis:** Tokens live in the OS credential store (keyring), never in SQLite.
On a 401 the outbound engine refreshes once through `POST /api/v1/auth/refresh`
using the stored refresh token and retries the request. A failed refresh leaves
the row in a retryable auth error. Inbound sync only runs when an access token is
present.

**Safe steps:**
1. Press **Reconnect** (attempts refresh if a refresh token exists).
2. If refresh fails, sign in again through the app's login screen; this writes
   new tokens to the credential store.
3. Then Sync now.

**Do not:** paste tokens into the database, logs or a support ticket, and do not
clear the stored tokens first; `auth_clear_tokens` deletes both tokens and forces
a full sign-in.

## 8. Corrupted SQLite

**Symptom:** Integrity check is not `ok`; log or UI errors such as
`database disk image is malformed`; the app fails to open the database at
startup.

**Diagnosis:** Overview → SQLite health shows the integrity string.
Diagnostics → Integrity check runs `PRAGMA integrity_check` and reports the
first problem. If the app cannot start, read
`%LOCALAPPDATA%\com.skyview.pos\logs\skyview-pos.log`.

**Safe steps:**
1. Stop the app (close the window; the worker stops cooperatively).
2. Export diagnostics first if the app still runs.
3. Archive the live database **with** its WAL and SHM files:
   ```powershell
   $data = Join-Path $env:APPDATA 'com.skyview.pos'
   $archive = Join-Path $data ("corrupt-archive-" + (Get-Date -Format 'yyyyMMdd-HHmmss'))
   New-Item -ItemType Directory -Path $archive | Out-Null
   Move-Item "$data\skyview.sqlite"     $archive
   Move-Item "$data\skyview.sqlite-wal" $archive -ErrorAction SilentlyContinue
   Move-Item "$data\skyview.sqlite-shm" $archive -ErrorAction SilentlyContinue
   ```
4. Restore the newest backup (see `BACKUP_AND_RESTORE.md`), or copy the archive
   back and attempt a deliberate repair on a copy only.
5. Reopen the app, run Integrity check, then compare pending counts and the
   last synced time with what you expect.

**Do not:** delete the corrupt database, run `VACUUM` or write-repairs against
the only copy, or copy a backup over `skyview.sqlite` while the app is running
(the old `-wal`/`-shm` would then belong to a different database).

## 9. Stuck workers

**Symptom:** Workers table heartbeat is old; nothing moves; Stuck tab may or may
not have rows.

**Diagnosis:** Heartbeats are written by outbound cycles that claimed work, by
inbound cycles, and on shutdown (`background: stopped`). A quiet terminal can
legitimately show an old heartbeat. The real signal of a stuck worker is
`processing` rows with expired leases plus no change in counts across several
15-second cycles, or errors in the log.

**Safe steps:**
1. Check that the process is running and the window is responsive.
2. Watch for two or three cycles; press Sync now.
3. Read the log:
   ```powershell
   Get-Content "$env:LOCALAPPDATA\com.skyview.pos\logs\skyview-pos.log" -Tail 100
   ```
4. If the app is hung, close it normally first. Force-stop only if it will not
   close, then restart:
   `Get-Process -Name 'skyview*' -ErrorAction SilentlyContinue | Stop-Process`.
   Leased rows recover after expiry.
5. After restart, run Integrity check and Sync now.

**Do not:** edit `sync_worker_status` or `offline_operations` by hand. The
heartbeat table is a report, not a control.
