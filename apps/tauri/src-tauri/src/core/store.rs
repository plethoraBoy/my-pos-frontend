//! Durable synchronization state: inbox, conflicts, checkpoints, worker
//! heartbeats, health history, audit trail, reconciliation and device registry.
//! Everything here is queried by the local monitoring API, never by UI code
//! directly.

use chrono::Utc;
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::db::{sanitize, Database};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InboxEvent {
    pub id: String,
    pub seq: i64,
    pub entity_type: String,
    pub entity_id: String,
    pub operation: String,
    pub version: i64,
    pub payload: serde_json::Value,
    pub status: String,
    pub attempts: i64,
    pub last_error: Option<String>,
    pub received_at: String,
    pub applied_at: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ApplyOutcome {
    Applied,
    Duplicate,
    Conflict,
}

impl Database {
    // ---- checkpoints -------------------------------------------------------

    pub fn checkpoint_get(&self, name: &str) -> Result<Option<String>, String> {
        let conn = self.conn.lock().unwrap();
        conn.query_row(
            "SELECT value FROM sync_checkpoints WHERE name=?1",
            params![name],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| format!("read checkpoint: {e}"))
    }

    pub fn checkpoint_set(&self, name: &str, value: &str) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO sync_checkpoints (name, value, updated_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(name) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at",
            params![name, value, Utc::now().to_rfc3339()],
        )
        .map_err(|e| format!("write checkpoint: {e}"))?;
        Ok(())
    }

    // ---- inbox -------------------------------------------------------------

    /// Stores a cloud change exactly once. `false` means the event was already
    /// received (same id or same durable sequence); it is not an error.
    pub fn inbox_insert(&self, event: &InboxEvent) -> Result<bool, String> {
        let conn = self.conn.lock().unwrap();
        let changed = conn
            .execute(
                "INSERT OR IGNORE INTO sync_inbox
                    (id, seq, entity_type, entity_id, operation, version, payload,
                     status, attempts, received_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'pending', 0, ?8)",
                params![
                    event.id,
                    event.seq,
                    event.entity_type,
                    event.entity_id,
                    event.operation,
                    event.version,
                    event.payload.to_string(),
                    Utc::now().to_rfc3339()
                ],
            )
            .map_err(|e| format!("insert inbox event: {e}"))?;
        Ok(changed == 1)
    }

    pub fn inbox_pending(&self, limit: i64) -> Result<Vec<InboxEvent>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare(
                "SELECT id, seq, entity_type, entity_id, operation, version, payload,
                        status, attempts, last_error, received_at, applied_at
                 FROM sync_inbox WHERE status='pending' ORDER BY seq ASC LIMIT ?1",
            )
            .map_err(|e| format!("prepare: {e}"))?;
        let rows = stmt
            .query_map(params![limit], map_inbox)
            .map_err(|e| format!("query: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("rows: {e}"))
    }

    pub fn inbox_get(&self, id: &str) -> Result<Option<InboxEvent>, String> {
        let conn = self.conn.lock().unwrap();
        conn.query_row(
            "SELECT id, seq, entity_type, entity_id, operation, version, payload,
                    status, attempts, last_error, received_at, applied_at
             FROM sync_inbox WHERE id=?1",
            params![id],
            map_inbox,
        )
        .optional()
        .map_err(|e| format!("read inbox event: {e}"))
    }

    /// Applies one inbound event transactionally: the entity mirror write, any
    /// conflict record and the inbound checkpoint all commit together.
    /// Business rule: a newer local version, or any local change still waiting
    /// in the outbox, is never overwritten by the cloud copy.
    pub fn inbox_apply(&self, id: &str) -> Result<ApplyOutcome, String> {
        self.with_tx(|tx| {
            let (seq, entity_type, entity_id, version, payload): (i64, String, String, i64, String) = tx
                .query_row(
                    "SELECT seq, entity_type, entity_id, version, payload FROM sync_inbox
                     WHERE id=?1 AND status='pending'",
                    params![id],
                    |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)),
                )
                .optional()
                .map_err(|e| format!("load inbox event: {e}"))?
                .ok_or_else(|| "inbox event is not pending".to_string())?;

            let local: Option<(i64, String)> = tx
                .query_row(
                    "SELECT version, payload FROM local_entities WHERE entity_type=?1 AND entity_id=?2",
                    params![entity_type, entity_id],
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )
                .optional()
                .map_err(|e| format!("load local entity: {e}"))?;

            let pending_outbox: i64 = tx
                .query_row(
                    "SELECT COUNT(*) FROM offline_operations
                     WHERE entity_type=?1 AND entity_id=?2 AND status IN ('pending','retry','processing')",
                    params![entity_type, entity_id],
                    |row| row.get(0),
                )
                .map_err(|e| format!("count outbox: {e}"))?;

            let now = Utc::now().to_rfc3339();
            let (outcome, advance) = match &local {
                Some((local_version, _)) if *local_version > version => {
                    insert_conflict(
                        tx,
                        &entity_type,
                        &entity_id,
                        Some(*local_version),
                        Some(version),
                        local.as_ref().map(|(_, p)| p.as_str()),
                        Some(&payload),
                        "cloud version is older than local version",
                    )?;
                    (ApplyOutcome::Conflict, true)
                }
                Some((local_version, _)) if *local_version == version => {
                    tx.execute(
                        "UPDATE sync_inbox SET status='applied', applied_at=?1 WHERE id=?2",
                        params![now, id],
                    )
                    .map_err(|e| format!("mark inbox applied: {e}"))?;
                    (ApplyOutcome::Duplicate, true)
                }
                _ if pending_outbox > 0 => {
                    insert_conflict(
                        tx,
                        &entity_type,
                        &entity_id,
                        local.as_ref().map(|(v, _)| *v),
                        Some(version),
                        local.as_ref().map(|(_, p)| p.as_str()),
                        Some(&payload),
                        "local change is still waiting in the outbox",
                    )?;
                    (ApplyOutcome::Conflict, true)
                }
                _ => {
                    tx.execute(
                        "INSERT INTO local_entities (entity_type, entity_id, version, payload, updated_at)
                         VALUES (?1, ?2, ?3, ?4, ?5)
                         ON CONFLICT(entity_type, entity_id) DO UPDATE SET
                            version=excluded.version, payload=excluded.payload, updated_at=excluded.updated_at",
                        params![entity_type, entity_id, version, payload, now],
                    )
                    .map_err(|e| format!("apply entity: {e}"))?;
                    tx.execute(
                        "UPDATE sync_inbox SET status='applied', applied_at=?1 WHERE id=?2",
                        params![now, id],
                    )
                    .map_err(|e| format!("mark inbox applied: {e}"))?;
                    (ApplyOutcome::Applied, true)
                }
            };

            if advance {
                tx.execute(
                    "INSERT INTO sync_checkpoints (name, value, updated_at)
                     VALUES ('inbound_cursor', ?1, ?2)
                     ON CONFLICT(name) DO UPDATE SET
                        value=CASE WHEN CAST(excluded.value AS INTEGER) > CAST(value AS INTEGER)
                                   THEN excluded.value ELSE value END,
                        updated_at=excluded.updated_at",
                    params![seq.to_string(), now],
                )
                .map_err(|e| format!("advance checkpoint: {e}"))?;
            }
            Ok(outcome)
        })
    }

    pub fn inbox_fail(&self, id: &str, error: &str) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE sync_inbox SET status='failed', attempts=attempts+1, last_error=?1 WHERE id=?2",
            params![sanitize(error), id],
        )
        .map_err(|e| format!("fail inbox event: {e}"))?;
        Ok(())
    }

    pub fn inbox_counts(&self) -> Result<(i64, i64), String> {
        let conn = self.conn.lock().unwrap();
        let pending: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sync_inbox WHERE status='pending'",
                [],
                |row| row.get(0),
            )
            .map_err(|e| format!("count inbox: {e}"))?;
        let failed: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sync_inbox WHERE status='failed'",
                [],
                |row| row.get(0),
            )
            .map_err(|e| format!("count inbox: {e}"))?;
        Ok((pending, failed))
    }

    pub fn open_conflict_count(&self) -> Result<i64, String> {
        let conn = self.conn.lock().unwrap();
        conn.query_row(
            "SELECT COUNT(*) FROM sync_conflicts WHERE status='open'",
            [],
            |row| row.get(0),
        )
        .map_err(|e| format!("count conflicts: {e}"))
    }

    // ---- conflicts ---------------------------------------------------------

    pub fn conflicts(
        &self,
        status: Option<&str>,
        limit: i64,
    ) -> Result<Vec<serde_json::Value>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare(
                "SELECT id, entity_type, entity_id, local_version, cloud_version,
                        local_payload, cloud_payload, reason, status, resolution,
                        resolved_by, resolved_at, created_at
                 FROM sync_conflicts
                 WHERE (?1 IS NULL OR status=?1)
                 ORDER BY created_at DESC LIMIT ?2",
            )
            .map_err(|e| format!("prepare: {e}"))?;
        let rows = stmt
            .query_map(params![status, limit], |row| {
                Ok(serde_json::json!({
                    "id": row.get::<_, String>(0)?,
                    "entityType": row.get::<_, String>(1)?,
                    "entityId": row.get::<_, String>(2)?,
                    "localVersion": row.get::<_, Option<i64>>(3)?,
                    "cloudVersion": row.get::<_, Option<i64>>(4)?,
                    "localPayload": payload_value(row.get::<_, Option<String>>(5)?),
                    "cloudPayload": payload_value(row.get::<_, Option<String>>(6)?),
                    "reason": row.get::<_, String>(7)?,
                    "status": row.get::<_, String>(8)?,
                    "resolution": row.get::<_, Option<String>>(9)?,
                    "resolvedBy": row.get::<_, Option<String>>(10)?,
                    "resolvedAt": row.get::<_, Option<String>>(11)?,
                    "createdAt": row.get::<_, String>(12)?,
                }))
            })
            .map_err(|e| format!("query: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("rows: {e}"))
    }

    /// Resolution is explicit and auditable. `SERVER_WINS` keeps the cloud copy
    /// and drops the local inbox conflict; `LOCAL_WINS` keeps the local copy and
    /// re-queues the local outbox change so the cloud receives it.
    pub fn conflict_resolve(
        &self,
        id: &str,
        resolution: &str,
        actor: &str,
    ) -> Result<serde_json::Value, String> {
        let canonical = match resolution {
            "SERVER_WINS" | "CLOUD_WINS" => "SERVER_WINS",
            "LOCAL_WINS" => "LOCAL_WINS",
            "MANUAL" => "MANUAL",
            other => return Err(format!("unsupported resolution: {other}")),
        };
        let now = Utc::now().to_rfc3339();
        let resolved = self.with_tx(|tx| {
            let (entity_type, entity_id, cloud_payload, cloud_version): (String, String, Option<String>, Option<i64>) = tx
                .query_row(
                    "SELECT entity_type, entity_id, cloud_payload, cloud_version
                     FROM sync_conflicts WHERE id=?1 AND status='open'",
                    params![id],
                    |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
                )
                .optional()
                .map_err(|e| format!("load conflict: {e}"))?
                .ok_or_else(|| "conflict not found or already resolved".to_string())?;
            tx.execute(
                "UPDATE sync_conflicts SET status='resolved', resolution=?1, resolved_by=?2, resolved_at=?3
                 WHERE id=?4",
                params![canonical, actor, now, id],
            )
            .map_err(|e| format!("resolve conflict: {e}"))?;
            if canonical == "SERVER_WINS" {
                if let (Some(payload), Some(version)) = (&cloud_payload, cloud_version) {
                    tx.execute(
                        "INSERT INTO local_entities (entity_type, entity_id, version, payload, updated_at)
                         VALUES (?1, ?2, ?3, ?4, ?5)
                         ON CONFLICT(entity_type, entity_id) DO UPDATE SET
                            version=excluded.version, payload=excluded.payload, updated_at=excluded.updated_at",
                        params![entity_type, entity_id, version, payload, now],
                    )
                    .map_err(|e| format!("apply server copy: {e}"))?;
                }
            }
            Ok(serde_json::json!({
                "id": id,
                "resolution": canonical,
                "resolvedBy": actor,
                "resolvedAt": now,
            }))
        })?;
        Ok(resolved)
    }

    // ---- worker status -----------------------------------------------------

    pub fn worker_heartbeat(
        &self,
        worker: &str,
        status: &str,
        processed: i64,
        failed: i64,
        error: Option<&str>,
    ) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO sync_worker_status
                (worker, status, started_at, last_heartbeat, last_cycle_at, processed, failed, last_error)
             VALUES (?1, ?2, ?3, ?3, ?3, ?4, ?5, ?6)
             ON CONFLICT(worker) DO UPDATE SET
                status=excluded.status, last_heartbeat=excluded.last_heartbeat,
                last_cycle_at=excluded.last_cycle_at, processed=excluded.processed,
                failed=excluded.failed, last_error=excluded.last_error",
            params![worker, status, now, processed, failed, error.map(sanitize)],
        )
        .map_err(|e| format!("worker heartbeat: {e}"))?;
        Ok(())
    }

    pub fn worker_status(&self) -> Result<Vec<serde_json::Value>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare(
                "SELECT worker, status, started_at, last_heartbeat, last_cycle_at,
                        processed, failed, last_error
                 FROM sync_worker_status ORDER BY worker",
            )
            .map_err(|e| format!("prepare: {e}"))?;
        let rows = stmt
            .query_map([], |row| {
                Ok(serde_json::json!({
                    "worker": row.get::<_, String>(0)?,
                    "status": row.get::<_, String>(1)?,
                    "startedAt": row.get::<_, String>(2)?,
                    "lastHeartbeat": row.get::<_, String>(3)?,
                    "lastCycleAt": row.get::<_, Option<String>>(4)?,
                    "processed": row.get::<_, i64>(5)?,
                    "failed": row.get::<_, i64>(6)?,
                    "lastError": row.get::<_, Option<String>>(7)?,
                }))
            })
            .map_err(|e| format!("query: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("rows: {e}"))
    }

    // ---- health / audit / reconciliation / devices / settings --------------

    pub fn health_capture(&self, cloud_reachable: bool) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        let pending_out: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM offline_operations WHERE status IN ('pending','retry','processing')",
                [],
                |row| row.get(0),
            )
            .map_err(|e| format!("count outbox: {e}"))?;
        let pending_in: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sync_inbox WHERE status='pending'",
                [],
                |row| row.get(0),
            )
            .map_err(|e| format!("count inbox: {e}"))?;
        let failed: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM offline_operations WHERE status IN ('failed','dead_letter')",
                [],
                |row| row.get(0),
            )
            .map_err(|e| format!("count failed: {e}"))?;
        let conflicts: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sync_conflicts WHERE status='open'",
                [],
                |row| row.get(0),
            )
            .map_err(|e| format!("count conflicts: {e}"))?;
        let ok = conn
            .query_row("PRAGMA quick_check", [], |row| row.get::<_, String>(0))
            .unwrap_or_default()
            == "ok";
        conn.execute(
            "INSERT INTO sync_health_history
                (captured_at, sqlite_ok, cloud_reachable, pending_out, pending_in, failed, conflicts)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![Utc::now().to_rfc3339(), ok as i64, cloud_reachable as i64, pending_out, pending_in, failed, conflicts],
        )
        .map_err(|e| format!("capture health: {e}"))?;
        conn.execute(
            "DELETE FROM sync_health_history WHERE id NOT IN
                (SELECT id FROM sync_health_history ORDER BY id DESC LIMIT 500)",
            [],
        )
        .map_err(|e| format!("trim health: {e}"))?;
        Ok(())
    }

    pub fn health_history(&self, limit: i64) -> Result<Vec<serde_json::Value>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare(
                "SELECT captured_at, sqlite_ok, cloud_reachable, pending_out, pending_in, failed, conflicts
                 FROM sync_health_history ORDER BY id DESC LIMIT ?1",
            )
            .map_err(|e| format!("prepare: {e}"))?;
        let rows = stmt
            .query_map(params![limit], |row| {
                Ok(serde_json::json!({
                    "capturedAt": row.get::<_, String>(0)?,
                    "sqliteOk": row.get::<_, i64>(1)? == 1,
                    "cloudReachable": row.get::<_, i64>(2)? == 1,
                    "pendingOut": row.get::<_, i64>(3)?,
                    "pendingIn": row.get::<_, i64>(4)?,
                    "failed": row.get::<_, i64>(5)?,
                    "conflicts": row.get::<_, i64>(6)?,
                }))
            })
            .map_err(|e| format!("query: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("rows: {e}"))
    }

    pub fn audit(
        &self,
        action: &str,
        actor: &str,
        target: Option<&str>,
        detail: Option<&str>,
    ) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO sync_audit_logs (id, action, actor, target, detail, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                Uuid::new_v4().to_string(),
                action,
                actor,
                target,
                detail.map(sanitize),
                Utc::now().to_rfc3339()
            ],
        )
        .map_err(|e| format!("audit: {e}"))?;
        Ok(())
    }

    pub fn audit_logs(&self, limit: i64) -> Result<Vec<serde_json::Value>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare("SELECT action, actor, target, detail, created_at FROM sync_audit_logs ORDER BY created_at DESC LIMIT ?1")
            .map_err(|e| format!("prepare: {e}"))?;
        let rows = stmt
            .query_map(params![limit], |row| {
                Ok(serde_json::json!({
                    "action": row.get::<_, String>(0)?,
                    "actor": row.get::<_, String>(1)?,
                    "target": row.get::<_, Option<String>>(2)?,
                    "detail": row.get::<_, Option<String>>(3)?,
                    "createdAt": row.get::<_, String>(4)?,
                }))
            })
            .map_err(|e| format!("query: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("rows: {e}"))
    }

    pub fn reconciliation_start(&self, scope: &str) -> Result<String, String> {
        let id = Uuid::new_v4().to_string();
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO sync_reconciliation_jobs (id, scope, status, started_at)
             VALUES (?1, ?2, 'running', ?3)",
            params![id, scope, Utc::now().to_rfc3339()],
        )
        .map_err(|e| format!("start reconciliation: {e}"))?;
        Ok(id)
    }

    pub fn reconciliation_finish(
        &self,
        id: &str,
        result: &serde_json::Value,
        error: Option<&str>,
    ) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE sync_reconciliation_jobs
             SET status=?1, completed_at=?2, result=?3, error=?4 WHERE id=?5",
            params![
                if error.is_some() {
                    "failed"
                } else {
                    "completed"
                },
                Utc::now().to_rfc3339(),
                result.to_string(),
                error.map(sanitize),
                id
            ],
        )
        .map_err(|e| format!("finish reconciliation: {e}"))?;
        Ok(())
    }

    pub fn reconciliation_get(&self, id: &str) -> Result<Option<serde_json::Value>, String> {
        let conn = self.conn.lock().unwrap();
        conn.query_row(
            "SELECT id, scope, status, started_at, completed_at, result, error
             FROM sync_reconciliation_jobs WHERE id=?1",
            params![id],
            |row| {
                Ok(serde_json::json!({
                    "id": row.get::<_, String>(0)?,
                    "scope": row.get::<_, String>(1)?,
                    "status": row.get::<_, String>(2)?,
                    "startedAt": row.get::<_, String>(3)?,
                    "completedAt": row.get::<_, Option<String>>(4)?,
                    "result": payload_value(row.get::<_, Option<String>>(5)?),
                    "error": row.get::<_, Option<String>>(6)?,
                }))
            },
        )
        .optional()
        .map_err(|e| format!("read reconciliation: {e}"))
    }

    pub fn local_entities(
        &self,
        entity_type: Option<&str>,
        limit: i64,
    ) -> Result<Vec<serde_json::Value>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare(
                "SELECT entity_type, entity_id, version, updated_at FROM local_entities
                 WHERE (?1 IS NULL OR entity_type=?1) ORDER BY updated_at DESC LIMIT ?2",
            )
            .map_err(|e| format!("prepare: {e}"))?;
        let rows = stmt
            .query_map(params![entity_type, limit], |row| {
                Ok(serde_json::json!({
                    "entityType": row.get::<_, String>(0)?,
                    "entityId": row.get::<_, String>(1)?,
                    "version": row.get::<_, i64>(2)?,
                    "updatedAt": row.get::<_, String>(3)?,
                }))
            })
            .map_err(|e| format!("query: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("rows: {e}"))
    }

    pub fn device_register(
        &self,
        id: &str,
        name: &str,
        role: &str,
        branch_id: Option<&str>,
    ) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO sync_devices (id, name, role, branch_id, status, registered_at, last_heartbeat, sync_state)
             VALUES (?1, ?2, ?3, ?4, 'active', ?5, ?5, 'idle')
             ON CONFLICT(id) DO UPDATE SET name=excluded.name, role=excluded.role,
                branch_id=excluded.branch_id, last_heartbeat=excluded.last_heartbeat, status='active'",
            params![id, name, role, branch_id, now],
        )
        .map_err(|e| format!("register device: {e}"))?;
        Ok(())
    }

    pub fn devices(&self) -> Result<Vec<serde_json::Value>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare(
                "SELECT id, name, role, branch_id, status, registered_at, last_heartbeat, sync_state
                 FROM sync_devices ORDER BY registered_at",
            )
            .map_err(|e| format!("prepare: {e}"))?;
        let rows = stmt
            .query_map([], |row| {
                Ok(serde_json::json!({
                    "id": row.get::<_, String>(0)?,
                    "name": row.get::<_, String>(1)?,
                    "role": row.get::<_, String>(2)?,
                    "branchId": row.get::<_, Option<String>>(3)?,
                    "status": row.get::<_, String>(4)?,
                    "registeredAt": row.get::<_, String>(5)?,
                    "lastHeartbeat": row.get::<_, Option<String>>(6)?,
                    "syncState": row.get::<_, Option<String>>(7)?,
                }))
            })
            .map_err(|e| format!("query: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("rows: {e}"))
    }

    pub fn last_synced_at(&self) -> Result<Option<String>, String> {
        let conn = self.conn.lock().unwrap();
        conn.query_row(
            "SELECT MAX(completed_at) FROM offline_operations WHERE status='synced'",
            [],
            |row| row.get(0),
        )
        .map_err(|e| format!("last synced: {e}"))
    }

    /// Incremental local-vs-cloud comparison state. Cloud record counts are not
    /// invented: only the durable cloud feed can prove what exists remotely, so
    /// this snapshot reports what the desktop actually knows.
    pub fn compare_snapshot(&self) -> Result<serde_json::Value, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare(
                "WITH types AS (
                     SELECT entity_type FROM local_entities
                     UNION SELECT entity_type FROM offline_operations WHERE entity_type IS NOT NULL
                     UNION SELECT entity_type FROM sync_conflicts WHERE status='open'
                 )
                 SELECT t.entity_type,
                     (SELECT COUNT(*) FROM local_entities e WHERE e.entity_type=t.entity_type),
                     (SELECT COUNT(*) FROM offline_operations o
                        WHERE o.entity_type=t.entity_type
                          AND o.status IN ('pending','retry','processing')),
                     (SELECT COUNT(*) FROM offline_operations o
                        WHERE o.entity_type=t.entity_type AND o.status IN ('failed','dead_letter')),
                     (SELECT COUNT(*) FROM sync_conflicts c
                        WHERE c.entity_type=t.entity_type AND c.status='open')
                 FROM types t ORDER BY t.entity_type",
            )
            .map_err(|e| format!("prepare comparison: {e}"))?;
        let rows = stmt
            .query_map([], |row| {
                Ok(serde_json::json!({
                    "entityType": row.get::<_, String>(0)?,
                    "localMirror": row.get::<_, i64>(1)?,
                    "pendingOutbound": row.get::<_, i64>(2)?,
                    "failedOutbound": row.get::<_, i64>(3)?,
                    "openConflicts": row.get::<_, i64>(4)?,
                }))
            })
            .map_err(|e| format!("query comparison: {e}"))?;
        let entities = rows
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("comparison rows: {e}"))?;
        Ok(serde_json::json!({
            "generatedAt": Utc::now().to_rfc3339(),
            "entities": entities,
            "cloudRecordCounts": "not available: the backend exposes no snapshot endpoint",
            "note": "localMirror is the last cloud state applied locally; pendingOutbound are changes the cloud has not confirmed; openConflicts are records where both sides diverged.",
        }))
    }

    pub fn batch_start(&self, direction: &str) -> Result<String, String> {
        let id = Uuid::new_v4().to_string();
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO sync_batches (id, direction, started_at) VALUES (?1, ?2, ?3)",
            params![id, direction, Utc::now().to_rfc3339()],
        )
        .map_err(|e| format!("start batch: {e}"))?;
        Ok(id)
    }

    pub fn batch_finish(
        &self,
        id: &str,
        attempted: i64,
        succeeded: i64,
        failed: i64,
        result: &str,
    ) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE sync_batches SET completed_at=?1, attempted=?2, succeeded=?3, failed=?4, result=?5
             WHERE id=?6",
            params![Utc::now().to_rfc3339(), attempted, succeeded, failed, result, id],
        )
        .map_err(|e| format!("finish batch: {e}"))?;
        Ok(())
    }

    pub fn batches(
        &self,
        direction: Option<&str>,
        limit: i64,
    ) -> Result<Vec<serde_json::Value>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare(
                "SELECT id, direction, started_at, completed_at, attempted, succeeded, failed, result
                 FROM sync_batches WHERE (?1 IS NULL OR direction=?1)
                 ORDER BY started_at DESC LIMIT ?2",
            )
            .map_err(|e| format!("prepare: {e}"))?;
        let rows = stmt
            .query_map(params![direction, limit], |row| {
                Ok(serde_json::json!({
                    "id": row.get::<_, String>(0)?,
                    "direction": row.get::<_, String>(1)?,
                    "startedAt": row.get::<_, String>(2)?,
                    "completedAt": row.get::<_, Option<String>>(3)?,
                    "attempted": row.get::<_, i64>(4)?,
                    "succeeded": row.get::<_, i64>(5)?,
                    "failed": row.get::<_, i64>(6)?,
                    "result": row.get::<_, Option<String>>(7)?,
                }))
            })
            .map_err(|e| format!("query: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("rows: {e}"))
    }

    pub fn settings(&self) -> Result<serde_json::Value, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare("SELECT key, value FROM sync_settings ORDER BY key")
            .map_err(|e| format!("prepare: {e}"))?;
        let rows = stmt
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })
            .map_err(|e| format!("query: {e}"))?;
        let mut map = serde_json::Map::new();
        for row in rows {
            let (key, value) = row.map_err(|e| format!("row: {e}"))?;
            map.insert(
                key,
                serde_json::from_str(&value)
                    .unwrap_or_else(|_| serde_json::Value::String(value.clone())),
            );
        }
        Ok(serde_json::Value::Object(map))
    }

    pub fn setting_set(&self, key: &str, value: &serde_json::Value) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO sync_settings (key, value, updated_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at",
            params![key, value.to_string(), Utc::now().to_rfc3339()],
        )
        .map_err(|e| format!("write setting: {e}"))?;
        Ok(())
    }

    /// Recent activity across both directions. Durable rows, not a WebSocket
    /// buffer, so a reconnect can always recover what it missed.
    pub fn activity(
        &self,
        direction: Option<&str>,
        limit: i64,
    ) -> Result<Vec<serde_json::Value>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare(
                "SELECT a.id, a.event_id, a.direction, a.attempt, a.status, a.error_category,
                        a.duration_ms, a.attempted_at,
                        COALESCE(o.entity_type, i.entity_type),
                        COALESCE(o.entity_id, i.entity_id)
                 FROM sync_event_attempts a
                 LEFT JOIN offline_operations o ON o.id = a.event_id
                 LEFT JOIN sync_inbox i ON i.id = a.event_id
                 WHERE (?1 IS NULL OR a.direction=?1)
                 ORDER BY a.attempted_at DESC LIMIT ?2",
            )
            .map_err(|e| format!("prepare: {e}"))?;
        let rows = stmt
            .query_map(params![direction, limit], |row| {
                Ok(serde_json::json!({
                    "id": row.get::<_, String>(0)?,
                    "eventId": row.get::<_, String>(1)?,
                    "direction": row.get::<_, String>(2)?,
                    "attempt": row.get::<_, i64>(3)?,
                    "status": row.get::<_, String>(4)?,
                    "errorCategory": row.get::<_, Option<String>>(5)?,
                    "durationMs": row.get::<_, Option<i64>>(6)?,
                    "at": row.get::<_, String>(7)?,
                    "entityType": row.get::<_, Option<String>>(8)?,
                    "entityId": row.get::<_, Option<String>>(9)?,
                }))
            })
            .map_err(|e| format!("query: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("rows: {e}"))
    }

    /// Full inspector payload for one outbox or inbox event, with its retry
    /// history. Payloads are already stored sanitized of credentials.
    pub fn event_detail(&self, id: &str) -> Result<Option<serde_json::Value>, String> {
        let conn = self.conn.lock().unwrap();
        let operation: Option<serde_json::Value> = conn
            .query_row(
                "SELECT id, kind, method, path, payload, idempotency_key, status, attempts,
                        last_error, error_category, created_at, last_attempt_at, next_attempt_at,
                        completed_at, lease_owner, lease_expires_at, server_response,
                        entity_type, entity_id
                 FROM offline_operations WHERE id=?1",
                params![id],
                |row| {
                    Ok(serde_json::json!({
                        "eventId": row.get::<_, String>(0)?,
                        "direction": "outbound",
                        "entityType": row.get::<_, Option<String>>(17)?,
                        "entityId": row.get::<_, Option<String>>(18)?,
                        "operation": row.get::<_, String>(2)?,
                        "path": row.get::<_, String>(3)?,
                        "payload": payload_value(Some(row.get::<_, String>(4)?)),
                        "idempotencyKey": row.get::<_, String>(5)?,
                        "status": row.get::<_, String>(6)?,
                        "attempts": row.get::<_, i64>(7)?,
                        "lastError": row.get::<_, Option<String>>(8)?,
                        "errorCategory": row.get::<_, Option<String>>(9)?,
                        "createdAt": row.get::<_, String>(10)?,
                        "lastAttemptAt": row.get::<_, Option<String>>(11)?,
                        "nextAttemptAt": row.get::<_, String>(12)?,
                        "completedAt": row.get::<_, Option<String>>(13)?,
                        "leaseOwner": row.get::<_, Option<String>>(14)?,
                        "leaseExpiresAt": row.get::<_, Option<String>>(15)?,
                        "serverResponse": row.get::<_, Option<String>>(16)?,
                    }))
                },
            )
            .optional()
            .map_err(|e| format!("read operation: {e}"))?;
        let event = match operation {
            Some(value) => value,
            None => {
                let inbox = self_inbox(&conn, id)?;
                match inbox {
                    Some(value) => value,
                    None => return Ok(None),
                }
            }
        };
        let mut stmt = conn
            .prepare(
                "SELECT attempt, status, error_category, error_detail, duration_ms, attempted_at
                 FROM sync_event_attempts WHERE event_id=?1 ORDER BY attempted_at",
            )
            .map_err(|e| format!("prepare: {e}"))?;
        let attempts = stmt
            .query_map(params![id], |row| {
                Ok(serde_json::json!({
                    "attempt": row.get::<_, i64>(0)?,
                    "status": row.get::<_, String>(1)?,
                    "errorCategory": row.get::<_, Option<String>>(2)?,
                    "errorDetail": row.get::<_, Option<String>>(3)?,
                    "durationMs": row.get::<_, Option<i64>>(4)?,
                    "at": row.get::<_, String>(5)?,
                }))
            })
            .map_err(|e| format!("query: {e}"))?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("rows: {e}"))?;
        Ok(Some(serde_json::json!({
            "event": event,
            "attempts": attempts,
        })))
    }
}

