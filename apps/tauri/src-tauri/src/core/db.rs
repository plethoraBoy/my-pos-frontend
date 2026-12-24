use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use uuid::Uuid;

const MIGRATION_001: &str = include_str!("../../migrations/001_offline.sql");
const MIGRATION_002: &str = include_str!("../../migrations/002_sync.sql");

/// Bump when adding a migration. Existing installs are upgraded in order.
pub const SCHEMA_VERSION: i64 = 2;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Operation {
    pub id: String,
    pub kind: String,
    pub method: String,
    pub path: String,
    pub payload: serde_json::Value,
    pub idempotency_key: String,
    pub status: String,
    pub attempts: i64,
    pub last_error: Option<String>,
    pub created_at: String,
    pub next_attempt_at: String,
    pub confirmed_at: Option<String>,
    #[serde(default)]
    pub entity_type: Option<String>,
    #[serde(default)]
    pub entity_id: Option<String>,
    #[serde(default)]
    pub last_attempt_at: Option<String>,
    #[serde(default)]
    pub completed_at: Option<String>,
    #[serde(default)]
    pub error_category: Option<String>,
    #[serde(default)]
    pub lease_owner: Option<String>,
    #[serde(default)]
    pub lease_expires_at: Option<String>,
    #[serde(default)]
    pub batch_id: Option<String>,
    #[serde(default)]
    pub server_response: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
pub struct SyncCounts {
    pub pending: i64,
    pub synced: i64,
    pub failed: i64,
    pub conflicts: i64,
    pub processing: i64,
    pub dead_letter: i64,
}

#[derive(Debug, Clone)]
pub struct NewOperation {
    pub kind: String,
    pub method: String,
    pub path: String,
    pub payload: serde_json::Value,
    pub idempotency_key: Option<String>,
}

pub struct Database {
    pub(crate) conn: Mutex<Connection>,
}

impl Database {
    /// Opens (or creates) the operational database, applying pending migrations.
    /// The file is backed up before any schema upgrade so a failed migration can
    /// never destroy pending transactions.
    pub fn open(path: &Path) -> Result<Self, String> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("create data dir: {e}"))?;
        }
        let conn = Connection::open(path).map_err(|e| format!("open database: {e}"))?;
        conn.execute_batch(
            "PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;",
        )
        .map_err(|e| format!("configure database: {e}"))?;
        migrate(&conn, path)?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub fn path(&self) -> PathBuf {
        PathBuf::from(self.conn.lock().unwrap().path().unwrap_or_default())
    }

    pub fn schema_version(&self) -> i64 {
        self.conn
            .lock()
            .unwrap()
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .unwrap_or(0)
    }

    /// SQLite's own consistency check. Returns "ok" or the first problem found.
    pub fn integrity_check(&self) -> Result<String, String> {
        let conn = self.conn.lock().unwrap();
        let result: String = conn
            .query_row("PRAGMA integrity_check", [], |row| row.get(0))
            .map_err(|e| format!("integrity check: {e}"))?;
        Ok(result)
    }

    /// Copies the database next to itself using SQLite's backup API (WAL-safe).
    pub fn backup(&self) -> Result<PathBuf, String> {
        let path = self.path();
        let target = path.with_extension(format!(
            "backup-{}.sqlite",
            Utc::now().format("%Y%m%d%H%M%S")
        ));
        let conn = self.conn.lock().unwrap();
        conn.backup(rusqlite::DatabaseName::Main, &target, None)
            .map_err(|e| format!("backup database: {e}"))?;
        Ok(target)
    }

    pub fn enqueue(&self, input: NewOperation) -> Result<Operation, String> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn
            .transaction()
            .map_err(|e| format!("transaction: {e}"))?;
        let op = insert_operation(&tx, input)?;
        tx.commit().map_err(|e| format!("commit: {e}"))?;
        Ok(op)
    }

    /// Order creation and its outbox row commit together; a crash cannot leave one without the other.
    pub fn enqueue_order(&self, input: NewOperation, local_id: &str) -> Result<Operation, String> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn
            .transaction()
            .map_err(|e| format!("transaction: {e}"))?;
        let op = insert_operation(&tx, input)?;
        tx.execute(
            "INSERT INTO local_orders (id, payload, status, created_at) VALUES (?1, ?2, 'pending', ?3)",
            params![local_id, op.payload.to_string(), op.created_at],
        )
        .map_err(|e| format!("insert local order: {e}"))?;
        tx.commit().map_err(|e| format!("commit: {e}"))?;
        Ok(op)
    }

    pub fn mark_order_confirmed(&self, local_id: &str) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE local_orders SET status='synced', confirmed_at=?1 WHERE id=?2",
            params![Utc::now().to_rfc3339(), local_id],
        )
        .map_err(|e| format!("confirm order: {e}"))?;
        Ok(())
    }

    pub fn local_orders(&self) -> Result<Vec<serde_json::Value>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare("SELECT id, payload, status, created_at, confirmed_at FROM local_orders ORDER BY created_at DESC LIMIT 200")
            .map_err(|e| format!("prepare: {e}"))?;
        let rows = stmt
            .query_map([], |row| {
                Ok(serde_json::json!({
                    "id": row.get::<_, String>(0)?,
                    "payload": serde_json::from_str::<serde_json::Value>(&row.get::<_, String>(1)?).unwrap_or_default(),
                    "status": row.get::<_, String>(2)?,
                    "createdAt": row.get::<_, String>(3)?,
                    "confirmedAt": row.get::<_, Option<String>>(4)?,
                }))
            })
            .map_err(|e| format!("query: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("rows: {e}"))
    }

    pub fn pending(&self, limit: i64) -> Result<Vec<Operation>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare(
                "SELECT id, kind, method, path, payload, idempotency_key, status, attempts,
                        last_error, created_at, next_attempt_at, confirmed_at,
                        entity_type, entity_id, last_attempt_at, completed_at, error_category,
                        lease_owner, lease_expires_at, batch_id, server_response
                 FROM offline_operations
                 WHERE status IN ('pending','retry')
                   AND next_attempt_at <= ?1
                   AND (lease_expires_at IS NULL OR lease_expires_at <= ?1)
                 ORDER BY created_at ASC LIMIT ?2",
            )
            .map_err(|e| format!("prepare: {e}"))?;
        let now = Utc::now().to_rfc3339();
        let rows = stmt
            .query_map(params![now, limit], map_operation)
            .map_err(|e| format!("query: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("rows: {e}"))
    }

    /// Atomically leases due outbox rows to one worker. A second worker (or a
    /// crashed first worker after lease expiry) can never process the same row
    /// concurrently, and a leased row is never lost if the process dies.
    pub fn claim_batch(
        &self,
        owner: &str,
        limit: i64,
        lease_seconds: i64,
    ) -> Result<Vec<Operation>, String> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn
            .transaction()
            .map_err(|e| format!("transaction: {e}"))?;
        let now = Utc::now();
        let now_text = now.to_rfc3339();
        let lease_until = (now + chrono::Duration::seconds(lease_seconds)).to_rfc3339();
        let ids: Vec<String> = {
            let mut stmt = tx
                .prepare(
                    "SELECT id FROM offline_operations
                     WHERE status IN ('pending','retry')
                       AND next_attempt_at <= ?1
                       AND (lease_expires_at IS NULL OR lease_expires_at <= ?1)
                     ORDER BY created_at ASC LIMIT ?2",
                )
                .map_err(|e| format!("prepare: {e}"))?;
            let rows = stmt
                .query_map(params![now_text, limit], |row| row.get::<_, String>(0))
                .map_err(|e| format!("query: {e}"))?;
            rows.collect::<Result<Vec<_>, _>>()
                .map_err(|e| format!("rows: {e}"))?
        };
        for id in &ids {
            tx.execute(
                "UPDATE offline_operations
                 SET status='processing', lease_owner=?1, lease_expires_at=?2, last_attempt_at=?3
                 WHERE id=?4",
                params![owner, lease_until, now_text, id],
            )
            .map_err(|e| format!("lease operation: {e}"))?;
        }
        let claimed = load_operations(&tx, &ids)?;
        tx.commit().map_err(|e| format!("commit: {e}"))?;
        Ok(claimed)
    }

    pub fn complete(
        &self,
        id: &str,
        server_response: Option<&str>,
        duration_ms: i64,
    ) -> Result<(), String> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn
            .transaction()
            .map_err(|e| format!("transaction: {e}"))?;
        let now = Utc::now().to_rfc3339();
        let attempt: i64 = tx
            .query_row(
                "SELECT attempts FROM offline_operations WHERE id=?1",
                params![id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| format!("load attempt: {e}"))?
            .unwrap_or(0);
        tx.execute(
            "INSERT INTO sync_event_attempts
                (id, event_id, direction, attempt, status, duration_ms, attempted_at)
             VALUES (?1, ?2, 'outbound', ?3, 'success', ?4, ?5)",
            params![
                Uuid::new_v4().to_string(),
                id,
                attempt + 1,
                duration_ms,
                now
            ],
        )
        .map_err(|e| format!("record attempt: {e}"))?;
        tx.execute(
            "UPDATE offline_operations
             SET status='synced', last_error=NULL, error_category=NULL, confirmed_at=?1,
                 completed_at=?1, lease_owner=NULL, lease_expires_at=NULL,
                 server_response=?2, attempts=attempts+1
             WHERE id=?3",
            params![now, server_response, id],
        )
        .map_err(|e| format!("complete operation: {e}"))?;
        tx.commit().map_err(|e| format!("commit: {e}"))?;
        Ok(())
    }

    /// Records a failed attempt and schedules the next one. `status` is one of
    /// retry / failed / conflict / dead_letter.
    pub fn fail_attempt(
        &self,
        id: &str,
        status: &str,
        error_category: &str,
        error_detail: &str,
        retry_at: Option<&str>,
        duration_ms: i64,
    ) -> Result<(), String> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn
            .transaction()
            .map_err(|e| format!("transaction: {e}"))?;
        let now = Utc::now().to_rfc3339();
        let direction = "outbound";
        let attempt: i64 = tx
            .query_row(
                "SELECT attempts FROM offline_operations WHERE id=?1",
                params![id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| format!("load attempt: {e}"))?
            .unwrap_or(0);
        tx.execute(
            "INSERT INTO sync_event_attempts
                (id, event_id, direction, attempt, status, error_category, error_detail, duration_ms, attempted_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                Uuid::new_v4().to_string(),
                id,
                direction,
                attempt + 1,
                status,
                error_category,
                sanitize(error_detail),
                duration_ms,
                now
            ],
        )
        .map_err(|e| format!("record attempt: {e}"))?;
        tx.execute(
            "UPDATE offline_operations
             SET status=?1, last_error=?2, error_category=?3, attempts=attempts+1,
                 last_attempt_at=?4, next_attempt_at=COALESCE(?5, next_attempt_at),
                 lease_owner=NULL, lease_expires_at=NULL
             WHERE id=?6",
            params![
                status,
                sanitize(error_detail),
                error_category,
                now,
                retry_at,
                id
            ],
        )
        .map_err(|e| format!("update operation: {e}"))?;
        tx.commit().map_err(|e| format!("commit: {e}"))?;
        Ok(())
    }

    /// Returns abandoned processing rows to the retry queue. This is the crash
    /// recovery path: a lease that expired without a completion is not failed,
    /// it is retried.
    pub fn recover_expired_leases(&self) -> Result<usize, String> {
        let conn = self.conn.lock().unwrap();
        let now = Utc::now().to_rfc3339();
        let changed = conn
            .execute(
                "UPDATE offline_operations
                 SET status='retry', lease_owner=NULL, lease_expires_at=NULL,
                     last_error='processing lease expired; requeued', error_category='PROCESS_LEASE_EXPIRED'
                 WHERE status='processing' AND lease_expires_at IS NOT NULL AND lease_expires_at <= ?1",
                params![now],
            )
            .map_err(|e| format!("recover leases: {e}"))?;
        Ok(changed)
    }

    pub fn list(&self, limit: i64) -> Result<Vec<Operation>, String> {
        self.outbox_page(&[], limit, 0)
    }

    /// Bounded, filtered outbox page used by the monitoring API.
    pub fn outbox_page(
        &self,
        statuses: &[&str],
        limit: i64,
        offset: i64,
    ) -> Result<Vec<Operation>, String> {
        let conn = self.conn.lock().unwrap();
        let (filter, args) = status_filter(statuses);
        let sql = format!(
            "SELECT id, kind, method, path, payload, idempotency_key, status, attempts,
                    last_error, created_at, next_attempt_at, confirmed_at,
                    entity_type, entity_id, last_attempt_at, completed_at, error_category,
                    lease_owner, lease_expires_at, batch_id, server_response
             FROM offline_operations
             WHERE {filter}
             ORDER BY created_at DESC LIMIT ?{} OFFSET ?{}",
            args.len() + 1,
            args.len() + 2
        );
        let mut stmt = conn.prepare(&sql).map_err(|e| format!("prepare: {e}"))?;
        let mut values: Vec<&dyn rusqlite::ToSql> =
            args.iter().map(|a| a as &dyn rusqlite::ToSql).collect();
        values.push(&limit);
        values.push(&offset);
        let rows = stmt
            .query_map(rusqlite::params_from_iter(values), map_operation)
            .map_err(|e| format!("query: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("rows: {e}"))
    }

    pub fn outbox_count(&self, statuses: &[&str]) -> Result<i64, String> {
        let conn = self.conn.lock().unwrap();
        let (filter, args) = status_filter(statuses);
        let sql = format!("SELECT COUNT(*) FROM offline_operations WHERE {filter}");
        let mut stmt = conn.prepare(&sql).map_err(|e| format!("prepare: {e}"))?;
        let values: Vec<&dyn rusqlite::ToSql> =
            args.iter().map(|a| a as &dyn rusqlite::ToSql).collect();
        stmt.query_row(rusqlite::params_from_iter(values), |row| row.get(0))
            .map_err(|e| format!("count outbox: {e}"))
    }

    /// Processing rows whose lease expired are genuinely abandoned work, not
    /// merely old queue entries.
    pub fn outbox_stuck(&self, limit: i64) -> Result<Vec<Operation>, String> {
        let conn = self.conn.lock().unwrap();
        let now = Utc::now().to_rfc3339();
        let mut stmt = conn
            .prepare(
                "SELECT id, kind, method, path, payload, idempotency_key, status, attempts,
                        last_error, created_at, next_attempt_at, confirmed_at,
                        entity_type, entity_id, last_attempt_at, completed_at, error_category,
                        lease_owner, lease_expires_at, batch_id, server_response
                 FROM offline_operations
                 WHERE status='processing' AND (lease_expires_at IS NULL OR lease_expires_at <= ?1)
                 ORDER BY last_attempt_at ASC LIMIT ?2",
            )
            .map_err(|e| format!("prepare: {e}"))?;
        let rows = stmt
            .query_map(params![now, limit], map_operation)
            .map_err(|e| format!("query: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("rows: {e}"))
    }

    pub fn last_activity_at(&self) -> Result<Option<String>, String> {
        let conn = self.conn.lock().unwrap();
        conn.query_row(
            "SELECT attempted_at FROM sync_event_attempts ORDER BY attempted_at DESC LIMIT 1",
            [],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| format!("last activity: {e}"))
    }

    pub fn resolve(
        &self,
        id: &str,
        status: &str,
        error: Option<&str>,
        retry_at: Option<String>,
    ) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        let confirmed = if status == "synced" {
            Some(Utc::now().to_rfc3339())
        } else {
            None
        };
        conn.execute(
            "UPDATE offline_operations SET status=?1, last_error=?2, attempts=attempts+1,
                    next_attempt_at=COALESCE(?3, next_attempt_at), confirmed_at=COALESCE(?4, confirmed_at)
             WHERE id=?5",
            params![status, error, retry_at, confirmed, id],
        )
        .map_err(|e| format!("resolve: {e}"))?;
        Ok(())
    }

    pub fn counts(&self) -> Result<SyncCounts, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare("SELECT status, COUNT(*) FROM offline_operations GROUP BY status")
            .map_err(|e| format!("prepare: {e}"))?;
        let rows = stmt
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
            })
            .map_err(|e| format!("query: {e}"))?;
        let mut counts = SyncCounts::default();
        for row in rows {
            let (status, count) = row.map_err(|e| format!("row: {e}"))?;
            match status.as_str() {
                "pending" | "retry" => counts.pending += count,
                "processing" => counts.processing += count,
                "synced" => counts.synced += count,
                "conflict" => counts.conflicts += count,
                "dead_letter" => counts.dead_letter += count,
                "failed" => counts.failed += count,
                _ => {}
            }
        }
        Ok(counts)
    }

    pub fn remove(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        // Financial events may never be deleted silently.
        let kind: Option<String> = conn
            .query_row(
                "SELECT kind FROM offline_operations WHERE id=?1",
                params![id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| format!("load operation: {e}"))?;
        let Some(kind) = kind else { return Ok(()) };
        if matches!(kind.as_str(), "order" | "payment" | "refund") {
            return Err("financial events cannot be deleted; retry or resolve them".into());
        }
        conn.execute("DELETE FROM offline_operations WHERE id=?1", params![id])
            .map_err(|e| format!("remove operation: {e}"))?;
        Ok(())
    }

    pub fn clear(&self) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute_batch(
            "DELETE FROM offline_operations WHERE kind NOT IN ('order','payment','refund');
             DELETE FROM local_orders WHERE status='synced';",
        )
        .map_err(|e| format!("clear offline data: {e}"))?;
        Ok(())
    }

    pub fn retry(&self, id: Option<&str>) -> Result<usize, String> {
        let conn = self.conn.lock().unwrap();
        let now = Utc::now().to_rfc3339();
        let changed = match id {
            Some(id) => conn.execute(
                "UPDATE offline_operations
                 SET status='pending', next_attempt_at=?1, lease_owner=NULL, lease_expires_at=NULL
                 WHERE id=?2 AND status IN ('retry','failed','dead_letter','conflict')",
                params![now, id],
            ),
            None => conn.execute(
                "UPDATE offline_operations
                 SET status='pending', next_attempt_at=?1, lease_owner=NULL, lease_expires_at=NULL
                 WHERE status IN ('retry','failed','dead_letter')",
                params![now],
            ),
        }
        .map_err(|e| format!("retry: {e}"))?;
        Ok(changed)
    }

    /// Requeues a conflict after a human resolved it (server-wins simply drops
    /// the local change; local-wins resends it).
    pub fn resolve_outbox_conflict(&self, id: &str, send_again: bool) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        if send_again {
            conn.execute(
                "UPDATE offline_operations SET status='pending', next_attempt_at=?1,
                        lease_owner=NULL, lease_expires_at=NULL WHERE id=?2 AND status='conflict'",
                params![Utc::now().to_rfc3339(), id],
            )
        } else {
            conn.execute(
                "UPDATE offline_operations SET status='synced', completed_at=?1, confirmed_at=?1
                 WHERE id=?2 AND status='conflict'",
                params![Utc::now().to_rfc3339(), id],
            )
        }
        .map_err(|e| format!("resolve conflict: {e}"))?;
        Ok(())
    }

    pub fn state_get(&self, key: &str) -> Result<Option<String>, String> {
        let conn = self.conn.lock().unwrap();
        conn.query_row(
            "SELECT value FROM app_state WHERE key=?1",
            params![key],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| format!("get state: {e}"))
    }

    pub fn state_set(&self, key: &str, value: &str) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO app_state (key, value, updated_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at",
            params![key, value, Utc::now().to_rfc3339()],
        )
        .map_err(|e| format!("set state: {e}"))?;
        Ok(())
    }

    /// Runs a closure inside one write transaction. Used by the inbound engine so
    /// an entity update, its conflict record and the checkpoint commit together.
    pub fn with_tx<T>(
        &self,
        f: impl FnOnce(&rusqlite::Transaction<'_>) -> Result<T, String>,
    ) -> Result<T, String> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn
            .transaction()
            .map_err(|e| format!("transaction: {e}"))?;
        let value = f(&tx)?;
        tx.commit().map_err(|e| format!("commit: {e}"))?;
        Ok(value)
    }
}

