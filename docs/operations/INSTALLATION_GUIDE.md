# Installation guide

Windows desktop installation for Skyview POS. The desktop app is the Tauri 2
shell in `apps/tauri`; it bundles the React frontend and a native Rust core.

## Supported target

- **Windows x64**, NSIS installer (`"targets": ["nsis"]` in
  `apps/tauri/src-tauri/tauri.conf.json`).
- Product name `Skyview POS`, identifier `com.skyview.pos`, version `1.0.0` in
  the current configuration.
- The artifact is
  `apps/tauri/src-tauri/target/release/bundle/nsis/Skyview POS_1.0.0_x64-setup.exe`
  when built from this checkout (the version in the name follows the config).
- Other architectures and other operating systems were not built or verified.

## Requirements

| Requirement | Notes |
| --- | --- |
| Windows x64 | The produced NSIS artifact is x64. Other architectures were not built. |
| Microsoft Edge WebView2 Runtime | Required by Tauri on Windows. It may already be present on a managed terminal; if the app fails to show a window, install the Evergreen runtime from Microsoft. `tauri.conf.json` sets no explicit WebView2 install mode, so do not assume the installer provides it. |
| Network to the API | Needed for sign-in and cloud sync. The POS keeps working offline with a local queue. |
| LAN access to the receipt printer | Only for printing; ESC/POS over TCP. |

**No Node.js, Bun, Rust or local server is needed at runtime.** The frontend is
compiled into static assets and served from the app's bundled resources through
the WebView; the backend logic is the compiled Rust core. The development
toolchain is only required to build the installer.

## Installing

1. Copy the NSIS `-setup.exe` to the terminal.
2. Run it and follow the NSIS setup wizard.
3. Launch **Skyview POS** from the Start Menu or the desktop shortcut.

There is no separate server to start and no database to provision; the local
SQLite database is created on first launch.

To build the installer yourself (development machine, not this read-only
documentation pass):

```powershell
cd "F:\freelance projects\freelance projects\theskyview-git\restaurant_full_stack\tvsrt-restaurant-pos"
bun install --frozen-lockfile
cd apps\tauri
bunx tauri build --bundles nsis
```

The root `package.json` also exposes `bun run build:desktop-webview`, which maps
to `tauri build` for the Tauri app. A Tauri build requires the Rust toolchain and
WebView2 build prerequisites; NSIS helper archives may need to be present under
`%LOCALAPPDATA%\tauri` (a previous build had to download them manually).

## Where data and logs live

| Item | Path |
| --- | --- |
| Database | `%APPDATA%\com.skyview.pos\skyview.sqlite` (plus `-wal` and `-shm` while running) |
| Backups | `%APPDATA%\com.skyview.pos\skyview.backup-*.sqlite`, `skyview.pre-migration-v*-*.sqlite` |
| Diagnostics exports | `%APPDATA%\com.skyview.pos\diagnostics\*.json` |
| Logs | `%LOCALAPPDATA%\com.skyview.pos\logs\skyview-pos.log` |
| Credentials | Windows Credential Manager, service `com.restaurantpos.skyview` (access and refresh token) |

Paths come from Tauri's `app_data_dir()` / `app_log_dir()` for identifier
`com.skyview.pos` and are reported by the app itself
(`app_get_info`: `dataDir`, `logPath`).

Open them quickly:

```powershell
explorer "$env:APPDATA\com.skyview.pos"
explorer "$env:LOCALAPPDATA\com.skyview.pos\logs"
Get-Content "$env:LOCALAPPDATA\com.skyview.pos\logs\skyview-pos.log" -Tail 100
```

## First launch

1. The app creates the data and log directories.
2. It opens (or creates) `skyview.sqlite`, enables WAL, a 5-second busy timeout
   and foreign keys, then applies migrations up to `user_version` 2. A fresh
   database gets no pre-migration backup; an existing older database does.
3. The background sync worker starts 3 seconds later and runs every 15 seconds.
4. Sign in. Tokens are stored in the OS credential store. Without a token,
   inbound sync is skipped and outbound requests fail with authentication
   errors until you sign in.

The Cloud Sync Center is available from the native menu at any time; its
Overview tab shows the schema version (v2), the database path, and whether a
token is present.

## Offline first launch

The UI is bundled, so the window and local SQLite open without a network. A
fresh install cannot sign in while offline (there is no token yet); the app
still starts and local queue/cache commands work. Events enqueued offline are
kept in the outbox and sent when the network returns. An already signed-in
terminal starts offline with its tokens in the credential store and syncs the
queue when the API is reachable again.

## Printer and LAN setup

The implemented transport is **ESC/POS over TCP** to a network printer
(`core/hardware.rs`). USB and Bluetooth printers are not supported by this
transport.

1. Put the printer and the POS PC on the same LAN and note the printer's IP
   address and port (commonly 9100).
2. In the desktop preferences, set:
   ```json
   { "printer": { "host": "192.168.1.50", "port": 9100 } }
   ```
   The settings screen writes preferences through the `preferences_set` IPC
   command; they are stored under the `preferences` key in the local `app_state`
   table. `port` defaults to 9100 if omitted.
3. Check the hardware status (it calls `printer_probe`) or print a receipt. A
   failed probe returns the real socket error, not a simulated success.
4. The cash drawer is opened with a pulse sent over the same printer
   connection.

There is no printer discovery and no print spooler; the app connects to
`host:port` with a connect/write timeout (3 seconds by default for printing).
Use a fixed IP or DHCP reservation for the printer.

Caution (code-level): the bridge's `configureScanner` writes
`{ scanner: config }` as the entire preferences object rather than merging.
Re-check `printer.host` / `printer.port` after changing scanner settings.

## API endpoint configuration

The desktop resolves the API base in this order (`lib.rs`):

1. `SKYVIEW_API_BASE_URL` environment variable at runtime,
2. the value baked in at build time (if any),
3. the hosted API fallback compiled into the app.

Example for a local gateway:

```powershell
$env:SKYVIEW_API_BASE_URL = 'http://localhost:8000/api/v1'
```

The app itself opens no listening port; Tauri IPC is the local API.

## Verification status

| Area | Status |
| --- | --- |
| NSIS is the configured Windows bundle target | Verified from `tauri.conf.json` (source) |
| Installer was produced (`Skyview POS_1.0.0_x64-setup.exe`) | **Verified in this pass**: `bun run build` produced the NSIS installer (10.86 MiB) at `apps/tauri/src-tauri/target/release/bundle/nsis/` |
| App launches, window renders login screen, SQLite created with WAL | Verified in an earlier run (`MIGRATION_REPORT.md`, `CHECKLIST.md`); not re-run in this pass |
| Fully offline startup (unreachable API) renders the bundled UI | Verified in an earlier run (`MIGRATION_REPORT.md`); not re-run |
| Clean machine / missing WebView2 | Not verified; instructions only |
| Physical printer, cash drawer, scanner | Not verified; no hardware was available. LAN ESC/POS is unit-tested against a TCP stub. |
| Current source builds an installer | **Verified in this pass**: release profile built and NSIS bundling succeeded |

## Uninstall

Use **Apps & features** or the NSIS uninstaller. Uninstalling is not a
troubleshooting step: it does not fix sync problems and puts the local queue at
risk. Back up `%APPDATA%\com.skyview.pos` first and do not assume the uninstaller
preserves or deletes app data.
