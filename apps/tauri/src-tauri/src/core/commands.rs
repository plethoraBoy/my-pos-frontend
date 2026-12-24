use crate::core::auth::Secrets;
use crate::core::backend::EmbeddedBackend;
use crate::core::db::{Database, NewOperation};
use crate::core::device;
use crate::core::hardware::{probe, send_escpos, TransportResult};
use crate::core::http::{client, perform, refresh_access, ApiRequest, ApiResponse};
use crate::core::logging;
use crate::core::managed_services::ManagedServices;
use crate::core::network;
use crate::core::sync::SyncEngine;
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::Arc;
use tauri::{Manager, State};

pub struct AppState {
    pub db: Arc<Database>,
    pub secrets: Arc<Secrets>,
    pub backend: Arc<EmbeddedBackend>,
    pub managed_services: Arc<ManagedServices>,
    pub api_base: String,
    pub sync: Arc<SyncEngine>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct QueueInput {
    pub kind: String,
    pub method: String,
    pub path: String,
    pub payload: Value,
    #[serde(default, alias = "idempotencyKey")]
    pub idempotency_key: Option<String>,
    #[serde(default, alias = "localId")]
    pub local_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct TokenInput {
    #[serde(alias = "accessToken", alias = "access_token")]
    pub access: String,
    #[serde(alias = "refreshToken", alias = "refresh_token")]
    pub refresh: String,
}

#[tauri::command]
pub fn app_get_info(app: tauri::AppHandle) -> Result<Value, String> {
    Ok(json!({
        "version": env!("CARGO_PKG_VERSION"),
        "name": app.package_info().name,
        "os": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
        "dataDir": app.path().app_data_dir().map_err(|e| e.to_string())?.to_string_lossy(),
        "logPath": logging::log_path().to_string_lossy(),
    }))
}

#[tauri::command]
pub async fn app_get_startup_config(state: State<'_, AppState>) -> Result<Value, String> {
    let embedded_backend = state
        .backend
        .wait_ready(std::time::Duration::from_secs(3))
        .await?;
    Ok(json!({
        "apiBaseUrl": state.api_base,
        "backendBaseUrl": state.backend.base_url(),
        "embeddedIdentityBaseUrl": state.backend.identity_base(),
        "embeddedBackend": embedded_backend,
        "managedBackend": state.managed_services.status(),
        "locale": state.db.state_get("locale")?.unwrap_or_else(|| "en".into()),
    }))
}

#[tauri::command]
pub fn app_get_storage_status(state: State<'_, AppState>) -> Result<Value, String> {
    Ok(json!({
        "path": state.db.path().to_string_lossy(),
        "counts": state.db.counts()?,
    }))
}

#[tauri::command]
pub async fn app_open_external(app: tauri::AppHandle, url: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_url(&url, None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn api_request(
    state: State<'_, AppState>,
    input: ApiRequest,
) -> Result<ApiResponse, String> {
    let http = client(30_000);
    let mut base = state.api_base.clone();
    let auth_path = input.path.contains("/auth/");
    let embedded = state.backend.identity_base();

    // For auth, prefer the in-process identity API when configured: it works
    // without a local gateway/cloud hop. Fall back to the configured API when
    // the embedded call is unavailable or not mounted.
    let mut response = if auth_path {
        if let Some(ref embedded_base) = embedded {
            base = embedded_base.clone();
            let first = perform(
                &http,
                &base,
                &input,
                state.secrets.access_token().as_deref(),
            )
            .await;
            let unusable =
                first.status == 0 || first.status == 404 || first.status == 405 || first.status >= 500;
            if unusable {
                base = state.api_base.clone();
                perform(
                    &http,
                    &base,
                    &input,
                    state.secrets.access_token().as_deref(),
                )
                .await
            } else {
                first
            }
        } else {
            perform(
                &http,
                &base,
                &input,
                state.secrets.access_token().as_deref(),
            )
            .await
        }
    } else {
        perform(
            &http,
            &base,
            &input,
            state.secrets.access_token().as_deref(),
        )
        .await
    };

    // Non-auth requests: if the configured API is unavailable, keep the
    // original response (there is no embedded fallback for non-auth routes).

    if response.status == 401 && state.secrets.refresh_token().is_some() {
        if let Ok(access) = refresh_access(&http, &base, &state.secrets).await {
            response = perform(&http, &base, &input, Some(&access)).await;
        }
    }
    Ok(response)
}

#[tauri::command]
pub fn auth_set_tokens(state: State<'_, AppState>, tokens: TokenInput) -> Result<(), String> {
    state.secrets.set_tokens(&tokens.access, &tokens.refresh)
}

#[tauri::command]
pub fn auth_clear_tokens(state: State<'_, AppState>) -> Result<(), String> {
    state.secrets.clear()
}

#[tauri::command]
pub fn auth_has_tokens(state: State<'_, AppState>) -> bool {
    state.secrets.has_tokens()
}

#[tauri::command]
pub fn offline_enqueue(state: State<'_, AppState>, input: QueueInput) -> Result<Value, String> {
    let operation = NewOperation {
        kind: input.kind,
        method: input.method,
        path: input.path,
        payload: input.payload,
        idempotency_key: input.idempotency_key,
    };
    let result = match input.local_id {
        Some(local_id) => state.db.enqueue_order(operation, &local_id)?,
        None => state.db.enqueue(operation)?,
    };
    Ok(serde_json::to_value(result).unwrap_or_default())
}

#[tauri::command]
pub fn offline_list(state: State<'_, AppState>) -> Result<Vec<Value>, String> {
    Ok(state
        .db
        .list(500)?
        .into_iter()
        .map(|operation| serde_json::to_value(operation).unwrap_or_default())
        .collect())
}

#[tauri::command]
pub fn offline_remove(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.db.remove(&id)
}

#[tauri::command]
pub fn offline_clear(state: State<'_, AppState>) -> Result<(), String> {
    state.db.clear()
}

#[tauri::command]
pub fn offline_retry(state: State<'_, AppState>, id: Option<String>) -> Result<usize, String> {
    state.db.retry(id.as_deref())
}

#[tauri::command]
pub fn local_orders(state: State<'_, AppState>) -> Result<Vec<Value>, String> {
    state.db.local_orders()
}

#[tauri::command]
pub fn cache_get(state: State<'_, AppState>, key: String) -> Result<Option<Value>, String> {
    match state.db.state_get(&format!("cache:{key}"))? {
        Some(value) => Ok(serde_json::from_str(&value).ok()),
        None => Ok(None),
    }
}

#[tauri::command]
pub fn cache_set(state: State<'_, AppState>, key: String, value: Value) -> Result<(), String> {
    state
        .db
        .state_set(&format!("cache:{key}"), &value.to_string())
}

#[tauri::command]
pub fn preferences_get(state: State<'_, AppState>) -> Result<Value, String> {
    Ok(match state.db.state_get("preferences")? {
        Some(value) => serde_json::from_str(&value).unwrap_or_else(|_| json!({})),
        None => json!({}),
    })
}

#[tauri::command]
pub fn preferences_set(state: State<'_, AppState>, value: Value) -> Result<Value, String> {
    state.db.state_set("preferences", &value.to_string())?;
    Ok(value)
}

#[tauri::command]
pub fn locale_set(state: State<'_, AppState>, locale: String) -> Result<String, String> {
    state.db.state_set("locale", &locale)?;
    Ok(locale)
}

#[tauri::command]
pub fn sync_status(state: State<'_, AppState>) -> Result<Value, String> {
    let counts = state.db.counts()?;
    let mut value = serde_json::to_value(counts).unwrap_or_default();
    if let (Some(object), Some(last)) = (value.as_object_mut(), state.db.last_synced_at()?) {
        object.insert("lastSyncedAt".into(), Value::String(last));
    }
    Ok(value)
}

#[tauri::command]
pub async fn sync_trigger(state: State<'_, AppState>) -> Result<Value, String> {
    let counts = state.sync.run_once().await?;
    Ok(serde_json::to_value(counts).unwrap_or_default())
}

#[tauri::command]
pub async fn network_status(state: State<'_, AppState>) -> Result<Value, String> {
    Ok(json!({ "online": network::reachable(&state.api_base, 3_000).await }))
}

#[tauri::command]
pub fn device_info() -> Value {
    serde_json::to_value(device::info()).unwrap_or_default()
}

#[tauri::command]
pub fn printer_send(
    host: String,
    port: u16,
    bytes: Vec<u8>,
    timeout_ms: Option<u64>,
) -> Result<TransportResult, String> {
    send_escpos(&host, port, &bytes, timeout_ms.unwrap_or(3_000))
}

#[tauri::command]
pub fn printer_probe(host: String, port: u16, timeout_ms: Option<u64>) -> TransportResult {
    probe(&host, port, timeout_ms.unwrap_or(1_000))
}