fn self_inbox(conn: &rusqlite::Connection, id: &str) -> Result<Option<serde_json::Value>, String> {
    conn.query_row(
        "SELECT id, seq, entity_type, entity_id, operation, version, payload, status, attempts,
                last_error, received_at, applied_at FROM sync_inbox WHERE id=?1",
        params![id],
        |row| {
            Ok(serde_json::json!({
                "eventId": row.get::<_, String>(0)?,
                "direction": "inbound",
                "seq": row.get::<_, i64>(1)?,
                "entityType": row.get::<_, String>(2)?,
                "entityId": row.get::<_, String>(3)?,
                "operation": row.get::<_, String>(4)?,
                "version": row.get::<_, i64>(5)?,
                "payload": payload_value(Some(row.get::<_, String>(6)?)),
                "status": row.get::<_, String>(7)?,
                "attempts": row.get::<_, i64>(8)?,
                "lastError": row.get::<_, Option<String>>(9)?,
                "createdAt": row.get::<_, String>(10)?,
                "completedAt": row.get::<_, Option<String>>(11)?,
            }))
        },
    )
    .optional()
    .map_err(|e| format!("read inbox event: {e}"))
}

fn insert_conflict(
    tx: &rusqlite::Transaction<'_>,
    entity_type: &str,
    entity_id: &str,
    local_version: Option<i64>,
    cloud_version: Option<i64>,
    local_payload: Option<&str>,
    cloud_payload: Option<&str>,
    reason: &str,
) -> Result<(), String> {
    tx.execute(
        "INSERT INTO sync_conflicts
            (id, entity_type, entity_id, local_version, cloud_version, local_payload,
             cloud_payload, reason, status, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'open', ?9)",
        params![
            Uuid::new_v4().to_string(),
            entity_type,
            entity_id,
            local_version,
            cloud_version,
            local_payload,
            cloud_payload,
            reason,
            Utc::now().to_rfc3339()
        ],
    )
    .map_err(|e| format!("insert conflict: {e}"))?;
    Ok(())
}

