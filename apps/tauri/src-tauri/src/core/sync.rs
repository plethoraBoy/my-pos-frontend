use crate::core::auth::Secrets;
use crate::core::cloud::{backoff_seconds, classify_http, CloudError, CloudFeed, ErrorCategory};
use crate::core::db::{Database, SyncCounts};
use crate::core::http::{client, perform, refresh_access, ApiRequest, ApiResponse};
use crate::core::store::InboxEvent;
use chrono::{Duration as ChronoDuration, Utc};
use serde::Serialize;
use std::sync::Arc;
use uuid::Uuid;

pub const DEFAULT_BATCH_SIZE: i64 = 25;
pub const DEFAULT_LEASE_SECONDS: i64 = 120;
pub const DEFAULT_MAX_ATTEMPTS: i64 = 10;
pub const DEFAULT_INBOUND_LIMIT: usize = 100;

#[derive(Debug, Clone, Serialize)]
pub struct OutboundRun {
    pub batch_id: String,
    pub attempted: i64,
    pub succeeded: i64,
    pub failed: i64,
    pub retry_scheduled: i64,
    pub counts: SyncCounts,
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct InboundRun {
    pub fetched: usize,
    pub new_events: usize,
    pub applied: usize,
    pub duplicates: usize,
    pub conflicts: usize,
    pub failed: usize,
    pub has_more: bool,
}

pub struct SyncEngine {
    pub db: Arc<Database>,
    pub secrets: Arc<Secrets>,
    pub api_base: String,
    pub owner: String,
}

impl SyncEngine {
    pub fn new(db: Arc<Database>, secrets: Arc<Secrets>, api_base: String) -> Self {
        Self {
            db,
            secrets,
            api_base,
            owner: Uuid::new_v4().to_string(),
        }
    }

    fn setting_i64(&self, key: &str, default: i64) -> i64 {
        self.db
            .settings()
            .ok()
            .and_then(|settings| settings.get(key).and_then(|v| v.as_i64()))
            .unwrap_or(default)
    }

    /// Backwards-compatible alias used by the native shell and existing commands.
    pub async fn run_once(&self) -> Result<SyncCounts, String> {
        Ok(self.run_outbound_once().await?.counts)
    }

    /// Drains due outbox rows under a processing lease. A row becomes `synced`
    /// only after a 2xx response; every failure is classified and recorded.
    pub async fn run_outbound_once(&self) -> Result<OutboundRun, String> {
        self.db.recover_expired_leases()?;
        let batch_id = self.db.batch_start("outbound")?;
        let max_attempts = self.setting_i64("max_attempts", DEFAULT_MAX_ATTEMPTS);
        let batch_size = self.setting_i64("batch_size", DEFAULT_BATCH_SIZE);
        let lease = self.setting_i64("lease_seconds", DEFAULT_LEASE_SECONDS);
        let claimed = self.db.claim_batch(&self.owner, batch_size, lease)?;
        let mut run = OutboundRun {
            batch_id: batch_id.clone(),
            attempted: claimed.len() as i64,
            succeeded: 0,
            failed: 0,
            retry_scheduled: 0,
            counts: SyncCounts::default(),
        };
        if claimed.is_empty() {
            self.db.batch_finish(&batch_id, 0, 0, 0, "empty")?;
            run.counts = self.db.counts()?;
            return Ok(run);
        }
        let http = client(15_000);
        let mut token = self.secrets.access_token();
        let mut last_error: Option<String> = None;
        for operation in claimed {
            let started = std::time::Instant::now();
            let request = ApiRequest {
                method: operation.method.clone(),
                path: operation.path.clone(),
                query: None,
                body: Some(operation.payload.clone()),
                idempotency_key: Some(operation.idempotency_key.clone()),
            };
            let mut response = perform(&http, &self.api_base, &request, token.as_deref()).await;
            if response.status == 401 {
                if let Ok(access) = refresh_access(&http, &self.api_base, &self.secrets).await {
                    token = Some(access);
                    response = perform(&http, &self.api_base, &request, token.as_deref()).await;
                }
            }
            let duration_ms = started.elapsed().as_millis().min(i64::MAX as u128) as i64;
            if response.ok {
                let server_response = response
                    .data
                    .as_ref()
                    .map(|value| value.to_string())
                    .unwrap_or_default();
                self.db.complete(
                    &operation.id,
                    Some(truncate(&server_response, 500)),
                    duration_ms,
                )?;
                if operation.kind == "order" {
                    if let Some(id) = operation.payload.get("localId").and_then(|v| v.as_str()) {
                        self.db.mark_order_confirmed(id)?;
                    }
                }
                run.succeeded += 1;
                continue;
            }
            let category = classify_response(&response);
            let detail = response
                .error
                .as_ref()
                .map(|e| format!("HTTP {}: {}", e.status, e.message))
                .unwrap_or_else(|| format!("HTTP {}", response.status));
            last_error = Some(detail.clone());
            let attempts = operation.attempts + 1;
            let status = settle_status(category, attempts, max_attempts);
            let retry_at = if status == "retry" {
                let seed = seed_of(&operation.id);
                let backoff = backoff_seconds(attempts, seed);
                run.retry_scheduled += 1;
                Some((Utc::now() + ChronoDuration::seconds(backoff)).to_rfc3339())
            } else {
                None
            };
            self.db.fail_attempt(
                &operation.id,
                status,
                category.as_str(),
                &detail,
                retry_at.as_deref(),
                duration_ms,
            )?;
            run.failed += 1;
        }
        let result = if run.failed == 0 {
            "success"
        } else {
            "partial"
        };
        self.db
            .batch_finish(&batch_id, run.attempted, run.succeeded, run.failed, result)?;
        self.db.worker_heartbeat(
            "outbound",
            "running",
            run.succeeded,
            run.failed,
            last_error.as_deref(),
        )?;
        run.counts = self.db.counts()?;
        Ok(run)
    }

