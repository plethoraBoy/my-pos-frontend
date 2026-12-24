-- Migration 002: synchronization, monitoring and multi-device tables.
-- Additive only. offline_operations stays the durable outbox; it is extended,
-- never renamed or recreated, so pending transactions survive the upgrade.

ALTER TABLE offline_operations ADD COLUMN entity_type TEXT;
ALTER TABLE offline_operations ADD COLUMN entity_id TEXT;
ALTER TABLE offline_operations ADD COLUMN last_attempt_at TEXT;
ALTER TABLE offline_operations ADD COLUMN completed_at TEXT;
ALTER TABLE offline_operations ADD COLUMN error_category TEXT;
ALTER TABLE offline_operations ADD COLUMN lease_owner TEXT;
ALTER TABLE offline_operations ADD COLUMN lease_expires_at TEXT;
ALTER TABLE offline_operations ADD COLUMN batch_id TEXT;
ALTER TABLE offline_operations ADD COLUMN server_response TEXT;

CREATE INDEX IF NOT EXISTS idx_offline_operations_lease
  ON offline_operations(status, lease_expires_at);
CREATE INDEX IF NOT EXISTS idx_offline_operations_entity
  ON offline_operations(entity_type, entity_id);

CREATE TABLE IF NOT EXISTS sync_inbox (
  id TEXT PRIMARY KEY,
  seq INTEGER NOT NULL UNIQUE,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  version INTEGER NOT NULL,
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  received_at TEXT NOT NULL,
  applied_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_sync_inbox_status ON sync_inbox(status, seq);

CREATE TABLE IF NOT EXISTS sync_event_attempts (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  direction TEXT NOT NULL,
  attempt INTEGER NOT NULL,
  status TEXT NOT NULL,
  error_category TEXT,
  error_code TEXT,
  error_detail TEXT,
  duration_ms INTEGER,
  attempted_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sync_attempts_event ON sync_event_attempts(event_id, attempted_at);
CREATE INDEX IF NOT EXISTS idx_sync_attempts_time ON sync_event_attempts(attempted_at);

CREATE TABLE IF NOT EXISTS sync_worker_status (
  worker TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  started_at TEXT NOT NULL,
  last_heartbeat TEXT NOT NULL,
  last_cycle_at TEXT,
  processed INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  last_error TEXT
);

CREATE TABLE IF NOT EXISTS sync_checkpoints (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_conflicts (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  local_version INTEGER,
  cloud_version INTEGER,
  local_payload TEXT,
  cloud_payload TEXT,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  resolution TEXT,
  resolved_by TEXT,
  resolved_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sync_conflicts_status ON sync_conflicts(status, created_at);

CREATE TABLE IF NOT EXISTS sync_health_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  captured_at TEXT NOT NULL,
  sqlite_ok INTEGER NOT NULL,
  cloud_reachable INTEGER NOT NULL,
  pending_out INTEGER NOT NULL,
  pending_in INTEGER NOT NULL,
  failed INTEGER NOT NULL,
  conflicts INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_audit_logs (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  actor TEXT NOT NULL,
  target TEXT,
  detail TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_reconciliation_jobs (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  status TEXT NOT NULL,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  result TEXT,
  error TEXT
);

CREATE TABLE IF NOT EXISTS sync_devices (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  branch_id TEXT,
  restaurant_id TEXT,
  status TEXT NOT NULL,
  registered_at TEXT NOT NULL,
  last_heartbeat TEXT,
  sync_state TEXT
);

CREATE TABLE IF NOT EXISTS sync_batches (
  id TEXT PRIMARY KEY,
  direction TEXT NOT NULL,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  attempted INTEGER NOT NULL DEFAULT 0,
  succeeded INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  result TEXT
);

-- Inbound mirror of cloud entities, keyed by stable identity and version.
CREATE TABLE IF NOT EXISTS local_entities (
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (entity_type, entity_id)
);

CREATE TABLE IF NOT EXISTS sync_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
