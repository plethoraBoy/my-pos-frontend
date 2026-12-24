# Connecting the Tauri desktop and Android apps to the local Rust gateway

The gateway is `tvsrt-backend/services/api-gateway` on port **8000**. Both Tauri targets use the same URL:

```
http://localhost:8000/api/v1
```

The URL is resolved in this order in `apps/tauri/src-tauri/src/lib.rs`:

1. runtime environment variable `SKYVIEW_API_BASE_URL` (desktop),
2. build-time `SKYVIEW_API_BASE_URL` baked into the binary with `option_env!` (Android, where runtime env vars are unavailable),
3. the local gateway fallback `http://localhost:8000/api/v1`.

The desktop and Android Tauri builds do not fall back to the hosted Render API.
The Windows desktop installer bundles the local API gateway and all 12 Rust
microservices. Tauri starts the services on ports 8001–8012 and the gateway on
port 8000, all bound to 127.0.0.1, then stops the child processes when the
desktop closes. The gateway remains the only API endpoint used by the frontend.

The installer does not contain database credentials or JWT secrets. On first
launch, copy backend.env.example to backend.env in the app data directory
reported by About, then fill in DATABASE_URL, JWT_SECRET, and
JWT_REFRESH_SECRET. DATABASE_URL must point to a PostgreSQL database
reachable from this computer. The Sync Center reports configuration required
until those values are present. These services provide the local gateway; they
still need the configured PostgreSQL database and internet access for cloud sync.

The NSIS setup is one downloadable .exe. After installation, the main Tauri
application and bundled microservice executables are separate files under the
installation resources directory; the desktop manages them as local processes.
Only the gateway on port 8000 is used by the frontend. Port conflicts are shown
in Sync Center rather than starting a partial service set.

SQLite-backed offline queueing remains available when the gateway is down.

`apps/tauri/vite.config.ts` also bakes `NEXT_PUBLIC_API_BASE_URL` / `SKYVIEW_SOCKET_URL` for the shared React client.

## Desktop

```powershell
$env:SKYVIEW_BACKEND_WORKSPACE = 'C:\Users\Admin\.codex\worktrees\desktop-backend\tvsrt-backend'
$env:SKYVIEW_API_BASE_URL = 'http://localhost:8000/api/v1'
$env:SKYVIEW_SOCKET_URL = 'http://localhost:8000'
bun run --cwd apps/tauri build
bun run --cwd apps/tauri dev        # or run target\release\skyview-tauri.exe with the same env var
```

Runtime evidence: `%LOCALAPPDATA%\com.skyview.pos\logs\skyview-pos.log` contains
`skyview pos native core ready api_base=http://localhost:8000/api/v1`.

## Android emulator / Android Studio VM

`localhost` inside an emulator is the device itself, so map the emulator port to the host:

```powershell
adb reverse tcp:8000 tcp:8000
adb reverse --list        # expect: host-15 tcp:8000 tcp:8000
```

Then build and install:

```powershell
$env:SKYVIEW_API_BASE_URL = 'http://localhost:8000/api/v1'
cd apps/tauri
bunx tauri android build --apk --debug --target aarch64 --ci
adb install -r src-tauri\gen\android\app\build\outputs\apk\universal\debug\app-universal-debug.apk
```

Runtime evidence: `adb shell run-as com.skyview.pos cat /data/data/com.skyview.pos/logs/skyview-pos.log`
contains `skyview pos native core ready api_base=http://localhost:8000/api/v1`, and the device can reach the
gateway (`adb shell nc -z localhost 8000` reports reachable).

## Notes

- `adb reverse` lasts for the emulator session; re-run it after restarting adb or the VM.
- A physical Android device cannot use `localhost` for the host. Use the host LAN IP (for example `http://192.168.0.108:8000/api/v1`) as `SKYVIEW_API_BASE_URL`, and ensure the gateway listens on `0.0.0.0` (it does).
- Requests go through the Rust `api_request` command, not browser XHR, so the Tauri CSP does not have to allow the API origin for normal API calls.
- The login form still reports "Email, username, or password is incorrect" because the seeded passwords in the live Supabase database do not match `password123`. This is an API 401, not a connectivity failure.