    /// Pulls durable cloud changes into the inbox, then applies them in order.
    /// The feed cursor advances only after the events are stored durably, so a
    /// crash re-fetches and the inbox's unique sequence deduplicates.
    pub async fn run_inbound_once(&self, feed: &dyn CloudFeed) -> Result<InboundRun, CloudError> {
        let cursor = self
            .db
            .checkpoint_get("inbound_feed_cursor")
            .map_err(|e| CloudError::new(ErrorCategory::DatabaseError, 0, e))?;
        let limit = self.setting_i64("inbound_limit", DEFAULT_INBOUND_LIMIT as i64) as usize;
        let page = feed.fetch_changes(cursor.as_deref(), limit).await?;
        let mut run = InboundRun {
            fetched: page.events.len(),
            has_more: page.has_more,
            ..Default::default()
        };
        for event in &page.events {
            let inbox = InboxEvent {
                id: event.id.clone(),
                seq: event.seq,
                entity_type: event.entity_type.clone(),
                entity_id: event.entity_id.clone(),
                operation: event.operation.clone(),
                version: event.version,
                payload: event.payload.clone(),
                status: "pending".into(),
                attempts: 0,
                last_error: None,
                received_at: String::new(),
                applied_at: None,
            };
            let inserted = self
                .db
                .inbox_insert(&inbox)
                .map_err(|e| CloudError::new(ErrorCategory::DatabaseError, 0, e))?;
            if inserted {
                run.new_events += 1;
            }
        }
        if let Some(next) = &page.next_cursor {
            self.db
                .checkpoint_set("inbound_feed_cursor", next)
                .map_err(|e| CloudError::new(ErrorCategory::DatabaseError, 0, e))?;
        }
        let pending = self
            .db
            .inbox_pending(200)
            .map_err(|e| CloudError::new(ErrorCategory::DatabaseError, 0, e))?;
        for event in pending {
            match self.db.inbox_apply(&event.id) {
                Ok(crate::core::store::ApplyOutcome::Applied) => run.applied += 1,
                Ok(crate::core::store::ApplyOutcome::Duplicate) => run.duplicates += 1,
                Ok(crate::core::store::ApplyOutcome::Conflict) => run.conflicts += 1,
                Err(error) => {
                    self.db
                        .inbox_fail(&event.id, &error)
                        .map_err(|e| CloudError::new(ErrorCategory::DatabaseError, 0, e))?;
                    run.failed += 1;
                }
            }
        }
        self.db
            .worker_heartbeat(
                "inbound",
                "running",
                run.applied as i64,
                run.failed as i64,
                None,
            )
            .map_err(|e| CloudError::new(ErrorCategory::DatabaseError, 0, e))?;
        Ok(run)
    }
}

fn settle_status(category: ErrorCategory, attempts: i64, max_attempts: i64) -> &'static str {
    match category {
        ErrorCategory::VersionConflict => "conflict",
        ErrorCategory::ValidationError
        | ErrorCategory::AuthorizationError
        | ErrorCategory::RlsPolicyError
        | ErrorCategory::SchemaMismatch => "failed",
        _ if attempts >= max_attempts => "dead_letter",
        _ => "retry",
    }
}

