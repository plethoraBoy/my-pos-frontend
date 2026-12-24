//! Local monitoring and administration commands for the Cloud Sync Center.
//!
//! Privileged desktop commands remain behind Tauri IPC. The in-process Axum
//! listener currently exposes an authenticated health route; this module
//! reports its live probe separately from the configured cloud API probe.
//! Every reading comes from SQLite or a live network probe; nothing is mocked.

use crate::core::commands::AppState;
use crate::core::http::{client, refresh_access};
use crate::core::network;
use serde_json::{json, Value};
use std::time::Instant;
use tauri::{Manager, State};

const ALLOWED_SETTINGS: &[&str] = &[
    "auto_sync",
    "batch_size",
    "max_attempts",
    "lease_seconds",
    "inbound_limit",
];

fn clamp_limit(limit: Option<i64>, default: i64, max: i64) -> i64 {
    limit.unwrap_or(default).clamp(1, max)
}

fn guidance(category: &str) -> &'static str {
    use crate::core::cloud::ErrorCategory as C;
    let category = match category {
        "NETWORK_ERROR" => C::NetworkError,
        "CLOUD_UNAVAILABLE" => C::CloudUnavailable,
        "AUTHENTICATION_ERROR" => C::AuthenticationError,
        "AUTHORIZATION_ERROR" => C::AuthorizationError,
        "RLS_POLICY_ERROR" => C::RlsPolicyError,
        "SCHEMA_MISMATCH" => C::SchemaMismatch,
        "VALIDATION_ERROR" => C::ValidationError,
        "DUPLICATE_EVENT" => C::DuplicateEvent,
        "VERSION_CONFLICT" => C::VersionConflict,
        "DATABASE_ERROR" => C::DatabaseError,
        "RATE_LIMIT_ERROR" => C::RateLimitError,
        "TIMEOUT" => C::Timeout,
        _ => C::UnknownError,
    };
    category.guidance()
}

#[tauri::command]
pub fn sync_overview(state: State<'_, AppState>) -> Result<Value, String> {
    let db = &state.db;
    let counts = db.counts()?;
    let (inbox_pending, inbox_failed) = db.inbox_counts()?;
    let open_conflicts = db.open_conflict_count()?;
    Ok(json!({
        "outbox": counts,
        "inbox": { "pending": inbox_pending, "failed": inbox_failed },
        "openConflicts": open_conflicts,
        "workers": db.worker_status()?,
        "settings": db.settings()?,
        "lastActivityAt": db.last_activity_at()?,
        "lastSyncedAt": db.last_synced_at()?,
        "checkpoints": {
            "inboundSequence": db.checkpoint_get("inbound_cursor")?,
            "inboundFeed": db.checkpoint_get("inbound_feed_cursor")?,
        },
        "schemaVersion": db.schema_version(),
        "databasePath": db.path().to_string_lossy(),
        "apiBaseUrl": state.api_base,
        "hasAccessToken": state.secrets.access_token().is_some(),
        "generatedAt": chrono::Utc::now().to_rfc3339(),
    }))
}

#[tauri::command]
pub async fn sync_health(state: State<'_, AppState>) -> Result<Value, String> {
    let backend_started = Instant::now();
    let embedded_backend = state.backend.health_check().await;
    let embedded_backend_latency = backend_started.elapsed().as_millis() as u64;
    let started = Instant::now();
    let api_reachable = network::reachable(&state.api_base, 3_000).await;
    let latency_ms = started.elapsed().as_millis() as u64;
    let internet = network::internet_available(&state.api_base).await;
    let integrity = state.db.integrity_check()?;
    let path = state.db.path();
    let size_bytes = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
    let (inbox_pending, inbox_failed) = state.db.inbox_counts()?;
    Ok(json!({
        "sqlite": {
            "ok": integrity == "ok",
            "integrity": integrity,
            "path": path.to_string_lossy(),
            "sizeBytes": size_bytes,
            "schemaVersion": state.db.schema_version(),
            "lastActivityAt": state.db.last_activity_at()?,
            "lastSyncedAt": state.db.last_synced_at()?,
            "pendingOutbox": state.db.counts()?.pending,
            "pendingInbox": inbox_pending,
            "failedInbox": inbox_failed,
            "openConflicts": state.db.open_conflict_count()?,
        },
        "cloud": {
            "apiBaseUrl": state.api_base,
            "internetAvailable": internet,
            "apiReachable": api_reachable,
            "latencyMs": latency_ms,
            "authenticated": state.secrets.access_token().is_some(),
        },
        "embeddedBackend": {
            "baseUrl": state.backend.base_url(),
            "reachable": embedded_backend.is_ok(),
            "latencyMs": embedded_backend_latency,
            "error": embedded_backend.err(),
        },
        "managedBackend": state.managed_services.status(),
        "workers": state.db.worker_status()?,
        "checkedAt": chrono::Utc::now().to_rfc3339(),
    }))
}

