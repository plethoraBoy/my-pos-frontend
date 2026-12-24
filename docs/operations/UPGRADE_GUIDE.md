# Upgrade guide

How the desktop database is upgraded between Skyview POS releases, how to verify
it, and how to roll back.

Implemented in `apps/tauri/src-tauri/src/core/db.rs` (`SCHEMA_VERSION`,
`migrate`) and `apps/tauri/src-tauri/migrations/`.

## Versioning model

- The schema version is SQLite's own `PRAGMA user_version`. The app constant is
  `SCHEMA_VERSION` in `db.rs`, currently **2**.
- Migrations are embedded in the binary at compile time
  (`include_str!` of `001_offline.sql` and `002_sync.sql`) and applied in order
  on startup.
- `Database::open` runs the migrations before the UI can use the database.
- If `user_version >= SCHEMA_VERSION`, nothing runs. A database newer than the
  app is left untouched (the app does not downgrade it).

## Additive-only policy

Migration 002 only adds columns, indexes and tables. `offline_operations` is
extended, never renamed or recreated, because it is the durable outbox holding
unsent sales. Never rewrite a migration that has shipped, and never introduce a
migration that drops or renames user data.

## What happens during an upgrade

1. Close the app (the worker shuts down cooperatively; do not kill it mid-batch
   unless it is hung).
2. Back up first even though the app also does it: Cloud Sync Center →
   Diagnostics → Backup database (the in-app backup uses the SQLite backup API).
   Do not take a raw file copy while the app is running; WAL is active.
3. Install the new NSIS installer over the old version.
4. Launch the app. On first open of the existing database:
   - `user_version` is read;
   - if it is older, a pre-migration backup is written as
     `skyview.pre-migration-v2-<timestamp>.sqlite` (the version in the name is
     the target);
   - migration 001 (if needed) runs its idempotent `IF NOT EXISTS` statements
     and sets version 1;
   - migration 002 runs in a transaction and sets version 2 in the same
     transaction, so it applies fully or not at all.
5. The app continues to the login screen / main window.

A fresh install also ends at version 2, but has no pre-migration backup because
the database did not exist before.

## Verify the schema version after upgrade

Preferred (app is running): Cloud Sync Center → Overview → **Schema version**
tile should read `v2`, and the SQLite health card should show `ok`.

Direct SQLite check (app must be closed so the file is quiet; `sqlite3` is
optional and not installed by default on Windows):

```powershell
sqlite3 "$env:APPDATA\com.skyview.pos\skyview.sqlite" "PRAGMA user_version; PRAGMA integrity_check;"
```

Expected output:

```
2
ok
```

You can also verify that the sync tables exist:

```powershell
sqlite3 "$env:APPDATA\com.skyview.pos\skyview.sqlite" ".tables"
```

Expect `offline_operations`, `local_orders`, `app_state` plus the v2 tables
(`sync_inbox`, `sync_event_attempts`, `sync_worker_status`, `sync_checkpoints`,
`sync_conflicts`, `sync_health_history`, `sync_audit_logs`,
`sync_reconciliation_jobs`, `sync_devices`, `sync_batches`, `local_entities`,
`sync_settings`).

After verifying, check Pending/Conflicts counts and press Sync now once.

## Rollback

Roll back only if the new version is unusable. The database may already have
been migrated to v2, so rolling back the binary alone is not always enough.

1. Close the app.
2. Keep the current database: move `skyview.sqlite`, `-wal` and `-shm` into an
   archive folder (see `BACKUP_AND_RESTORE.md`).
3. Restore the newest `skyview.pre-migration-v2-*.sqlite` from before the
   upgrade as `skyview.sqlite`, with no `-wal`/`-shm` present.
4. Install the previous version's installer. If it refuses a downgrade,
   uninstall the current version only after the archive in step 2 exists.
5. Launch, run Integrity check, and expect `user_version` to be the old value.
6. Expect to lose everything written after the pre-migration backup: sales,
   synced events, conflicts and settings. Already-synced cloud data is not lost
   in the cloud; unsent local events from after the backup are. Reconcile with
   the cloud before taking new orders.

An older binary can often run against a v2 database because it only queries
columns that existed in v1, but that is not a supported rollback and no test
guarantees it. Restoring the pre-migration backup is the documented path.

## Never do this

- Never delete `skyview.sqlite` to "reset" an upgrade. You lose unsent sales.
- Never restore a backup over the live database while the app is running.
- Never pair a restored `skyview.sqlite` with the old `-wal`/`-shm` files.
- Never edit `PRAGMA user_version` by hand to skip or repeat a migration.
- Never uninstall before checking that a backup exists.

If the app fails to start after an upgrade, it is most likely a failed migration
(`Database::open` returns an error and the app cannot continue). The
pre-migration backup exists; archive the current files and restore it rather
than deleting anything.