fn migrate(conn: &Connection, path: &Path) -> Result<(), String> {
    let version: i64 = conn
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .map_err(|e| format!("read schema version: {e}"))?;
    if version >= SCHEMA_VERSION {
        return Ok(());
    }
    // Existing installs: back up before changing anything.
    if path.exists() && fs::metadata(path).map(|m| m.len() > 0).unwrap_or(false) {
        let target = path.with_extension(format!(
            "pre-migration-v{}-{}.sqlite",
            SCHEMA_VERSION,
            Utc::now().format("%Y%m%d%H%M%S")
        ));
        conn.backup(rusqlite::DatabaseName::Main, &target, None)
            .map_err(|e| format!("pre-migration backup: {e}"))?;
    }
    if version < 1 {
        conn.execute_batch(MIGRATION_001)
            .map_err(|e| format!("migrate database to v1: {e}"))?;
        conn.pragma_update(None, "user_version", 1)
            .map_err(|e| format!("set schema version 1: {e}"))?;
    }
    if version < 2 {
        let tx = conn
            .unchecked_transaction()
            .map_err(|e| format!("migration transaction: {e}"))?;
        tx.execute_batch(MIGRATION_002)
            .map_err(|e| format!("migrate database to v2: {e}"))?;
        tx.pragma_update(None, "user_version", SCHEMA_VERSION)
            .map_err(|e| format!("set schema version 2: {e}"))?;
        tx.commit().map_err(|e| format!("commit migration: {e}"))?;
    }
    Ok(())
}