#[tauri::command]
pub fn sync_activity(
    state: State<'_, AppState>,
    direction: Option<String>,
    limit: Option<i64>,
) -> Result<Vec<Value>, String> {
    state
        .db
        .activity(direction.as_deref(), clamp_limit(limit, 100, 500))
}

#[tauri::command]
pub fn sync_pending(
    state: State<'_, AppState>,
    limit: Option<i64>,
    offset: Option<i64>,
) -> Result<Value, String> {
    let statuses = ["pending", "retry", "processing"];
    let rows = state.db.outbox_page(
        &statuses,
        clamp_limit(limit, 100, 500),
        offset.unwrap_or(0).max(0),
    )?;
    Ok(json!({
        "rows": rows,
        "total": state.db.outbox_count(&statuses)?,
    }))
}

#[tauri::command]
pub fn sync_stuck(state: State<'_, AppState>) -> Result<Vec<crate::core::db::Operation>, String> {
    state.db.outbox_stuck(200)
}

#[tauri::command]
pub fn sync_failed(
    state: State<'_, AppState>,
    limit: Option<i64>,
    offset: Option<i64>,
) -> Result<Value, String> {
    let statuses = ["failed", "dead_letter", "conflict"];
    let rows = state.db.outbox_page(
        &statuses,
        clamp_limit(limit, 100, 500),
        offset.unwrap_or(0).max(0),
    )?;
    Ok(json!({
        "rows": rows,
        "total": state.db.outbox_count(&statuses)?,
    }))
}

