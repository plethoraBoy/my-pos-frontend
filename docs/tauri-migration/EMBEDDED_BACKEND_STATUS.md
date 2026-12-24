# Embedded Backend Build Status

Updated: 2026-12-08

## Implemented in this build

- The Tauri process starts an Axum listener on `127.0.0.1` using an OS-assigned port.
- A per-launch bearer token is generated and retained in Rust. The health route rejects missing and incorrect tokens; the token is not returned to the webview.
- Tauri startup waits for the health route before returning startup configuration.
- The Cloud Sync Center reports the embedded health probe separately from the configured cloud API probe.
- Tauri intercepts exit, stops its sync worker, and gives Axum up to five seconds to shut down gracefully.

The embedded Axum router always exposes the authenticated `GET /health` probe. When database and JWT settings are configured, it also mounts the identity service under `/embedded/api/v1` as an offline authentication fallback. The Windows desktop build now additionally packages the API gateway and 12 microservice executables and starts them locally. Business API calls, sync, and cloud feed still go through `http://localhost:8000/api/v1`.

The service listeners were changed to `127.0.0.1` in the isolated backend worktree `codex/desktop-backend-loopback`; the shared backend checkout remains untouched because another workstream owns it. Merge that branch before building from the default sibling backend path. The packaging script rejects a backend source tree whose listeners are not verified as loopback-only.

## Supabase integration blocker

The repository's Supabase audit found RLS enabled without policies, broad client-role table grants, a custom `public.User` login system, and no mapping from those users to `auth.users.id`. The desktop cannot safely issue business queries with a publishable key until grants and tenant/branch policies are made least-privilege and tested. Auth migration also needs an explicit account-linking/password-transition path. No production schema or credential change was made here.

## Earlier embedded-only verification — 2026-12-06

- `cargo test --all-targets` — passed, 38 library tests; both binary targets compiled.
- Bun package scripts run with `apps/tauri` as the working directory: `typecheck` passed; `test` passed (2 files / 7 tests); `build` passed.
- Installer: `apps/tauri/src-tauri/target/release/bundle/nsis/Skyview POS_1.0.0_x64-setup.exe` (11,558,968 bytes).
- Application executable: `apps/tauri/src-tauri/target/release/skyview-tauri.exe` (17,445,376 bytes).
- The frontend build reports existing non-fatal Zod annotation warnings and a chunk-size warning. The installer was built but not installed/launched in this verification.

Those results describe the earlier embedded-only desktop build and are superseded for Windows packaging by the current microservice installer section below. Production database and cloud behavior still require valid runtime configuration.

## Desktop microservice installer — 2026-12-08

Build command, run from the POS repository root:

```powershell
$env:SKYVIEW_BACKEND_WORKSPACE = 'C:\Users\Admin\.codex\worktrees\desktop-backend\tvsrt-backend'
$env:SKYVIEW_API_BASE_URL = 'http://localhost:8000/api/v1'
$env:SKYVIEW_SOCKET_URL = 'http://localhost:8000'
bun run --cwd apps/tauri build
```

Result: passed. The installer bundles the Vite frontend, the Tauri desktop app, the gateway, and all 12 microservices. The NSIS installer is 18.95 MiB. The API URL is fixed to localhost for this build; the Render endpoint is not used.

The installer contains no database or JWT secrets. On first app launch, copy the generated `backend.env.example` from the app data directory to `backend.env` and fill in `DATABASE_URL`, `JWT_SECRET`, and `JWT_REFRESH_SECRET`. The configured PostgreSQL database must be reachable from the desktop. Sync Center reports configuration, port, and child-process status. Sign-in now reports an unreachable local backend for network failures instead of mislabeling them as incorrect credentials. The backend was compiled and packaged; it was not launched here because no runtime credentials were supplied.