# Embedded backend and build size audit

Date: 2026-12-06. Evidence-based review of the Windows desktop build in
`apps/tauri`. Sizes in bytes (MiB in parentheses).

## Verdict

The desktop executable now hosts a real in-process Axum/Tokio server that
serves:

- an authenticated `GET /health` (launch token generated in Rust, never given
  to the webview), and
- the **identity API** of the restaurant backend (`/embedded/api/v1/...`:
  login, refresh, logout, me, users, roles, permissions, shifts, attendance)
  when Supabase credentials are supplied at runtime.

The remaining backend services (orders, catalog, kitchen, payments, billing,
inventory, restaurant, customers, reporting, notifications, platform, gateway)
are still external. The "approximately 10 MB" figure is the **NSIS installer**,
not the executable.

## 1. Measured sizes

| Component | Size |
| --- | --- |
| Main executable (`skyview-tauri.exe`) | 19,075,584 (18.2 MiB) with embedded identity; 16,574,464 (15.8 MiB) before |
| Frontend assets (`dist/`) | 3,913,846 (3.7 MiB), embedded in the exe |
| Embedded backend | Compiled into the exe (Axum + identity service + SQLx) |
| SQLite library | Bundled amalgamation compiled into the exe; not separately measurable |
| Runtime dependencies | No shipped DLLs. WebView2 is a system runtime, not bundled |
| Installer (NSIS) | 12,003,653 (11.45 MiB); 11,418,322 (10.89 MiB) before embedding |
| Complete installation | ~37 MiB before; roughly 39 MiB after (Tauri exe + native egui exe + uninstaller) |
| Native egui shell | 19,116,544 (18.2 MiB) |

The release profile (`lto = "thin"`, `codegen-units = 1`, `strip = "symbols"`)
was applied in `Cargo.toml`; it shrank the desktop exe from 17,445,376 to
16,574,464 (−5%) before the backend was embedded.

## 2. Backend inclusion

| Check | Evidence | Result |
| --- | --- | --- |
| Axum is a runtime dependency | `Cargo.toml` `[dependencies] axum = "0.7"` | Yes |
| Tokio with network support | features `rt-multi-thread, macros, time, net, sync` | Yes |
| Axum server initialized | `EmbeddedBackend::start()` binds `127.0.0.1:0`, `axum::serve` with graceful shutdown | Yes |
| Business routes registered | identity router nested at `/embedded` | Login/users/roles/shifts |
| Backend starts automatically | Tauri `setup`; shutdown on `RunEvent::ExitRequested` | Yes |
| In-process, not a child process | Tokio task inside the Tauri process | Yes |
| No external backend for auth | Live test below | Yes, when configured |
| Restaurant services linked | no `skyview-api-gateway`/`postgresql://` markers in the binary | No (only identity) |

Live verification (release exe launched with `DATABASE_URL`, `JWT_SECRET`,
`JWT_REFRESH_SECRET` from the backend `.env` in the process environment):

```
skyview pos native core ready api_base=http://localhost:8000/api/v1
  backend_base=http://127.0.0.1:54720 identity_enabled=true
POST http://127.0.0.1:54720/embedded/api/v1/auth/login  (wrong password)
  -> 401
```

A 401 proves the embedded identity handler queried the Supabase `User` table
and rejected the password; a 500 would have meant the database path failed.

## 3. Runtime configuration

The embedded identity API is enabled only when all three values are present:

- `DATABASE_URL` (Supabase PostgreSQL)
- `JWT_SECRET`
- `JWT_REFRESH_SECRET`

They are read from the process environment, or from `backend.env` in the
application data directory (`%APPDATA%\com.skyview.pos\backend.env`, one
`KEY=value` per line; the environment wins). Nothing is compiled into the
executable. Without them the server runs health-only and the app behaves as
before.

When the cloud API cannot be reached at all (network error), auth requests fall
back to the embedded identity API; every other request still goes to the
configured cloud gateway. Tokens issued by the embedded API are only accepted
by the cloud gateway if both use the same JWT secrets.

## 4. Frontend packaging

- `frontendDist` is `../dist`, a Vite static bundle that reuses the web App
  Router pages through `import.meta.glob` with shims for `next/navigation`,
  `next/image` and `next/dynamic`. No Next.js server runs at desktop runtime.
- Assets are embedded in the executable (Tauri asset protocol).
- Largest chunks: router 1.76 MB, locale 0.61 MB, index 0.56 MB, CSS 0.20 MB.

## 5. Why the executable is not bigger

Only the identity service is linked. Its dependencies (SQLx/Postgres, bcrypt,
jsonwebtoken) added ~2.5 MiB. Linking all twelve services would add their
handlers and dependencies again; the gateway would still be needed for the
full route table.

## 6. Findings

- **CSP gap**: the embedded server binds an ephemeral loopback port, but
  `tauri.conf.json` `connect-src` allows only `http://127.0.0.1:8000`. Calls made
  through the Rust `api_request` command are unaffected; direct webview fetches
  to the embedded port would be blocked. Allow `http://127.0.0.1:*` if the
  frontend is ever wired directly.
- **Default endpoint**: `api_base_url()` defaults to
  `http://localhost:8000/api/v1`; a shipped app without a local gateway shows
  "Offline". Confirm the intended production default.
- **Concurrent workstream**: `tvsrt-backend` (owned by another session) has
  exposed identity and orders routers for an embedded host and plans a broader
  Supabase-client architecture (`tasks/plan.md`). Orders and the rest are not
  embedded here.
- **Credential decision**: enabling the fallback requires a PostgreSQL URL and
  JWT secrets on the terminal. For a distributable build this should be a
  deliberate, documented deployment decision (or replaced by the planned
  Supabase Auth/PostgREST approach with user JWTs).

## 7. What is not claimed

- Only the identity service is embedded; the full backend is not.
- No test with a valid password (the password is unknown); 401 proves the
  database path, not the credentials.
- The installer was rebuilt but not re-installed on a clean machine in this
  pass.
- Physical printer and multi-terminal coordination remain unverified.
