# Schema compatibility: cloud PostgreSQL vs desktop SQLite

Compares the live Supabase PostgreSQL schema (`public`, 71 tables, inspected 2026-12-06) with
the desktop SQLite schema in `apps/tauri/src-tauri/migrations` (`001_offline.sql`,
`002_sync.sql`). This document only reports drift; it proposes no destructive changes.

## Local SQLite schema (as written, not modified)

### 001_offline.sql

| Table | Columns |
|---|---|
| app_state | key TEXT PK, value TEXT NOT NULL, updated_at TEXT NOT NULL |
| offline_operations | id TEXT PK, kind TEXT NOT NULL, method TEXT NOT NULL, path TEXT NOT NULL, payload TEXT NOT NULL, idempotency_key TEXT NOT NULL UNIQUE, payload_hash TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT, created_at TEXT NOT NULL, next_attempt_at TEXT NOT NULL, confirmed_at TEXT |
| local_orders | id TEXT PK, payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, confirmed_at TEXT |

Index: `idx_offline_operations_status(status, next_attempt_at)`.

### 002_sync.sql

`offline_operations` gains: `entity_type`, `entity_id`, `last_attempt_at`, `completed_at`,
`error_category`, `lease_owner`, `lease_expires_at`, `batch_id`, `server_response` (all TEXT).
Indexes added: `idx_offline_operations_lease(status, lease_expires_at)`,
`idx_offline_operations_entity(entity_type, entity_id)`.

| Table | Columns |
|---|---|
| sync_inbox | id TEXT PK, seq INTEGER NOT NULL UNIQUE, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, operation TEXT NOT NULL, version INTEGER NOT NULL, payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT, received_at TEXT NOT NULL, applied_at TEXT |
| sync_event_attempts | id TEXT PK, event_id TEXT NOT NULL, direction TEXT NOT NULL, attempt INTEGER NOT NULL, status TEXT NOT NULL, error_category TEXT, error_code TEXT, error_detail TEXT, duration_ms INTEGER, attempted_at TEXT NOT NULL |
| sync_worker_status | worker TEXT PK, status TEXT NOT NULL, started_at TEXT NOT NULL, last_heartbeat TEXT NOT NULL, last_cycle_at TEXT, processed INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0, last_error TEXT |
| sync_checkpoints | name TEXT PK, value TEXT NOT NULL, updated_at TEXT NOT NULL |
| sync_conflicts | id TEXT PK, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, local_version INTEGER, cloud_version INTEGER, local_payload TEXT, cloud_payload TEXT, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', resolution TEXT, resolved_by TEXT, resolved_at TEXT, created_at TEXT NOT NULL |
| sync_health_history | id INTEGER PK AUTOINCREMENT, captured_at TEXT NOT NULL, sqlite_ok INTEGER NOT NULL, cloud_reachable INTEGER NOT NULL, pending_out INTEGER NOT NULL, pending_in INTEGER NOT NULL, failed INTEGER NOT NULL, conflicts INTEGER NOT NULL |
| sync_audit_logs | id TEXT PK, action TEXT NOT NULL, actor TEXT NOT NULL, target TEXT, detail TEXT, created_at TEXT NOT NULL |
| sync_reconciliation_jobs | id TEXT PK, scope TEXT NOT NULL, status TEXT NOT NULL, started_at TEXT NOT NULL, completed_at TEXT, result TEXT, error TEXT |
| sync_devices | id TEXT PK, name TEXT NOT NULL, role TEXT NOT NULL, branch_id TEXT, restaurant_id TEXT, status TEXT NOT NULL, registered_at TEXT NOT NULL, last_heartbeat TEXT, sync_state TEXT |
| sync_batches | id TEXT PK, direction TEXT NOT NULL, started_at TEXT NOT NULL, completed_at TEXT, attempted INTEGER NOT NULL DEFAULT 0, succeeded INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0, result TEXT |
| local_entities | entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, version INTEGER NOT NULL, payload TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (entity_type, entity_id) |
| sync_settings | key TEXT PK, value TEXT NOT NULL, updated_at TEXT NOT NULL |

Local indexes: `idx_sync_inbox_status(status, seq)`, `idx_sync_attempts_event(event_id, attempted_at)`,
`idx_sync_attempts_time(attempted_at)`, `idx_sync_conflicts_status(status, created_at)`.

## Type mapping: PostgreSQL -> SQLite