/// Strips anything that looks like a credential before an error is stored,
/// logged or shown in the monitoring UI.
pub fn sanitize(detail: &str) -> String {
    let mut out = String::with_capacity(detail.len().min(500));
    let mut redact_next = false;
    for token in detail.split_whitespace() {
        if out.len() >= 500 {
            break;
        }
        let lower = token.to_ascii_lowercase();
        let credential_follows = lower == "bearer" || lower.ends_with("authorization:");
        let secret = redact_next
            || lower.starts_with("eyj") // JWT
            || lower.contains("service_role")
            || lower.contains("apikey=")
            || lower.contains("password=");
        redact_next = credential_follows;
        if secret || credential_follows {
            if credential_follows {
                if !out.is_empty() {
                    out.push(' ');
                }
                out.push_str(token);
            }
            continue;
        }
        if !out.is_empty() {
            out.push(' ');
        }
        out.push_str(token);
    }
    out
}

fn status_filter(statuses: &[&str]) -> (String, Vec<String>) {
    if statuses.is_empty() {
        return ("1=1".into(), Vec::new());
    }
    let placeholders = (1..=statuses.len())
        .map(|i| format!("?{i}"))
        .collect::<Vec<_>>()
        .join(",");
    (
        format!("status IN ({placeholders})"),
        statuses.iter().map(|s| s.to_string()).collect(),
    )
}

