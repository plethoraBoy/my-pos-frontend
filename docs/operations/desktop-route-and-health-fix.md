# Desktop route and health check verification

Date: 2026-12-08

## Findings and changes

- An expired or missing session on `/login` could redirect to `/login/login`: the redirect handler treated the first path segment as a locale even when it was not a supported locale. It now accepts only `en` and `ta`, and defaults to `en` otherwise.
- The desktop API base ends in `/api/v1`, while the gateway health endpoint is at `/health`. The status probe now checks the gateway root health endpoint. For a loopback API base, the separate Internet indicator checks external DNS instead of treating `localhost` resolution as Internet access.

## Verification

- Built and packaged with `bun run --cwd apps/tauri build`, using the configured backend worktree and `http://localhost:8000/api/v1`. Result: NSIS installer built successfully at 18.96 MiB with all 13 microservice executables staged.
- Installed and launched the rebuilt desktop app. The current document URL is `http://tauri.localhost/login`; the sign-in page is visible, with no 404 or Offline banner.
- Requested `http://127.0.0.1:{8000..8012}/health` after launch. All 13 responses returned HTTP 200.
- The frontend build reports existing bundle-size and dependency annotation warnings; they did not prevent packaging.

Authentication was not submitted during verification.