| PostgreSQL type (cloud) | SQLite storage (desktop) | Rule |
|---|---|---|
| UUID | TEXT | Not used in the cloud schema today (all IDs are `text`), but map to canonical lowercase UUID text if introduced. |
| TEXT (`text` IDs, statuses, names) | TEXT | Store exactly; IDs are cuid-style strings, not UUIDs. |
| BOOLEAN | INTEGER | 0/1, with `CHECK (col IN (0,1))` where the column is mirrored relationally. Inside JSON payloads keep JSON `true`/`false`. |
| INTEGER (int4) | INTEGER | Direct; SQLite INTEGER is 64-bit, so no overflow. |
| BIGINT (int8) | INTEGER | Direct; e.g. `OrderSplit.totalMinor` (already minor units). |
| NUMERIC(65,30) (money) | INTEGER minor units **or** TEXT validated decimal | Prefer INTEGER paise for arithmetic; if the exact 30-decimal value must be preserved, store canonical decimal TEXT and validate with a CHECK. Never REAL. |
| NUMERIC(12,2) (`LoyaltyConfig`) | INTEGER minor units or TEXT | Same rule. |
| TIMESTAMP(3) without time zone | TEXT | UTC ISO-8601 with milliseconds (`YYYY-MM-DDTHH:MM:SS.sssZ`). The cloud type has **no** timezone; the convention must be UTC on both sides. |
| TIMESTAMPTZ | TEXT | Not present in the cloud schema today; if added, store UTC ISO-8601 TEXT. |
| JSONB | TEXT | Store compact JSON and add `CHECK (json_valid(col))`. Applies to `EnterpriseRecord.payload`, `OrderSplit.splits`, `TableMergeGroup.tableIds`, `WorkflowApproval.payload`. |
| ARRAY | TEXT | Not present in the cloud schema today; store JSON array TEXT with `json_valid`. |
| ENUM | TEXT | Not present; status columns are `text` already. |

## Drift risks and incompatibilities

1. **Timestamp semantics.** Cloud timestamps are `timestamp(3) without time zone`. Local columns are TEXT with no format enforced by SQLite. If the desktop writes local time instead of UTC, devices in different timezones will disagree. One convention (UTC ISO-8601) must be enforced by the application on both sides.
2. **Numeric precision.** `numeric(65,30)` cannot be represented exactly by SQLite REAL. Any code that mirrors money into a REAL column loses precision. Use INTEGER minor units or validated decimal TEXT.
3. **Boolean representation.** Cloud `boolean` has no SQLite equivalent; 0/1 INTEGER conversion must be explicit, especially when serializing `local_entities.payload` (which should keep JSON booleans if it is stored as JSON text).
4. **JSONB validation.** SQLite accepts any TEXT. Without `json_valid` checks, a malformed payload can be stored locally and break the sync worker when it is sent upstream.
5. **Defaults and server-side generation.** Cloud columns default to `CURRENT_TIMESTAMP` and some auth columns default to `(gen_random_uuid())::text`. SQLite has no equivalent defaults; anything server-generated must never be invented by the client (for example refresh-token IDs).
6. **No change tracking on the cloud side.** Many cloud tables have no `updatedAt` (for example `Payment`, `OrderItem`, `OrderItemAddon`, `AddonGroup`, `MenuVariant`, `KitchenTicket`, `AuditLog`, `RolePermission`, `PasswordResetOtp`, `Invoice`, `Refund`) and only a few have `deletedAt` (`User`, `Restaurant`, `Branch`, `MenuCategory`, `MenuItem`, `Customer`, `Order`, `EnterpriseRecord`). Incremental pull by timestamp is therefore unreliable, and hard deletes are invisible. A monotonic cloud change log is required (see `SUPABASE_MIGRATION_PLAN.md`).
7. **No relational parity locally.** The desktop schema has infrastructure tables only; business data lives in `local_entities.payload` or `local_orders.payload` as JSON. The cloud has 88 foreign keys; SQLite declares none. Referential integrity is entirely the application's responsibility.
8. **Order aggregate shape.** `local_orders.payload` is one aggregate, while the cloud stores `Order` + `OrderItem` + `OrderItemAddon` + `OrderSplit`. The (de)serialization contract must be explicit and versioned, and `Order.clientId` is the only cloud-side idempotency key for it.
9. **Payment idempotency.** Locally, `offline_operations.idempotency_key` and `payload_hash` are UNIQUE. In the cloud, `Payment` has no idempotency column and no unique index on `reference`. Replaying a queued payment can duplicate a payment row.
10. **Sync cursor types.** `sync_inbox.seq` is a client-assigned INTEGER with a UNIQUE index; there is no cloud sequence it corresponds to. `sync_checkpoints.value` is TEXT. A cloud change log sequence should be BIGINT and stored as TEXT/INTEGER consistently.
11. **Nullable vs NOT NULL.** The cloud mixes nullable and NOT NULL columns (see `EXISTING_SUPABASE_SCHEMA.md`); the local schema is mostly NOT NULL with defaults. Mirroring a nullable cloud column into a NOT NULL local column without a default will fail.
12. **Soft deletes.** Cloud `deletedAt` is nullable and only present on some tables. Local tables have no tombstone column; a deleted cloud row must be represented in the JSON payload or the change log, not inferred.
13. **ID generation for auth tables.** `RefreshToken.id`, `tokenHash` and `familyId` default to `gen_random_uuid()::text` in PostgreSQL. The desktop must never fabricate these values.

