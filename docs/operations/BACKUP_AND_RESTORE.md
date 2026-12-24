# Backup and restore

How the desktop database is backed up, where the files are, and how to restore
one safely.

Implemented in `apps/tauri/src-tauri/src/core/db.rs` (`Database::backup`,
`migrate`) and exposed by `monitor.rs` (`sync_backup`, `sync_integrity_check`).
Restore is a manual file operation; there is no restore command in the app.

## What a backup is

`Database::backup()` uses SQLite's online backup API
(`rusqlite::Connection::backup`) to copy the live database into a new file next
to it. This is WAL-safe: the copy is a consistent snapshot including committed
transactions that are still in the `-wal` file. It does not copy `-wal` or
`-shm`; the result is a single self-contained `.sqlite` file.

The app can create a backup in two ways:

- **Diagnostics → Backup database** (`sync_backup`), audited with the path.
- **Diagnostics → Integrity check** (`sync_integrity_check`): runs
  `PRAGMA integrity_check` and, only if the result is `ok`, writes a backup and
  returns its path.

Both are synchronous commands: the UI waits while the copy runs.

## Where backups live

All of them are in the Tauri app data directory, beside the live database:

```
%APPDATA%\com.skyview.pos\
  skyview.sqlite                          live database
  skyview.sqlite-wal, skyview.sqlite-shm   live WAL sidecars
  skyview.backup-YYYYMMDDHHMMSS.sqlite     manual/integrity backups
  skyview.pre-migration-v2-YYYYMMDDHHMMSS.sqlite   automatic upgrade backups
  diagnostics\                            exported JSON bundles
```

File names are produced with `Path::with_extension`, so a database at
`skyview.sqlite` becomes `skyview.backup-<timestamp>.sqlite`.

## Pre-migration automatic backups

`Database::open` reads `PRAGMA user_version` and compares it with
`SCHEMA_VERSION` (currently 2). If the stored version is older and the database
file already exists and is non-empty, it writes
`skyview.pre-migration-v<N>-<timestamp>.sqlite` **before** applying any
migration. `N` is the target schema version, not the version you are coming
from. A fresh database (created empty on first launch) gets no pre-migration
backup because there is nothing to lose.

Migration 002 runs inside one transaction together with the `user_version`
update; migration 001 uses `IF NOT EXISTS` statements and is safe to re-run.

## Taking a backup

1. Cloud Sync Center → Diagnostics → **Backup database**.
2. The success message shows the full path. Confirm the file exists and has a
   plausible size:
   ```powershell
   Get-ChildItem "$env:APPDATA\com.skyview.pos" -Filter "skyview*.sqlite*" |
     Sort-Object LastWriteTime -Descending |
     Select-Object -First 10 Name, Length, LastWriteTime
   ```
3. Copy important backups off the machine (see retention).

## Restoring a backup

There is no in-app restore. The procedure is:

1. **Stop the app.** Close the window and wait for the process to exit; the
   worker shuts down cooperatively. If it is hung, force-stop only as a last
   resort:
   `Get-Process -Name 'skyview*' -ErrorAction SilentlyContinue | Stop-Process`.
2. **Keep the original.** Move, do not delete, the live database and both
   sidecars into an archive folder:
   ```powershell
   $data = Join-Path $env:APPDATA 'com.skyview.pos'
   $archive = Join-Path $data ("before-restore-" + (Get-Date -Format 'yyyyMMdd-HHmmss'))
   New-Item -ItemType Directory -Path $archive | Out-Null
   Move-Item "$data\skyview.sqlite"     $archive -ErrorAction SilentlyContinue
   Move-Item "$data\skyview.sqlite-wal" $archive -ErrorAction SilentlyContinue
   Move-Item "$data\skyview.sqlite-shm" $archive -ErrorAction SilentlyContinue
   ```
   Keeping all three together preserves the exact pre-restore state.
3. **Copy the chosen backup into place** as `skyview.sqlite`:
   ```powershell
   $backup = Get-ChildItem $data -Filter "skyview.backup-*.sqlite" |
     Sort-Object LastWriteTime -Descending | Select-Object -First 1
   Copy-Item $backup.FullName (Join-Path $data "skyview.sqlite")
   ```
   Choose the file deliberately if the newest one is not the right point in
   time.
4. **Make sure no `-wal` or `-shm` remains.** They belonged to the old database
   and must not be paired with the restored file. The move in step 2 already
   removed them; verify:
   ```powershell
   Get-ChildItem $data -Filter "skyview.sqlite-*"
   ```
   The command should return nothing.
5. **Reopen the app.** `Database::open` will read `user_version`; if the backup
   is older than the installed app it migrates forward again (taking another
   pre-migration backup).
6. **Run Integrity check** in Diagnostics and confirm the result is `ok`.
7. **Reconcile expectations**: the restore rolls back everything after the
   backup, including synced events and local orders. Check pending counts, last
   synced time and Conflicts. Events that were already accepted by the cloud
   before the restore may be sent again from the older outbox. Idempotency keys
   and `Order.clientId` protect orders, but the schema audit notes that Payment
   has no cloud idempotency column or unique reference index, so verify a
   payment's cloud state before letting it resend. Do not re-enter sales that
   the cloud already has.

**If the backup is not usable:** put the archived `skyview.sqlite`,
`-wal` and `-shm` back together in the data directory and seek help. Do not
delete them.

## Retention advice

The app does **not** prune backups. Every manual backup and every schema upgrade
adds a file that stays until someone removes it. Suggested policy:

- Keep the last 7 daily backups and 4 weekly ones (copy them off the machine).
- Keep every `pre-migration-*` backup from the current and previous release.
- Keep one backup from before any major operational change (new terminal,
  reinstall, database repair).
- Store at least one recent copy on a different disk or network share. The
  built-in backup sits on the same disk as the database, so disk failure,
  ransomware or a deleted profile takes both.
- Backups are plain, unencrypted SQLite files containing business data, queue
  payloads and server responses. Treat them as sensitive: restrict ACLs and rely
  on disk encryption (BitLocker). The app does not encrypt them.
- Remove old files manually once the policy is satisfied.

## Cloud backups

Supabase/PostgreSQL backups are a separate concern from this desktop backup.
The desktop app holds only user access/refresh tokens in the OS credential
store; it never holds database dump credentials, a service-role key or a
database URL. Repository-level PostgreSQL backup automation exists as scripts
and GitHub Actions in this repo, but per `docs/PHASE_IMPLEMENTATION_STATUS.md` it
is code-verified only and was blocked without live storage credentials, so no
live cloud backup is claimed here. Restoring the cloud database is a backend
operator task, not something this desktop can do.