#[tauri::command]
pub fn sync_event(state: State<'_, AppState>, id: String) -> Result<Value, String> {
    let detail = state
        .db
        .event_detail(&id)?
        .ok_or_else(|| format!("event {id} not found"))?;
    let category = detail
        .get("event")
        .and_then(|event| event.get("errorCategory"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let mut value = detail;
    if let Some(object) = value.as_object_mut() {
        object.insert(
            "guidance".into(),
            Value::String(if category.is_empty() {
                "No error recorded for this event.".into()
            } else {
                guidance(&category).into()
            }),
        );
        object.insert(
            "secretRedaction".into(),
            Value::String("Credential-like tokens are stripped before storage.".into()),
        );
    }
    Ok(value)
}

#[tauri::command]
pub fn sync_conflicts(
    state: State<'_, AppState>,
    status: Option<String>,
    limit: Option<i64>,
) -> Result<Vec<Value>, String> {
    let mut rows = state
        .db
        .conflicts(status.as_deref(), clamp_limit(limit, 100, 500))?;
    for row in &mut rows {
        if let Some(object) = row.as_object_mut() {
            object.insert("source".into(), Value::String("inbound".into()));
        }
    }
    if status.as_deref().map_or(true, |s| s == "open") {
        for operation in state.db.outbox_page(&["conflict"], 100, 0)? {
            rows.push(json!({
                "id": operation.id,
                "source": "outbound",
                "entityType": operation.entity_type,
                "entityId": operation.entity_id,
                "localVersion": Value::Null,
                "cloudVersion": Value::Null,
                "localPayload": operation.payload,
                "cloudPayload": Value::Null,
                "reason": operation.last_error.unwrap_or_else(|| "cloud rejected the local change with a version conflict".into()),
                "status": "open",
                "createdAt": operation.last_attempt_at.unwrap_or(operation.created_at),
            }));
        }
    }
    Ok(rows)
}

#[tauri::command]
pub fn sync_resolve_conflict(
    state: State<'_, AppState>,
    id: String,
    resolution: String,
    actor: Option<String>,
) -> Result<Value, String> {
    let actor = actor.unwrap_or_else(|| "local-admin".into());
    let inbound = state.db.conflicts(None, 1000)?.into_iter().any(|row| {
        row.get("id").and_then(Value::as_str) == Some(id.as_str())
            && row.get("status").and_then(Value::as_str) == Some("open")
    });
    let result = if inbound {
        state.db.conflict_resolve(&id, &resolution, &actor)?
    } else {
        // Outbound conflict: the event id is the outbox row id.
        let send_again = !matches!(resolution.as_str(), "SERVER_WINS" | "CLOUD_WINS");
        state.db.resolve_outbox_conflict(&id, send_again)?;
        json!({ "id": id, "resolution": if send_again { "LOCAL_WINS" } else { "SERVER_WINS" }, "resolvedBy": actor })
    };
    state
        .db
        .audit("conflict.resolve", &actor, Some(&id), Some(&resolution))?;
    Ok(result)
}

#[tauri::command]
pub fn sync_history(
    state: State<'_, AppState>,
    direction: Option<String>,
    limit: Option<i64>,
) -> Result<Vec<Value>, String> {
    state
        .db
        .batches(direction.as_deref(), clamp_limit(limit, 100, 500))
}

#[tauri::command]
pub fn sync_compare(state: State<'_, AppState>) -> Result<Value, String> {
    state.db.compare_snapshot()
}

#[tauri::command]
pub fn sync_reconcile(state: State<'_, AppState>) -> Result<Value, String> {
    let job = state.db.reconciliation_start("incremental")?;
    let snapshot = state.db.compare_snapshot();
    match snapshot {
        Ok(result) => {
            state.db.reconciliation_finish(&job, &result, None)?;
            state
                .db
                .audit("reconcile.run", "local-admin", Some(&job), None)?;
            Ok(json!({ "jobId": job, "result": result }))
        }
        Err(error) => {
            state
                .db
                .reconciliation_finish(&job, &Value::Null, Some(&error))?;
            Err(error)
        }
    }
}

#[tauri::command]
pub fn sync_reconcile_job(state: State<'_, AppState>, id: String) -> Result<Option<Value>, String> {
    state.db.reconciliation_get(&id)
}

#[tauri::command]
pub async fn sync_run(state: State<'_, AppState>) -> Result<Value, String> {
    let run = state.sync.run_outbound_once().await?;
    let mut inbound = Value::Null;
    if state.secrets.access_token().is_some() {
        let feed = crate::core::cloud::HttpCloudFeed::new(
            state.api_base.clone(),
            state.secrets.access_token(),
        );
        if let Ok(inbound_run) = state.sync.run_inbound_once(&feed).await {
            inbound = serde_json::to_value(inbound_run).unwrap_or(Value::Null);
        }
    }
    Ok(json!({
        "outbound": {
            "batchId": run.batch_id,
            "attempted": run.attempted,
            "succeeded": run.succeeded,
            "failed": run.failed,
            "retryScheduled": run.retry_scheduled,
        },
        "inbound": inbound,
    }))
}

#[tauri::command]
pub fn sync_retry(state: State<'_, AppState>, id: String) -> Result<usize, String> {
    let changed = state.db.retry(Some(&id))?;
    if changed == 0 {
        return Err(format!(
            "event {id} is not in a retryable state (only retry/failed/dead_letter/conflict can be retried)"
        ));
    }
    state
        .db
        .audit("event.retry", "local-admin", Some(&id), None)?;
    Ok(changed)
}

#[tauri::command]
pub fn sync_retry_batch(state: State<'_, AppState>) -> Result<usize, String> {
    let changed = state.db.retry(None)?;
    state.db.audit(
        "event.retry_batch",
        "local-admin",
        None,
        Some(&changed.to_string()),
    )?;
    Ok(changed)
}

#[tauri::command]
pub fn sync_pause(state: State<'_, AppState>) -> Result<(), String> {
    state.db.setting_set("auto_sync", &Value::Bool(false))?;
    state.db.audit("worker.pause", "local-admin", None, None)?;
    Ok(())
}

#[tauri::command]
pub fn sync_resume(state: State<'_, AppState>) -> Result<(), String> {
    state.db.setting_set("auto_sync", &Value::Bool(true))?;
    state.db.audit("worker.resume", "local-admin", None, None)?;
    Ok(())
}

#[tauri::command]
pub async fn sync_reconnect(state: State<'_, AppState>) -> Result<Value, String> {
    let http = client(15_000);
    let refreshed = if state.secrets.refresh_token().is_some() {
        refresh_access(&http, &state.api_base, &state.secrets)
            .await
            .map(|_| true)
            .unwrap_or(false)
    } else {
        false
    };
    let reachable = network::reachable(&state.api_base, 5_000).await;
    state.db.health_capture(reachable)?;
    state.db.audit(
        "cloud.reconnect",
        "local-admin",
        None,
        Some(&format!("reachable={reachable} refreshed={refreshed}")),
    )?;
    Ok(json!({
        "apiReachable": reachable,
        "credentialsRefreshed": refreshed,
        "authenticated": state.secrets.access_token().is_some(),
        "checkedAt": chrono::Utc::now().to_rfc3339(),
    }))
}

#[tauri::command]
pub async fn sync_health_check(state: State<'_, AppState>) -> Result<Value, String> {
    let reachable = network::reachable(&state.api_base, 3_000).await;
    state.db.health_capture(reachable)?;
    let history = state.db.health_history(20)?;
    state.db.audit("health.check", "local-admin", None, None)?;
    Ok(json!({ "cloudReachable": reachable, "history": history }))
}

#[tauri::command]
pub fn sync_health_history(
    state: State<'_, AppState>,
    limit: Option<i64>,
) -> Result<Vec<Value>, String> {
    state.db.health_history(clamp_limit(limit, 100, 500))
}

#[tauri::command]
pub fn sync_integrity_check(state: State<'_, AppState>) -> Result<Value, String> {
    let result = state.db.integrity_check()?;
    let backup = if result == "ok" {
        state
            .db
            .backup()
            .ok()
            .map(|p| p.to_string_lossy().to_string())
    } else {
        None
    };
    state
        .db
        .audit("database.integrity", "local-admin", None, Some(&result))?;
    Ok(json!({ "integrity": result, "ok": result == "ok", "backupPath": backup }))
}

#[tauri::command]
pub fn sync_backup(state: State<'_, AppState>) -> Result<String, String> {
    let path = state.db.backup()?;
    state.db.audit(
        "database.backup",
        "local-admin",
        Some(&path.to_string_lossy()),
        None,
    )?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn sync_settings(state: State<'_, AppState>) -> Result<Value, String> {
    state.db.settings()
}

#[tauri::command]
pub fn sync_settings_patch(state: State<'_, AppState>, patch: Value) -> Result<Value, String> {
    let object = patch
        .as_object()
        .ok_or_else(|| "settings patch must be a JSON object".to_string())?;
    for (key, value) in object {
        if !ALLOWED_SETTINGS.contains(&key.as_str()) {
            return Err(format!("setting {key} is not editable from the desktop"));
        }
        match key.as_str() {
            "auto_sync" if !value.is_boolean() => return Err("auto_sync must be a boolean".into()),
            _ if key != "auto_sync" && !value.is_i64() => {
                return Err(format!("{key} must be an integer"))
            }
            _ => {}
        }
        state.db.setting_set(key, value)?;
    }
    state.db.audit(
        "settings.update",
        "local-admin",
        None,
        Some(&patch.to_string()),
    )?;
    state.db.settings()
}

#[tauri::command]
pub fn sync_devices(state: State<'_, AppState>) -> Result<Vec<Value>, String> {
    state.db.devices()
}

#[tauri::command]
pub fn sync_register_device(
    state: State<'_, AppState>,
    id: String,
    name: String,
    role: String,
    branch_id: Option<String>,
) -> Result<(), String> {
    state
        .db
        .device_register(&id, &name, &role, branch_id.as_deref())?;
    state
        .db
        .audit("device.register", "local-admin", Some(&id), Some(&role))?;
    Ok(())
}

#[tauri::command]
pub fn sync_audit(state: State<'_, AppState>, limit: Option<i64>) -> Result<Vec<Value>, String> {
    state.db.audit_logs(clamp_limit(limit, 100, 500))
}

#[tauri::command]
pub fn sync_export_diagnostics(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let bundle = json!({
        "exportedAt": chrono::Utc::now().to_rfc3339(),
        "appVersion": env!("CARGO_PKG_VERSION"),
        "schemaVersion": state.db.schema_version(),
        "overview": {
            "outbox": state.db.counts()?,
            "inbox": state.db.inbox_counts()?,
            "openConflicts": state.db.open_conflict_count()?,
            "workers": state.db.worker_status()?,
            "settings": state.db.settings()?,
            "lastActivityAt": state.db.last_activity_at()?,
            "lastSyncedAt": state.db.last_synced_at()?,
        },
        "healthHistory": state.db.health_history(100)?,
        "activity": state.db.activity(None, 200)?,
        "failed": state.db.outbox_page(&["failed", "dead_letter", "conflict"], 200, 0)?,
        "conflicts": state.db.conflicts(None, 200)?,
        "history": state.db.batches(None, 100)?,
        "audit": state.db.audit_logs(100)?,
    });
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("diagnostics");
    std::fs::create_dir_all(&dir).map_err(|e| format!("create diagnostics dir: {e}"))?;
    let path = dir.join(format!(
        "skyview-diagnostics-{}.json",
        chrono::Utc::now().format("%Y%m%d-%H%M%S")
    ));
    std::fs::write(
        &path,
        serde_json::to_string_pretty(&bundle).map_err(|e| e.to_string())?,
    )
    .map_err(|e| format!("write diagnostics: {e}"))?;
    state.db.audit(
        "diagnostics.export",
        "local-admin",
        Some(&path.to_string_lossy()),
        None,
    )?;
    Ok(path.to_string_lossy().to_string())
}

/// Called on application exit so the worker stops cooperatively.
pub fn stop_worker(app: &tauri::AppHandle) {
    if let Some(handle) = app.try_state::<super::worker::WorkerHandle>() {
        handle.stop();
    }
}
