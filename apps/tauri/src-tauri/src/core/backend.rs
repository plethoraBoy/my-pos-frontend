use axum::extract::State;
use axum::http::{header::AUTHORIZATION, HeaderMap, StatusCode};
use axum::response::IntoResponse;
use axum::routing::get;
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use std::net::TcpListener as StdTcpListener;
use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::async_runtime::JoinHandle;
use tokio::sync::{watch, Mutex};

const SHUTDOWN_RUNNING: u8 = 0;
const SHUTDOWN_REQUESTED: u8 = 1;
const SHUTDOWN_COMPLETE: u8 = 2;

/// Runtime configuration for the in-process identity API. Supplied by the
/// host from environment variables or `backend.env` in the app data directory;
/// nothing here is compiled into the executable.
pub struct IdentityConfig {
    pub database_url: String,
    pub jwt_secret: String,
    pub refresh_secret: String,
}

/// The local API process hosted by Tauri. Its launch token remains in Rust and
/// is never returned to the webview.
#[derive(Clone)]
pub struct EmbeddedBackend {
    base_url: Arc<str>,
    identity_enabled: bool,
    token: Arc<str>,
    shutdown_tx: watch::Sender<bool>,
    task: Arc<Mutex<Option<JoinHandle<()>>>>,
    shutdown_state: Arc<AtomicU8>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackendHealth {
    pub ready: bool,
    pub component: String,
}

impl EmbeddedBackend {
    pub fn start(identity: Option<IdentityConfig>) -> Result<Self, std::io::Error> {
        let listener = StdTcpListener::bind("127.0.0.1:0")?;
        listener.set_nonblocking(true)?;
        let address = listener.local_addr()?;
        let token: Arc<str> = Arc::from(uuid::Uuid::new_v4().to_string());
        let route_token = token.clone();
        let (shutdown_tx, mut shutdown_rx) = watch::channel(false);

        // The identity router is mounted under /embedded so its own /health
        // and /ready routes cannot collide with the host's authenticated /health.
        let identity_enabled = identity.is_some();

        let task = tauri::async_runtime::spawn(async move {
            let listener = match tokio::net::TcpListener::from_std(listener) {
                Ok(listener) => listener,
                Err(error) => {
                    tracing::error!(%error, "embedded backend could not attach its listener");
                    return;
                }
            };
            let mut app = Router::new()
                .route("/health", get(health))
                .with_state(route_token);
            if let Some(config) = identity {
                // Created here, inside the async runtime: a lazy pool spawns a
                // maintenance task that requires a Tokio context.
                match sqlx::postgres::PgPoolOptions::new()
                    .max_connections(5)
                    .connect_lazy(&config.database_url)
                {
                    Ok(pool) => {
                        app = app.nest(
                            "/embedded",
                            skyview_identity_service::embedded_router(
                                pool,
                                config.jwt_secret,
                                config.refresh_secret,
                            ),
                        );
                    }
                    Err(error) => {
                        tracing::error!(%error, "embedded identity disabled: unusable database URL")
                    }
                }
            }
            let shutdown = async move {
                let _ = shutdown_rx.changed().await;
            };
            if let Err(error) = axum::serve(listener, app)
                .with_graceful_shutdown(shutdown)
                .await
            {
                tracing::error!(%error, "embedded backend server stopped unexpectedly");
            }
        });

        Ok(Self {
            base_url: Arc::from(format!("http://{address}")),
            identity_enabled,
            token,
            shutdown_tx,
            task: Arc::new(Mutex::new(Some(task))),
            shutdown_state: Arc::new(AtomicU8::new(SHUTDOWN_RUNNING)),
        })
    }

    pub fn base_url(&self) -> &str {
        &self.base_url
    }

    /// API base for in-process auth calls, or `None` when identity is not
    /// configured on this installation.
    pub fn identity_base(&self) -> Option<String> {
        self.identity_enabled
            .then(|| format!("{}/embedded/api/v1", self.base_url))
    }

    pub fn begin_shutdown(&self) -> bool {
        self.shutdown_state
            .compare_exchange(
                SHUTDOWN_RUNNING,
                SHUTDOWN_REQUESTED,
                Ordering::AcqRel,
                Ordering::Acquire,
            )
            .is_ok()
    }

    pub fn shutdown_complete(&self) -> bool {
        self.shutdown_state.load(Ordering::Acquire) == SHUTDOWN_COMPLETE
    }

    pub async fn health_check(&self) -> Result<BackendHealth, String> {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(2))
            .build()
            .map_err(|error| format!("create embedded backend probe: {error}"))?;
        let response = client
            .get(format!("{}/health", self.base_url))
            .bearer_auth(self.token.as_ref())
            .send()
            .await
            .map_err(|error| format!("embedded backend probe failed: {error}"))?;
        if !response.status().is_success() {
            return Err(format!(
                "embedded backend probe returned HTTP {}",
                response.status()
            ));
        }
        response
            .json::<BackendHealth>()
            .await
            .map_err(|error| format!("invalid embedded backend health response: {error}"))
    }

