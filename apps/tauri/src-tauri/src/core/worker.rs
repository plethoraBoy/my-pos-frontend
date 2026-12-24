//! Continuous background synchronization. One loop per process drives both
//! directions and records worker heartbeats; business operations never wait
//! for it. Shutdown is cooperative so an in-flight batch finishes cleanly.

use crate::core::cloud::HttpCloudFeed;
use crate::core::network;
use crate::core::sync::SyncEngine;
use std::future::Future;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::Notify;

pub const DEFAULT_INTERVAL_SECONDS: u64 = 15;

pub struct WorkerHandle {
    stop: Arc<AtomicBool>,
    wake: Arc<Notify>,
}

impl WorkerHandle {
    pub fn stop(&self) {
        self.stop.store(true, Ordering::SeqCst);
        self.wake.notify_waiters();
    }

    pub fn stopped(&self) -> bool {
        self.stop.load(Ordering::SeqCst)
    }
}

pub struct PreparedWorker {
    pub handle: WorkerHandle,
    pub task: std::pin::Pin<Box<dyn Future<Output = ()> + Send>>,
}

/// Builds the worker without spawning it, so each shell can run it on its own
/// Tokio runtime (Tauri's async runtime, or the native egui shell's runtime).
pub fn prepare(sync: Arc<SyncEngine>, api_base: String) -> PreparedWorker {
    let stop = Arc::new(AtomicBool::new(false));
    let wake = Arc::new(Notify::new());
    let stop_flag = stop.clone();
    let wake_flag = wake.clone();

    let task = async move {
        // Let the window and database initialize before the first cycle.
        tokio::time::sleep(Duration::from_secs(3)).await;
        while !stop_flag.load(Ordering::SeqCst) {
            let enabled = sync
                .db
                .settings()
                .ok()
                .and_then(|settings| settings.get("auto_sync").and_then(|v| v.as_bool()))
                .unwrap_or(true);
            if enabled {
                let _ = sync.db.recover_expired_leases();
                match sync.run_outbound_once().await {
                    Ok(run) => {
                        if run.attempted > 0 {
                            tracing::info!(
                                attempted = run.attempted,
                                succeeded = run.succeeded,
                                failed = run.failed,
                                "outbound sync cycle"
                            );
                        }
                    }
                    Err(error) => tracing::warn!(%error, "outbound sync cycle failed"),
                }
                if sync.secrets.access_token().is_some() {
                    let feed = HttpCloudFeed::new(api_base.clone(), sync.secrets.access_token());
                    if let Err(error) = sync.run_inbound_once(&feed).await {
                        tracing::debug!(
                            category = error.category.as_str(),
                            "inbound sync cycle skipped"
                        );
                    }
                }
                let reachable = network::reachable(&api_base, 3_000).await;
                let _ = sync.db.health_capture(reachable);
            }
            tokio::select! {
                _ = tokio::time::sleep(Duration::from_secs(DEFAULT_INTERVAL_SECONDS)) => {}
                _ = wake_flag.notified() => {}
            }
        }
        let _ = sync
            .db
            .worker_heartbeat("background", "stopped", 0, 0, None);
        tracing::info!("background sync worker stopped");
    };

    PreparedWorker {
        handle: WorkerHandle { stop, wake },
        task: Box::pin(task),
    }
}

/// Convenience for callers already inside a Tokio runtime.
pub fn spawn(sync: Arc<SyncEngine>, api_base: String) -> WorkerHandle {
    let prepared = prepare(sync, api_base);
    tokio::spawn(prepared.task);
    prepared.handle
}
