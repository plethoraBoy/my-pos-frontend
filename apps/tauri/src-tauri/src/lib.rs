pub mod core;

use core::auth::Secrets;
use core::commands::AppState;
use core::db::Database;
use core::logging;
use core::sync::SyncEngine;
use core::worker;
use std::sync::Arc;
use tauri::menu::{Menu, MenuItem};
use tauri::{Emitter, Manager};

pub fn api_base_url() -> String {
    std::env::var("SKYVIEW_API_BASE_URL")
        .ok()
        .or_else(|| option_env!("SKYVIEW_API_BASE_URL").map(str::to_string))
        .unwrap_or_else(|| "http://localhost:8000/api/v1".into())
}

/// Reads the runtime configuration for the in-process identity API. Values
/// come from the process environment, or from `backend.env` in the app data
/// directory (`KEY=value` lines). They are never compiled into the executable:
/// the database URL and JWT secrets stay on the machine.
fn backend_settings(data_dir: &std::path::Path) -> std::collections::HashMap<String, String> {
    let mut values = std::collections::HashMap::new();
    if let Ok(text) = std::fs::read_to_string(data_dir.join("backend.env")) {
        for line in text.lines() {
            let line = line.trim();
            if line.is_empty() || line.starts_with('#') {
                continue;
            }
            if let Some((key, value)) = line.split_once('=') {
                values.insert(
                    key.trim().to_string(),
                    value.trim().trim_matches('"').trim_matches('\'').to_string(),
                );
            }
        }
    }
    // The process environment wins over the file.
    for key in [
        "DATABASE_URL", "DIRECT_URL", "JWT_SECRET", "JWT_REFRESH_SECRET", "CORS_ORIGIN",
        "APP_ENV", "UPSTREAM_TIMEOUT_MS", "RATE_LIMIT_MAX", "RUST_LOG", "RUST_BACKTRACE",
    ] {
        if let Ok(value) = std::env::var(key) {
            values.insert(key.to_string(), value);
        }
    }
    values
}

fn identity_config(
    data_dir: &std::path::Path,
) -> Option<core::backend::IdentityConfig> {
    let values = backend_settings(data_dir);
    match (
        values.get("DATABASE_URL"),
        values.get("JWT_SECRET"),
        values.get("JWT_REFRESH_SECRET"),
    ) {
        (Some(database_url), Some(jwt_secret), Some(refresh_secret)) => {
            Some(core::backend::IdentityConfig {
                database_url: database_url.clone(),
                jwt_secret: jwt_secret.clone(),
                refresh_secret: refresh_secret.clone(),
            })
        }
        _ => None,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .on_menu_event(|app, event| {
            if event.id() == "cloud-sync" {
                let _ = app.emit("skyview://navigate", "/cloud-sync");
            }
        })
        .setup(|app| {
            let sync_item = MenuItem::with_id(
                app,
                "cloud-sync",
                "Cloud Sync Center",
                true,
                None::<&str>,
            )?;
            app.set_menu(Menu::with_items(app, &[&sync_item])?)?;
            let data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
            let log_dir = app.path().app_log_dir().map_err(|e| e.to_string())?;
            logging::init(&log_dir)?;
            let db = Arc::new(Database::open(&data_dir.join("skyview.sqlite"))?);
            let secrets = Arc::new(Secrets);
            let identity = identity_config(&data_dir);
            let identity_enabled = identity.is_some();
            let managed_services = Arc::new(core::managed_services::ManagedServices::start(
                app.handle(),
                &data_dir,
                backend_settings(&data_dir),
            ));
            let backend = Arc::new(core::backend::EmbeddedBackend::start(identity)?);
            let api_base = api_base_url();
            let sync = Arc::new(SyncEngine::new(
                db.clone(),
                secrets.clone(),
                api_base.clone(),
            ));
            let prepared = worker::prepare(sync.clone(), api_base.clone());
            tauri::async_runtime::spawn(prepared.task);
            app.manage(prepared.handle);
            tracing::info!(api_base = %api_base, backend_base = %backend.base_url(), identity_enabled, "skyview pos native core ready");
            app.manage(AppState {
                db,
                secrets,
                backend,
                managed_services,
                api_base,
                sync,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            core::commands::app_get_info,
            core::commands::app_get_startup_config,
            core::commands::app_get_storage_status,
            core::commands::app_open_external,
            core::commands::api_request,
            core::commands::auth_set_tokens,
            core::commands::auth_clear_tokens,
            core::commands::auth_has_tokens,
            core::commands::offline_enqueue,
            core::commands::offline_list,
            core::commands::offline_remove,
            core::commands::offline_clear,
            core::commands::offline_retry,
            core::commands::local_orders,
            core::commands::cache_get,
            core::commands::cache_set,
            core::commands::preferences_get,
            core::commands::preferences_set,
            core::commands::locale_set,
            core::commands::sync_status,
            core::commands::sync_trigger,
            core::commands::network_status,
            core::commands::device_info,
            core::commands::printer_send,
            core::commands::printer_probe,
            core::monitor::sync_overview,
            core::monitor::sync_health,
            core::monitor::sync_activity,
            core::monitor::sync_pending,
            core::monitor::sync_stuck,
            core::monitor::sync_failed,
            core::monitor::sync_event,
            core::monitor::sync_conflicts,
            core::monitor::sync_resolve_conflict,
            core::monitor::sync_history,
            core::monitor::sync_compare,
            core::monitor::sync_reconcile,
            core::monitor::sync_reconcile_job,
            core::monitor::sync_run,
            core::monitor::sync_retry,
            core::monitor::sync_retry_batch,
            core::monitor::sync_pause,
            core::monitor::sync_resume,
            core::monitor::sync_reconnect,
            core::monitor::sync_health_check,
            core::monitor::sync_health_history,
            core::monitor::sync_integrity_check,
            core::monitor::sync_backup,
            core::monitor::sync_settings,
            core::monitor::sync_settings_patch,
            core::monitor::sync_devices,
            core::monitor::sync_register_device,
            core::monitor::sync_audit,
            core::monitor::sync_export_diagnostics,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Skyview POS");

    app.run(|app, event| match event {
        tauri::RunEvent::ExitRequested { api, .. } => {
            let state = app.state::<AppState>();
            if state.backend.begin_shutdown() {
                api.prevent_exit();
                core::monitor::stop_worker(app);
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    app.state::<AppState>().backend.shutdown().await;
                    app.state::<AppState>().managed_services.shutdown();
                    app.exit(0);
                });
            } else if !state.backend.shutdown_complete() {
                api.prevent_exit();
            }
        }
        tauri::RunEvent::Exit => core::monitor::stop_worker(app),
        _ => {}
    });
}