    pub async fn wait_ready(&self, timeout: Duration) -> Result<BackendHealth, String> {
        let started = Instant::now();
        loop {
            let last_error = match self.health_check().await {
                Ok(health) if health.ready => return Ok(health),
                Ok(_) => String::from("embedded backend reported not ready"),
                Err(error) => error,
            };
            if started.elapsed() >= timeout {
                return Err(last_error);
            }
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
    }

    pub async fn shutdown(&self) {
        if self.shutdown_state.load(Ordering::Acquire) == SHUTDOWN_COMPLETE {
            return;
        }
        self.shutdown_tx.send_replace(true);
        let task = self.task.lock().await.take();
        if let Some(task) = task {
            if tokio::time::timeout(Duration::from_secs(5), task)
                .await
                .is_err()
            {
                tracing::warn!("embedded backend did not stop within five seconds");
            }
        }
        self.shutdown_state
            .store(SHUTDOWN_COMPLETE, Ordering::Release);
    }
}

async fn health(State(token): State<Arc<str>>, headers: HeaderMap) -> impl IntoResponse {
    let authorized = headers
        .get(AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "))
        .is_some_and(|provided| provided == token.as_ref());

    if !authorized {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({ "error": "unauthorized" })),
        )
            .into_response();
    }

    (
        StatusCode::OK,
        Json(BackendHealth {
            ready: true,
            component: String::from("embedded-backend"),
        }),
    )
        .into_response()
}

#[cfg(test)]
mod tests {
    use super::{EmbeddedBackend, IdentityConfig};
    use std::time::Duration;

    #[tokio::test]
    async fn embedded_server_authenticates_health_and_shuts_down_cleanly() {
        let backend = EmbeddedBackend::start(None).expect("embedded backend starts");
        assert!(backend.base_url().starts_with("http://127.0.0.1:"));
        assert_eq!(backend.identity_base(), None);

        let health = backend
            .wait_ready(Duration::from_secs(2))
            .await
            .expect("embedded backend becomes ready");
        assert!(health.ready);

        let unauthenticated = reqwest::get(format!("{}/health", backend.base_url()))
            .await
            .expect("health route responds");
        assert_eq!(unauthenticated.status(), reqwest::StatusCode::UNAUTHORIZED);

        let wrong_token = reqwest::Client::new()
            .get(format!("{}/health", backend.base_url()))
            .bearer_auth("not-the-launch-token")
            .send()
            .await
            .expect("health route responds to an invalid token");
        assert_eq!(wrong_token.status(), reqwest::StatusCode::UNAUTHORIZED);

        let endpoint = format!("{}/health", backend.base_url());
        backend.shutdown().await;
        assert!(reqwest::get(endpoint).await.is_err());
    }

    #[tokio::test]
    async fn identity_router_is_mounted_only_when_configured() {
        let backend = EmbeddedBackend::start(Some(IdentityConfig {
            // Lazy pool: no connection is made for a malformed request.
            database_url: "postgres://test:test@127.0.0.1/skyview_test".into(),
            jwt_secret: "test-access".into(),
            refresh_secret: "test-refresh".into(),
        }))
        .expect("embedded backend starts with identity");
        assert_eq!(
            backend.identity_base().as_deref(),
            Some(format!("{}/embedded/api/v1", backend.base_url()).as_str())
        );
        backend.wait_ready(Duration::from_secs(2)).await.unwrap();

        // Invalid JSON is rejected by the extractor, proving the route exists
        // without touching PostgreSQL.
        let response = reqwest::Client::new()
            .post(format!("{}/embedded/api/v1/auth/login", backend.base_url()))
            .header("content-type", "application/json")
            .body("not-json")
            .send()
            .await
            .expect("identity route responds");
        assert_eq!(response.status(), reqwest::StatusCode::BAD_REQUEST);

        backend.shutdown().await;
    }

    #[tokio::test]
    async fn identity_route_is_absent_without_configuration() {
        let backend = EmbeddedBackend::start(None).expect("embedded backend starts");
        backend.wait_ready(Duration::from_secs(2)).await.unwrap();
        let response = reqwest::Client::new()
            .post(format!("{}/embedded/api/v1/auth/login", backend.base_url()))
            .header("content-type", "application/json")
            .body("not-json")
            .send()
            .await
            .expect("server responds");
        assert_eq!(response.status(), reqwest::StatusCode::NOT_FOUND);
        backend.shutdown().await;
    }
}
