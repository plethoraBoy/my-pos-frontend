# Supabase security audit

Read-only inspection of the live Supabase PostgreSQL database on 2026-12-06. Sections marked
**Verified** are facts from `pg_catalog`/`information_schema`/`get_issues`; sections marked
**Recommendation** are not facts about the database and have not been applied.

## Verified facts

### Row Level Security

- RLS is **enabled on all 71 tables** in `public`.
- There are **0 RLS policies** (`pg_policies` returns no rows).
- The Supabase advisor reports `rls_enabled_no_policy` for all 71 tables (severity: info).

### Roles

| Role | Superuser | Bypass RLS | Can log in |
|---|---|---|---|
| anon | no | no | no |
| authenticated | no | no | no |
| authenticator | no | no | yes |
| dashboard_user | no | no | no |
| postgres | no | yes | yes |
| service_role | no | yes | no |
| supabase_admin | yes | yes | yes |
| supabase_auth_admin | no | no | yes |
| supabase_etl_admin | no | yes | yes |
| supabase_privileged_role | no | no | no |
| supabase_read_only_user | no | yes | yes |
| supabase_realtime_admin | no | no | no |
| supabase_replication_admin | no | no | yes |
| supabase_storage_admin | no | no | yes |

### Table grants

`information_schema.role_table_grants` shows that **four grantees hold all seven table
privileges on all 71 tables**: `anon`, `authenticated`, `postgres` and `service_role`
(SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER). No other grantee with table
privileges was visible through `information_schema`. All tables are owned by `postgres`.

There are no sequences in `public`, so sequence grants are not applicable. Column-level
privileges were not inspected.

### Auth setup

- The standard Supabase `auth` schema exists (`auth.users`, `auth.sessions`,
  `auth.refresh_tokens`, `auth.identities`, MFA/OAuth/SSO tables, etc.).
- The application's own auth model lives in `public`:
  - `User`: `email` (unique), `username` (unique), `passwordHash`, `pinHash`, `roleId`,
    `branchId`, `active`, `lastLoginAt`, `deletedAt`, `tenantId`.
  - `RefreshToken`: `userId` -> `User`, `jti` (unique), `tokenHash` (unique), `familyId`,
    `expiresAt`, `revokedAt`, `ip`, `userAgent` (rotation/revocation support).
  - `PasswordResetOtp`: `userId` -> `User`, `email`, `codeHash`, `expiresAt`, `attempts`,
    `usedAt`.
- Whether Supabase Auth itself is used by the application cannot be verified from the
  database. The presence of `passwordHash` and the custom token tables indicates the app
  authenticates against `public.User` itself.

### JWT configuration (inferred from backend code only)

From the Rust backend source (no secret values were read or recorded):

- JWT handling uses the `jsonwebtoken` crate (`crates/auth/src/lib.rs`,
  `services/identity/src/main.rs`, `services/api-gateway/src/main.rs`).
- Configuration comes from environment variables named `JWT_SECRET` (access tokens) and
  `JWT_REFRESH_SECRET` (refresh tokens); `crates/config/src/lib.rs` falls back to a hard-coded
  development string when `JWT_SECRET` is unset.
- Access and refresh tokens are signed separately; refresh tokens are tied to the
  `RefreshToken` table (`jti`, `familyId`, `tokenHash`) for rotation and revocation.

This is code-derived, not a database fact. The actual secret values are not documented here by
design.

### Function and event-trigger exposure

- `public.rls_auto_enable()` is `SECURITY DEFINER` with `search_path = pg_catalog`. Its ACL is
  `postgres` + `service_role` only; `anon`, `authenticated` and `PUBLIC` cannot execute it.
- The event trigger `ensure_rls` (on `ddl_command_end`) runs it to auto-enable RLS on newly
  created `public` tables. It does not create policies.

### Advisories from `get_issues` (security, performance, health all "complete")

