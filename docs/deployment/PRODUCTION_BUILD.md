# Production build

Target: Windows x64 desktop application (Tauri 2 + NSIS installer).

## Prerequisites

- Rust 1.85+ (MSVC toolchain) and Visual Studio Build Tools (C++ workload)
- Bun 1.4.5 (pinned by `packageManager`)
- WebView2 runtime on the target machine (shipped with current Windows 10/11)
- NSIS tooling is downloaded by the Tauri CLI on first bundle

## Commands

From `apps/tauri`:

```powershell
# TypeScript check
bun run typecheck

# Frontend tests (vitest)
bun run test

# Rust unit tests
cargo test --lib --manifest-path src-tauri/Cargo.toml

# Production frontend bundle (static assets in apps/tauri/dist)
bun run build:frontend

# Full desktop bundle: frontend + release Rust build + NSIS installer
bun run build

# Alternative native egui shell (no WebView)
bun run build:native
```

The Tauri config (`src-tauri/tauri.conf.json`) sets:
- `frontendDist: ../dist` (static assets, no Node server at runtime)
- bundle target `nsis`, product name `Skyview POS`, identifier `com.skyview.pos`
- CSP restricted to self, IPC, asset protocol and the configured API origin

## Output locations

- Installer: `apps/tauri/src-tauri/target/release/bundle/nsis/Skyview POS_<version>_x64-setup.exe`
- Release executable: `apps/tauri/src-tauri/target/release/skyview-pos.exe` (name follows the Tauri product name)
- Native egui shell: `apps/tauri/src-tauri/target/release/skyview-desktop-native.exe`

## API endpoint

The desktop API base URL is resolved in `lib.rs`:

1. `SKYVIEW_API_BASE_URL` environment variable at runtime
2. `SKYVIEW_API_BASE_URL` compiled at build time
3. Default `https://skyview-all-api.onrender.com/api/v1`

For a local gateway build: `$env:SKYVIEW_API_BASE_URL="http://127.0.0.1:8000/api/v1"` before launching.

## Verification status

- TypeScript check: passed.
- Rust unit tests: see `docs/testing/TEST_REPORT.md`.
- Frontend production bundle: built successfully (Vite, static assets).
- Rust debug build of all targets (`cargo check --all-targets`): passed.
- NSIS installer: see the final implementation report for the actual result in
  this environment. A build that was not executed is not claimed as verified.

## Upgrade safety

The installer never touches `%APPDATA%\com.skyview.pos\skyview.sqlite`.
Application upgrades keep the user database; SQLite migrations run on first
launch with an automatic pre-migration backup (see `UPGRADE_GUIDE.md`).