## Missing local business tables vs cloud

None of the 71 cloud business tables exist as relational SQLite tables locally. `local_entities`
is a generic `(entity_type, entity_id, version, payload)` mirror, not a schema. Grouped, the
cloud tables with no local counterpart are:

- **Identity/tenancy:** User, Role, Permission, RolePermission, PageAccessGrant, Tenant, RefreshToken, PasswordResetOtp.
- **Org/menu:** Restaurant, Branch, Floor, DiningTable, TableMergeGroup, KitchenStation, MenuCategory, MenuItem, MenuVariant, AddonGroup, Addon, MenuItemAddonGroup, MenuAvailabilitySchedule, BranchMenuPrice.
- **Orders/finance:** Order, OrderItem, OrderItemAddon, OrderSplit, Payment, Invoice, Refund, KitchenTicket, PosDraft, IdempotencyKey, Shift, Attendance.
- **Customers/loyalty:** Customer, Feedback, LoyaltyConfig, LoyaltyProgramConfig, LoyaltyTransaction, Discount, TaxConfig, Reservation.
- **Inventory/purchasing:** Ingredient, Inventory, IngredientBatch, BatchUsage, PurchaseOrder, PurchaseOrderItem, StockAdjustment, WasteRecord, Supplier, Recipe, RecipeItem.
- **Audit/settings:** AuditLog, Notification, Setting.
- **Enterprise/SaaS/workflow:** EnterpriseRecord, FeatureGrant, CreditBalance, Plan, PlanFeature, Subscription, UsageRecord, WorkflowRule, WorkflowRun, WorkflowApproval, ApprovalRequest, ScheduledTask, IntegrationConnection, IntegrationLog.

The only cloud-side tables with a conceptual local counterpart are `AuditLog` (local
`sync_audit_logs` is a sync log, not a business audit log), `RegisteredDevice` (local
`sync_devices`), and `IdempotencyKey` (local `offline_operations.idempotency_key`). They are not
row-compatible.

## Missing local indexes

The local schema indexes only the hot sync paths. Potentially missing (report only, no change
proposed):

- `local_orders(status)` and `local_orders(created_at)` for queue scans and retention.
- `local_entities(updated_at)` and `local_entities(entity_type, updated_at)` for incremental mirror reads.
- `sync_batches(direction, started_at)` and `sync_batches(started_at)`.
- `sync_health_history(captured_at)` for pruning history.
- `sync_audit_logs(created_at)`.
- `sync_reconciliation_jobs(status)`.
- `sync_devices(status)` and `sync_devices(last_heartbeat)`.
- No indexes are declared on `local_entities` beyond its composite primary key.

## Compatibility summary

| Area | Status |
|---|---|
| IDs | Compatible (TEXT on both sides). |
| Booleans / integers | Compatible with explicit 0/1 conversion. |
| Money | Incompatible without a convention (INTEGER minor units or validated TEXT). |
| Timestamps | Compatible only with an enforced UTC TEXT convention. |
| JSON | Compatible as TEXT if validated. |
| Change tracking | Incompatible: cloud lacks `updatedAt`/tombstones on many tables. |
| Relational integrity | Incompatible: 88 cloud FKs vs none locally. |
| Business schema coverage | Local is sync infrastructure only; business data is JSON payloads. |