fn insert_operation(conn: &Connection, input: NewOperation) -> Result<Operation, String> {
    let now = Utc::now().to_rfc3339();
    let id = Uuid::new_v4().to_string();
    let key = input
        .idempotency_key
        .unwrap_or_else(|| Uuid::new_v4().to_string());
    let payload = input.payload.to_string();
    let hash = hex::encode(Sha256::digest(payload.as_bytes()));
    let entity_type = Some(input.kind.clone());
    let entity_id = input
        .payload
        .get("localId")
        .or_else(|| input.payload.get("id"))
        .and_then(|v| v.as_str())
        .map(str::to_string);
    conn.execute(
        "INSERT INTO offline_operations
            (id, kind, method, path, payload, idempotency_key, payload_hash, status,
             attempts, created_at, next_attempt_at, entity_type, entity_id)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'pending', 0, ?8, ?8, ?9, ?10)",
        params![
            id,
            input.kind,
            input.method,
            input.path,
            payload,
            key,
            hash,
            now,
            entity_type,
            entity_id
        ],
    )
    .map_err(|e| {
        if e.to_string().contains("UNIQUE constraint failed") {
            "duplicate operation: identical request is already queued".to_string()
        } else {
            format!("insert operation: {e}")
        }
    })?;
    Ok(Operation {
        id,
        kind: input.kind,
        method: input.method,
        path: input.path,
        payload: serde_json::from_str(&payload).unwrap_or_default(),
        idempotency_key: key,
        status: "pending".into(),
        attempts: 0,
        last_error: None,
        created_at: now.clone(),
        next_attempt_at: now,
        confirmed_at: None,
        entity_type,
        entity_id,
        last_attempt_at: None,
        completed_at: None,
        error_category: None,
        lease_owner: None,
        lease_expires_at: None,
        batch_id: None,
        server_response: None,
    })
}