| Advisor | Severity | Affected | Meaning |
|---|---|---|---|
| rls_enabled_no_policy | info | 71 tables | RLS enabled but no policy exists. |
| unindexed_foreign_keys | info | 34 FKs | FK columns without a covering index (e.g. `Addon.groupId`, `Attendance.userId`, `EnterpriseRecord.createdById/updatedById`, `Feedback.customerId`, `Floor.branchId`, `Inventory.ingredientId`, `MenuVariant.menuItemId`, `Order.createdById`, `OrderItemAddon.orderItemId`, `PurchaseOrder.supplierId`). |
| unused_index | info | 36 indexes | Indexes with no recorded usage since statistics were reset (e.g. several `AuditLog`, `EnterpriseRecord`, `IntegrationLog` indexes). |

No critical- or warning-severity security finding was returned. The advisors are heuristic:
"unused" only reflects the current statistics window, and an unavailable check would not mean a
clean assessment (all checks reported "complete" here).

## Risk analysis (verified facts + interpretation)

1. **RLS without policies is fail-closed for client roles.** `anon` and `authenticated` cannot
   read or write rows through PostgREST because no policy grants anything. `service_role` and
   `postgres` bypass RLS entirely. If the Rust backend connects with a bypassing role, RLS
   currently protects nothing in practice; if a client ever connects with the anon key, it gets
   no data. This is safe by default but means RLS is not actually enforcing anything today.
2. **`anon`/`authenticated` hold `TRUNCATE`, `REFERENCES` and `TRIGGER` on every table.**
   TRUNCATE is **not** subject to RLS. PostgREST does not expose TRUNCATE, and these roles
   cannot log in directly, so exploitability requires a SQL-capable path using those roles.
   Still, these grants violate least privilege and would become dangerous the moment any
   permissive policy or direct connection path is added.
3. **If a permissive policy is ever added, sensitive columns become readable.** `User`
   contains `passwordHash` and `pinHash`; `RefreshToken` contains `tokenHash`; `IntegrationConnection`
   contains `secretRef`. A `USING (true)` policy would expose all of them to `anon`.
4. **`service_role` is all-powerful.** It bypasses RLS and has full grants. Its key must never
   be shipped to the POS desktop, web or mobile clients; only the backend should hold it.
5. **The JWT secret fallback is a deployment risk.** If `JWT_SECRET` is not set in an
   environment, the backend signs access tokens with a known development string.

## Recommendations (not applied)

These are proposals only. No DDL was executed. Statements that change existing grants are
outside the additive migration plan and need explicit owner approval.

- Decide whether PostgREST is exposed to clients at all.
  - If it is not: `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;` and
    reset default privileges so new tables are not granted automatically.
  - If it is: write explicit, tenant/branch-scoped policies per table (and keep sensitive
    tables policy-free or expose only column-limited views), then grant only `SELECT` (and the
    needed DML) instead of all privileges.
- Revoke `TRUNCATE`, `REFERENCES`, `TRIGGER` from `anon` and `authenticated` at minimum.
- Always set `JWT_SECRET` and `JWT_REFRESH_SECRET` in every deployed environment and remove the
  hard-coded fallback from configuration code.
- Never embed the `service_role` key in client applications; rotate it if it has ever shipped.
- Add a unique index for `RegisteredDevice (tenantId, deviceId)` and a partial unique index for
  `Payment (reference) WHERE reference IS NOT NULL` (see `SUPABASE_MIGRATION_PLAN.md`).
- Address the highest-value unindexed FKs as queries grow; do not drop "unused" indexes until a
  realistic workload has been observed for long enough to trust the statistics.

## Not verified

- Actual API exposure (whether PostgREST/GraphQL/Realtime are enabled for this project and with
  which keys).
- Column-level privileges and default privileges.
- JWT expiry, issuer/audience and secret values.
- Supabase Auth provider settings and whether `auth.users` is used by the application.
- Whether any client currently holds the anon or service_role key.
