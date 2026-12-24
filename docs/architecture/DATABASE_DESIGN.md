# Database design

Two databases, one logical model. SQLite is the operational store; Supabase
PostgreSQL is the cloud store. The desktop follows the existing cloud schema; it
never invents a replacement.

## SQLite (operational, always on)

Location: Tauri app data directory (`com.skyview.pos/skyview.sqlite`), WAL mode,
foreign keys on, 5 s busy timeout, one connection guarded by a mutex.

Schema version: `PRAGMA user_version` (currently `2`), applied in order from
`apps/tauri/src-tauri/migrations`. A backup is written before any upgrade.

| Table | Purpose |
| --- | --- |
| `app_state` | Key/value cache, preferences, locale |
| `offline_operations` | Durable transactional outbox: one row per pending API mutation, with idempotency key, payload hash, status, attempts, error category, lease |
| `local_orders` | Locally committed orders with confirmation status |
| `sync_inbox` | Durable inbound events (unique `seq`), payload, version, status |
| `sync_event_attempts` | Append-only attempt history for both directions |
| `sync_worker_status` | Worker heartbeat, processed/failed counters |
| `sync_checkpoints` | Durable inbound feed and sequence cursors |
| `sync_conflicts` | Detected divergences with local/cloud payloads and resolution |
| `sync_health_history` | Bounded health snapshots (max 500) |
| `sync_audit_logs` | Administrative actions |
| `sync_reconciliation_jobs` | Reconciliation runs and results |
| `sync_devices` | Device registry (id, role, branch, heartbeat) |
| `sync_batches` | Per-cycle history (attempted/succeeded/failed) |
| `local_entities` | Last applied cloud state per entity, keyed by type + id, with version |
| `sync_settings` | Allow-listed sync configuration |

### Type mapping (PostgreSQL → SQLite)

| PostgreSQL | SQLite | Rule |
| --- | --- | --- |
| UUID | TEXT | Stable identity preserved |
| TEXT | TEXT | Unchanged |
| BOOLEAN | INTEGER | 0/1 |
| INTEGER / BIGINT | INTEGER | 64-bit |
| NUMERIC | integer minor units or validated decimal TEXT | Never floating point for money |
| TIMESTAMPTZ | TEXT | RFC 3339 UTC |
| JSONB | TEXT | Validated JSON |
| UUID[] / arrays | TEXT | JSON array or normalized relationship |

## Supabase (cloud, authoritative for shared data)

71 tables in `public`, all RLS-enabled, 599 columns, 88 foreign keys. The full
inventory is in `EXISTING_SUPABASE_SCHEMA.md`; module mapping in
`SUPABASE_MODULE_MAPPING.md`; drift notes in `SCHEMA_COMPATIBILITY.md`.

No cloud synchronization tables exist today. The desktop's sync state is local
only. A backend change-log table is proposed (additive) in
`SUPABASE_MIGRATION_PLAN.md`; it has not been applied.

## Integrity rules

- A business write and its outbox row commit in one SQLite transaction
  (`enqueue_order`); a crash cannot leave one without the other.
- The inbox applies an event, a conflict record (if any) and the checkpoint in
  one transaction.
- Financial outbox rows (`order`, `payment`, `refund`) can never be deleted;
  `remove` rejects them.
- `PRAGMA integrity_check` is exposed in the Cloud Sync Center; a successful
  check can write a WAL-safe backup via the SQLite backup API.