fn load_operations(conn: &Connection, ids: &[String]) -> Result<Vec<Operation>, String> {
    if ids.is_empty() {
        return Ok(Vec::new());
    }
    let placeholders = ids.iter().map(|_| "?").collect::<Vec<_>>().join(",");
    let sql = format!(
        "SELECT id, kind, method, path, payload, idempotency_key, status, attempts,
                last_error, created_at, next_attempt_at, confirmed_at,
                entity_type, entity_id, last_attempt_at, completed_at, error_category,
                lease_owner, lease_expires_at, batch_id, server_response
         FROM offline_operations WHERE id IN ({placeholders}) ORDER BY created_at ASC"
    );
    let mut stmt = conn.prepare(&sql).map_err(|e| format!("prepare: {e}"))?;
    let rows = stmt
        .query_map(rusqlite::params_from_iter(ids), map_operation)
        .map_err(|e| format!("query: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("rows: {e}"))
}

fn map_operation(row: &rusqlite::Row<'_>) -> rusqlite::Result<Operation> {
    Ok(Operation {
        id: row.get(0)?,
        kind: row.get(1)?,
        method: row.get(2)?,
        path: row.get(3)?,
        payload: serde_json::from_str::<serde_json::Value>(&row.get::<_, String>(4)?)
            .unwrap_or_default(),
        idempotency_key: row.get(5)?,
        status: row.get(6)?,
        attempts: row.get(7)?,
        last_error: row.get(8)?,
        created_at: row.get(9)?,
        next_attempt_at: row.get(10)?,
        confirmed_at: row.get(11)?,
        entity_type: row.get(12)?,
        entity_id: row.get(13)?,
        last_attempt_at: row.get(14)?,
        completed_at: row.get(15)?,
        error_category: row.get(16)?,
        lease_owner: row.get(17)?,
        lease_expires_at: row.get(18)?,
        batch_id: row.get(19)?,
        server_response: row.get(20)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn db() -> Database {
        Database::open(Path::new(&format!(
            "{}/db-{}.sqlite",
            std::env::temp_dir().display(),
            Uuid::new_v4()
        )))
        .unwrap()
    }

    fn op(kind: &str, payload: &str) -> NewOperation {
        NewOperation {
            kind: kind.into(),
            method: "POST".into(),
            path: "/api/v1/orders".into(),
            payload: serde_json::from_str(payload).unwrap(),
            idempotency_key: None,
        }
    }

    #[test]
    fn enqueue_assigns_idempotency_key_and_counts_pending() {
        let db = db();
        let created = db.enqueue(op("order", r#"{"total":100}"#)).unwrap();
        assert!(!created.idempotency_key.is_empty());
        assert_eq!(created.status, "pending");
        assert_eq!(db.counts().unwrap().pending, 1);
    }

    #[test]
    fn duplicate_payload_cannot_be_enqueued_twice() {
        let db = db();
        db.enqueue(op("order", r#"{"total":100}"#)).unwrap();
        let second = db.enqueue(op("order", r#"{"total":100}"#));
        assert!(second.is_err());
        assert_eq!(db.counts().unwrap().pending, 1);
    }

    #[test]
    fn enqueue_order_is_transactional() {
        let db = db();
        let created = db
            .enqueue_order(op("order", r#"{"id":"o1"}"#), "o1")
            .unwrap();
        db.mark_order_confirmed("o1").unwrap();
        assert_eq!(db.local_orders().unwrap()[0]["status"], "synced");
        assert_eq!(db.list(10).unwrap()[0].id, created.id);
    }

    #[test]
    fn resolve_marks_synced_only_when_called_with_synced() {
        let db = db();
        let created = db.enqueue(op("order", r#"{"total":1}"#)).unwrap();
        db.resolve(
            &created.id,
            "retry",
            Some("offline"),
            Some(Utc::now().to_rfc3339()),
        )
        .unwrap();
        let counts = db.counts().unwrap();
        assert_eq!(counts.pending, 1);
        assert_eq!(counts.synced, 0);
        db.resolve(&created.id, "synced", None, None).unwrap();
        assert_eq!(db.counts().unwrap().synced, 1);
    }

    #[test]
    fn schema_migrates_to_current_version() {
        let db = db();
        assert_eq!(db.schema_version(), SCHEMA_VERSION);
        assert_eq!(db.integrity_check().unwrap(), "ok");
    }

    #[test]
    fn reopening_an_existing_database_keeps_data() {
        let path = std::env::temp_dir().join(format!("reopen-{}.sqlite", Uuid::new_v4()));
        {
            let db = Database::open(&path).unwrap();
            db.enqueue(op("order", r#"{"total":5}"#)).unwrap();
        }
        let db = Database::open(&path).unwrap();
        assert_eq!(db.counts().unwrap().pending, 1);
        assert_eq!(db.schema_version(), SCHEMA_VERSION);
    }

    #[test]
    fn claimed_rows_are_leased_and_cannot_be_claimed_twice() {
        let db = db();
        db.enqueue(op("order", r#"{"total":1}"#)).unwrap();
        db.enqueue(op("order", r#"{"total":2}"#)).unwrap();
        let first = db.claim_batch("worker-a", 10, 60).unwrap();
        assert_eq!(first.len(), 2);
        assert!(first.iter().all(|o| o.status == "processing"));
        assert!(db.claim_batch("worker-b", 10, 60).unwrap().is_empty());
    }

    #[test]
    fn expired_lease_is_recovered_not_failed() {
        let db = db();
        let created = db.enqueue(op("order", r#"{"total":1}"#)).unwrap();
        db.claim_batch("worker-a", 10, -1).unwrap();
        assert_eq!(db.counts().unwrap().processing, 1);
        assert_eq!(db.recover_expired_leases().unwrap(), 1);
        let counts = db.counts().unwrap();
        assert_eq!(counts.processing, 0);
        assert_eq!(counts.pending, 1);
        assert_eq!(counts.failed, 0);
        let again = db.claim_batch("worker-b", 10, 60).unwrap();
        assert_eq!(again.len(), 1);
        assert_eq!(again[0].id, created.id);
    }

    #[test]
    fn failed_attempt_records_history_and_retry_time() {
        let db = db();
        let created = db.enqueue(op("order", r#"{"total":1}"#)).unwrap();
        db.claim_batch("worker", 10, 60).unwrap();
        let retry_at = (Utc::now() + chrono::Duration::seconds(30)).to_rfc3339();
        db.fail_attempt(
            &created.id,
            "retry",
            "NETWORK_ERROR",
            "connection refused",
            Some(retry_at.as_str()),
            12,
        )
        .unwrap();
        let counts = db.counts().unwrap();
        assert_eq!(counts.pending, 1);
        assert_eq!(counts.processing, 0);
    }

    #[test]
    fn financial_events_cannot_be_deleted() {
        let db = db();
        let created = db.enqueue(op("payment", r#"{"total":1}"#)).unwrap();
        assert!(db.remove(&created.id).is_err());
        let other = db.enqueue(op("native_crud", r#"{"a":1}"#)).unwrap();
        assert!(db.remove(&other.id).is_ok());
    }

    #[test]
    fn sanitize_removes_tokens() {
        let text =
            "request failed Authorization: Bearer abc.def eyJhbGciOi.payload.sig password=hunter2";
        let clean = sanitize(text);
        assert!(!clean.contains("abc.def"));
        assert!(!clean.contains("eyJhbGci"));
        assert!(!clean.contains("hunter2"));
        assert!(clean.contains("request failed"));
    }
}