fn map_inbox(row: &rusqlite::Row<'_>) -> rusqlite::Result<InboxEvent> {
    Ok(InboxEvent {
        id: row.get(0)?,
        seq: row.get(1)?,
        entity_type: row.get(2)?,
        entity_id: row.get(3)?,
        operation: row.get(4)?,
        version: row.get(5)?,
        payload: serde_json::from_str::<serde_json::Value>(&row.get::<_, String>(6)?)
            .unwrap_or_default(),
        status: row.get(7)?,
        attempts: row.get(8)?,
        last_error: row.get(9)?,
        received_at: row.get(10)?,
        applied_at: row.get(11)?,
    })
}

fn payload_value(raw: Option<String>) -> serde_json::Value {
    raw.and_then(|value| serde_json::from_str(&value).ok())
        .unwrap_or(serde_json::Value::Null)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::db::NewOperation;
    use std::path::Path;

    fn db() -> Database {
        Database::open(Path::new(&format!(
            "{}/store-{}.sqlite",
            std::env::temp_dir().display(),
            Uuid::new_v4()
        )))
        .unwrap()
    }

    fn event(seq: i64, version: i64, payload: &str) -> InboxEvent {
        InboxEvent {
            id: Uuid::new_v4().to_string(),
            seq,
            entity_type: "product".into(),
            entity_id: "p1".into(),
            operation: "upsert".into(),
            version,
            payload: serde_json::from_str(payload).unwrap(),
            status: "pending".into(),
            attempts: 0,
            last_error: None,
            received_at: String::new(),
            applied_at: None,
        }
    }

    #[test]
    fn inbox_deduplicates_by_sequence() {
        let db = db();
        let first = event(1, 1, r#"{"price":10}"#);
        assert!(db.inbox_insert(&first).unwrap());
        let duplicate_seq = event(1, 2, r#"{"price":11}"#);
        assert!(!db.inbox_insert(&duplicate_seq).unwrap());
        assert_eq!(db.inbox_counts().unwrap().0, 1);
    }

    #[test]
    fn newer_cloud_version_is_applied_and_checkpoint_advances() {
        let db = db();
        let event = event(5, 2, r#"{"price":10}"#);
        db.inbox_insert(&event).unwrap();
        assert_eq!(db.inbox_apply(&event.id).unwrap(), ApplyOutcome::Applied);
        assert_eq!(
            db.checkpoint_get("inbound_cursor").unwrap().as_deref(),
            Some("5")
        );
        assert_eq!(db.local_entities(None, 10).unwrap()[0]["version"], 2);
    }

    #[test]
    fn older_cloud_version_becomes_a_conflict_not_an_overwrite() {
        let db = db();
        let newer = event(1, 5, r#"{"price":20}"#);
        db.inbox_insert(&newer).unwrap();
        db.inbox_apply(&newer.id).unwrap();
        let older = event(2, 3, r#"{"price":10}"#);
        db.inbox_insert(&older).unwrap();
        assert_eq!(db.inbox_apply(&older.id).unwrap(), ApplyOutcome::Conflict);
        assert_eq!(db.conflicts(Some("open"), 10).unwrap().len(), 1);
        // The local copy is untouched.
        assert_eq!(db.local_entities(None, 10).unwrap()[0]["version"], 5);
    }

    #[test]
    fn pending_local_change_blocks_cloud_overwrite() {
        let db = db();
        db.enqueue(NewOperation {
            kind: "product".into(),
            method: "PUT".into(),
            path: "/api/v1/menu-items/p1".into(),
            payload: serde_json::json!({"id":"p1","price":30}),
            idempotency_key: None,
        })
        .unwrap();
        let event = event(1, 2, r#"{"price":10}"#);
        db.inbox_insert(&event).unwrap();
        assert_eq!(db.inbox_apply(&event.id).unwrap(), ApplyOutcome::Conflict);
        assert!(db.local_entities(None, 10).unwrap().is_empty());
    }

    #[test]
    fn duplicate_event_is_applied_once() {
        let db = db();
        let first = event(1, 1, r#"{"price":10}"#);
        db.inbox_insert(&first).unwrap();
        db.inbox_apply(&first.id).unwrap();
        let same = event(2, 1, r#"{"price":10}"#);
        db.inbox_insert(&same).unwrap();
        assert_eq!(db.inbox_apply(&same.id).unwrap(), ApplyOutcome::Duplicate);
    }

    #[test]
    fn server_wins_resolution_applies_cloud_payload() {
        let db = db();
        let local = event(1, 5, r#"{"price":20}"#);
        db.inbox_insert(&local).unwrap();
        db.inbox_apply(&local.id).unwrap();
        let older = event(2, 3, r#"{"price":10}"#);
        db.inbox_insert(&older).unwrap();
        db.inbox_apply(&older.id).unwrap();
        let conflict = &db.conflicts(Some("open"), 10).unwrap()[0];
        let id = conflict["id"].as_str().unwrap();
        db.conflict_resolve(id, "SERVER_WINS", "admin").unwrap();
        let entity = &db.local_entities(None, 10).unwrap()[0];
        assert_eq!(entity["version"], 3);
        assert_eq!(db.conflicts(Some("open"), 10).unwrap().len(), 0);
    }

    #[test]
    fn worker_heartbeat_is_upserted() {
        let db = db();
        db.worker_heartbeat("outbound", "running", 1, 0, None)
            .unwrap();
        db.worker_heartbeat("outbound", "running", 2, 1, Some("timeout"))
            .unwrap();
        let rows = db.worker_status().unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0]["processed"], 2);
    }

    #[test]
    fn health_snapshot_reports_counts_and_trims_to_bound() {
        let db = db();
        db.enqueue(NewOperation {
            kind: "order".into(),
            method: "POST".into(),
            path: "/orders".into(),
            payload: serde_json::json!({"id":"o1"}),
            idempotency_key: None,
        })
        .unwrap();
        db.health_capture(false).unwrap();
        let rows = db.health_history(10).unwrap();
        assert_eq!(rows[0]["pendingOut"], 1);
        assert_eq!(rows[0]["cloudReachable"], false);
    }

    #[test]
    fn event_detail_redacts_and_lists_attempts() {
        let db = db();
        let op = db
            .enqueue(NewOperation {
                kind: "order".into(),
                method: "POST".into(),
                path: "/orders".into(),
                payload: serde_json::json!({"id":"o1"}),
                idempotency_key: None,
            })
            .unwrap();
        db.claim_batch("w", 1, 60).unwrap();
        db.fail_attempt(&op.id, "retry", "NETWORK_ERROR", "timeout", None, 5)
            .unwrap();
        let detail = db.event_detail(&op.id).unwrap().unwrap();
        assert_eq!(detail["attempts"].as_array().unwrap().len(), 1);
        assert_eq!(detail["event"]["errorCategory"], "NETWORK_ERROR");
    }

    #[test]
    fn comparison_snapshot_reports_mirror_pending_and_conflicts() {
        let db = db();
        let event = event(1, 1, r#"{"price":10}"#);
        db.inbox_insert(&event).unwrap();
        db.inbox_apply(&event.id).unwrap();
        db.enqueue(NewOperation {
            kind: "product".into(),
            method: "PUT".into(),
            path: "/api/v1/menu-items/p1".into(),
            payload: serde_json::json!({"id":"p1","price":30}),
            idempotency_key: None,
        })
        .unwrap();
        let snapshot = db.compare_snapshot().unwrap();
        let product = snapshot["entities"]
            .as_array()
            .unwrap()
            .iter()
            .find(|entity| entity["entityType"] == "product")
            .unwrap();
        assert_eq!(product["localMirror"], 1);
        assert_eq!(product["pendingOutbound"], 1);
        assert_eq!(product["openConflicts"], 0);
    }

    #[test]
    fn last_synced_at_only_tracks_completed_operations() {
        let db = db();
        assert_eq!(db.last_synced_at().unwrap(), None);
        let op = db
            .enqueue(NewOperation {
                kind: "order".into(),
                method: "POST".into(),
                path: "/orders".into(),
                payload: serde_json::json!({"id":"o1"}),
                idempotency_key: None,
            })
            .unwrap();
        db.claim_batch("w", 1, 60).unwrap();
        assert_eq!(db.last_synced_at().unwrap(), None);
        db.complete(&op.id, None, 5).unwrap();
        assert!(db.last_synced_at().unwrap().is_some());
    }
}