fn classify_response(response: &ApiResponse) -> ErrorCategory {
    if response.status == 0 {
        let message = response
            .error
            .as_ref()
            .map(|e| e.message.to_ascii_lowercase())
            .unwrap_or_default();
        return if message.contains("timed out") {
            ErrorCategory::Timeout
        } else {
            ErrorCategory::NetworkError
        };
    }
    let body = response
        .error
        .as_ref()
        .map(|e| e.message.as_str())
        .unwrap_or_default();
    classify_http(response.status, body).category
}

fn seed_of(id: &str) -> u64 {
    use sha2::{Digest, Sha256};
    let digest = Sha256::digest(id.as_bytes());
    u64::from_le_bytes(digest[..8].try_into().unwrap_or_default())
}

fn truncate(value: &str, max: usize) -> &str {
    if value.len() <= max {
        return value;
    }
    let mut end = max;
    while end > 0 && !value.is_char_boundary(end) {
        end -= 1;
    }
    &value[..end]
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::cloud::ChangePage;
    use crate::core::db::NewOperation;
    use std::collections::VecDeque;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::Mutex;

    fn database() -> Arc<Database> {
        Arc::new(
            Database::open(std::path::Path::new(&format!(
                "{}/sync-{}.sqlite",
                std::env::temp_dir().display(),
                Uuid::new_v4()
            )))
            .unwrap(),
        )
    }

    fn engine(db: Arc<Database>, base: String) -> SyncEngine {
        SyncEngine::new(db, Arc::new(Secrets), base)
    }

    fn enqueue(db: &Database, kind: &str, payload: serde_json::Value) {
        db.enqueue(NewOperation {
            kind: kind.into(),
            method: "POST".into(),
            path: "/api/v1/orders".into(),
            payload,
            idempotency_key: None,
        })
        .unwrap();
    }

    #[test]
    fn backoff_never_exceeds_five_minutes() {
        assert!(backoff_seconds(0, 0) <= 4);
        assert!(backoff_seconds(20, u64::MAX) <= 300);
    }

    #[tokio::test]
    async fn operation_is_synced_only_after_server_accepts_it() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut buffer = [0u8; 4096];
            let _ = stream.read(&mut buffer).unwrap();
            stream
                .write_all(b"HTTP/1.1 201 Created\r\nContent-Length: 2\r\nContent-Type: application/json\r\n\r\n{}")
                .unwrap();
        });
        let db = database();
        enqueue(&db, "order", serde_json::json!({ "localId": "local-1" }));
        let run = engine(db.clone(), format!("http://127.0.0.1:{port}"))
            .run_outbound_once()
            .await
            .unwrap();
        server.join().unwrap();
        assert_eq!(run.succeeded, 1);
        assert_eq!(run.counts.synced, 1);
        assert_eq!(run.counts.pending, 0);
    }

    #[tokio::test]
    async fn server_error_schedules_retry_and_keeps_the_event() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut buffer = [0u8; 4096];
            let _ = stream.read(&mut buffer).unwrap();
            stream
                .write_all(b"HTTP/1.1 503 Service Unavailable\r\nContent-Length: 2\r\n\r\n{}")
                .unwrap();
        });
        let db = database();
        enqueue(&db, "order", serde_json::json!({ "localId": "local-1" }));
        let run = engine(db.clone(), format!("http://127.0.0.1:{port}"))
            .run_outbound_once()
            .await
            .unwrap();
        server.join().unwrap();
        assert_eq!(run.succeeded, 0);
        assert_eq!(run.retry_scheduled, 1);
        let counts = db.counts().unwrap();
        assert_eq!(counts.pending, 1);
        assert_eq!(counts.synced, 0);
        let op = &db.list(10).unwrap()[0];
        assert_eq!(op.error_category.as_deref(), Some("CLOUD_UNAVAILABLE"));
        assert!(op.attempts >= 1);
    }

    #[tokio::test]
    async fn conflict_response_is_terminal_not_retried() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut buffer = [0u8; 4096];
            let _ = stream.read(&mut buffer).unwrap();
            stream
                .write_all(b"HTTP/1.1 409 Conflict\r\nContent-Length: 2\r\n\r\n{}")
                .unwrap();
        });
        let db = database();
        enqueue(&db, "order", serde_json::json!({ "localId": "local-1" }));
        engine(db.clone(), format!("http://127.0.0.1:{port}"))
            .run_outbound_once()
            .await
            .unwrap();
        server.join().unwrap();
        assert_eq!(db.counts().unwrap().conflicts, 1);
        assert_eq!(db.counts().unwrap().pending, 0);
    }

    struct FakeFeed {
        pages: Mutex<VecDeque<Result<ChangePage, CloudError>>>,
        seen_cursors: Mutex<Vec<Option<String>>>,
    }

    impl FakeFeed {
        fn new(pages: Vec<Result<ChangePage, CloudError>>) -> Self {
            Self {
                pages: Mutex::new(pages.into()),
                seen_cursors: Mutex::new(Vec::new()),
            }
        }
    }

    impl CloudFeed for FakeFeed {
        fn fetch_changes<'a>(
            &'a self,
            cursor: Option<&'a str>,
            _limit: usize,
        ) -> crate::core::cloud::FeedFuture<'a> {
            self.seen_cursors
                .lock()
                .unwrap()
                .push(cursor.map(str::to_string));
            let page = self
                .pages
                .lock()
                .unwrap()
                .pop_front()
                .unwrap_or_else(|| Ok(ChangePage::default()));
            Box::pin(async move { page })
        }
    }

    fn cloud_event(seq: i64, version: i64, entity: &str) -> crate::core::cloud::CloudEvent {
        crate::core::cloud::CloudEvent {
            id: format!("event-{seq}"),
            seq,
            entity_type: "product".into(),
            entity_id: entity.into(),
            operation: "upsert".into(),
            version,
            payload: serde_json::json!({ "price": seq }),
        }
    }

    #[tokio::test]
    async fn inbound_applies_events_and_advances_the_feed_cursor() {
        let db = database();
        let feed = FakeFeed::new(vec![Ok(ChangePage {
            events: vec![cloud_event(1, 1, "p1"), cloud_event(2, 1, "p2")],
            next_cursor: Some("2".into()),
            has_more: false,
        })]);
        let run = engine(db.clone(), "http://unused".into())
            .run_inbound_once(&feed)
            .await
            .unwrap();
        assert_eq!(run.applied, 2);
        assert_eq!(
            db.checkpoint_get("inbound_feed_cursor").unwrap().as_deref(),
            Some("2")
        );
        assert_eq!(db.local_entities(None, 10).unwrap().len(), 2);
    }

    #[tokio::test]
    async fn inbound_replay_is_deduplicated_by_sequence() {
        let db = database();
        let page = ChangePage {
            events: vec![cloud_event(1, 1, "p1")],
            next_cursor: Some("1".into()),
            has_more: false,
        };
        let feed = FakeFeed::new(vec![Ok(page.clone()), Ok(page)]);
        let engine = engine(db.clone(), "http://unused".into());
        engine.run_inbound_once(&feed).await.unwrap();
        let second = engine.run_inbound_once(&feed).await.unwrap();
        assert_eq!(second.new_events, 0);
        assert_eq!(db.local_entities(None, 10).unwrap().len(), 1);
    }

    #[tokio::test]
    async fn inbound_failure_keeps_the_cursor_unchanged() {
        let db = database();
        let feed = FakeFeed::new(vec![Err(CloudError::new(
            ErrorCategory::NetworkError,
            0,
            "offline",
        ))]);
        assert!(engine(db.clone(), "http://unused".into())
            .run_inbound_once(&feed)
            .await
            .is_err());
        assert_eq!(db.checkpoint_get("inbound_feed_cursor").unwrap(), None);
    }

    #[tokio::test]
    async fn inbound_conflict_is_recorded_and_does_not_block_later_events() {
        let db = database();
        let first = FakeFeed::new(vec![Ok(ChangePage {
            events: vec![cloud_event(1, 5, "p1")],
            next_cursor: Some("1".into()),
            has_more: false,
        })]);
        engine(db.clone(), "http://unused".into())
            .run_inbound_once(&first)
            .await
            .unwrap();
        let older = FakeFeed::new(vec![Ok(ChangePage {
            events: vec![cloud_event(2, 2, "p1"), cloud_event(3, 1, "p2")],
            next_cursor: Some("3".into()),
            has_more: false,
        })]);
        let run = engine(db.clone(), "http://unused".into())
            .run_inbound_once(&older)
            .await
            .unwrap();
        assert_eq!(run.conflicts, 1);
        assert_eq!(run.applied, 1);
        assert_eq!(db.conflicts(Some("open"), 10).unwrap().len(), 1);
        assert_eq!(
            db.checkpoint_get("inbound_feed_cursor").unwrap().as_deref(),
            Some("3")
        );
    }
}
