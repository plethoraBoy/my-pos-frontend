//! Cloud change feed contract consumed by the inbound engine.
//!
//! Contract (served by the cloud/backend, not by this desktop app):
//!
//!   GET {base}/sync/changes?cursor=<opaque>&limit=<n>
//!   Authorization: Bearer <access token>
//!   200 {
//!     "events": [{
//!       "id": "<uuid>", "seq": 123, "entityType": "order", "entityId": "<uuid>",
//!       "operation": "upsert", "version": 4, "payload": { ... }
//!     }],
//!     "nextCursor": "123",
//!     "hasMore": true
//!   }
//!
//! The feed is the durable source of truth for inbound changes. Realtime
//! notifications only wake the worker; losing one never loses data because the
//! cursor is only advanced after events are committed to the local inbox.

use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::future::Future;
use std::pin::Pin;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ErrorCategory {
    NetworkError,
    CloudUnavailable,
    AuthenticationError,
    AuthorizationError,
    RlsPolicyError,
    SchemaMismatch,
    ValidationError,
    DuplicateEvent,
    VersionConflict,
    DatabaseError,
    RateLimitError,
    Timeout,
    UnknownError,
}

impl ErrorCategory {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::NetworkError => "NETWORK_ERROR",
            Self::CloudUnavailable => "CLOUD_UNAVAILABLE",
            Self::AuthenticationError => "AUTHENTICATION_ERROR",
            Self::AuthorizationError => "AUTHORIZATION_ERROR",
            Self::RlsPolicyError => "RLS_POLICY_ERROR",
            Self::SchemaMismatch => "SCHEMA_MISMATCH",
            Self::ValidationError => "VALIDATION_ERROR",
            Self::DuplicateEvent => "DUPLICATE_EVENT",
            Self::VersionConflict => "VERSION_CONFLICT",
            Self::DatabaseError => "DATABASE_ERROR",
            Self::RateLimitError => "RATE_LIMIT_ERROR",
            Self::Timeout => "TIMEOUT",
            Self::UnknownError => "UNKNOWN_ERROR",
        }
    }

    /// Transient categories are retried with backoff; permanent ones stop and
    /// wait for an administrator instead of retrying forever.
    pub fn retryable(self) -> bool {
        matches!(
            self,
            Self::NetworkError
                | Self::CloudUnavailable
                | Self::RateLimitError
                | Self::Timeout
                | Self::DatabaseError
                | Self::AuthenticationError
                | Self::UnknownError
        )
    }

    pub fn guidance(self) -> &'static str {
        match self {
            Self::NetworkError => "Check internet connectivity. The local transaction stays queued and retries automatically.",
            Self::CloudUnavailable => "The cloud API is unavailable. Local operations continue; synchronization resumes automatically.",
            Self::AuthenticationError => "Refresh cloud credentials or sign in again as an administrator.",
            Self::AuthorizationError => "Check the user's restaurant, branch and role permissions.",
            Self::RlsPolicyError => "Check the authenticated user's restaurant, branch and role permissions (RLS rejected the row).",
            Self::SchemaMismatch => "Verify local and cloud migration versions.",
            Self::ValidationError => "Correct the record data; retrying without a fix will fail again.",
            Self::DuplicateEvent => "The event was already processed; no action needed.",
            Self::VersionConflict => "Inspect both versions and resolve the conflict in the Conflict Resolution section.",
            Self::DatabaseError => "Check the local database integrity, then retry.",
            Self::RateLimitError => "The cloud asked us to slow down; retry is automatic.",
            Self::Timeout => "The request timed out; retry is automatic.",
            Self::UnknownError => "Inspect the event detail and server response.",
        }
    }
}

#[derive(Debug, Clone)]
pub struct CloudError {
    pub category: ErrorCategory,
    pub status: u16,
    pub message: String,
}

impl CloudError {
    pub fn new(category: ErrorCategory, status: u16, message: impl Into<String>) -> Self {
        Self {
            category,
            status,
            message: message.into(),
        }
    }

    pub fn retryable(&self) -> bool {
        self.category.retryable()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloudEvent {
    pub id: String,
    pub seq: i64,
    #[serde(rename = "entityType")]
    pub entity_type: String,
    #[serde(rename = "entityId")]
    pub entity_id: String,
    pub operation: String,
    pub version: i64,
    pub payload: Value,
}

#[derive(Debug, Clone, Default)]
pub struct ChangePage {
    pub events: Vec<CloudEvent>,
    pub next_cursor: Option<String>,
    pub has_more: bool,
}

pub type FeedFuture<'a> = Pin<Box<dyn Future<Output = Result<ChangePage, CloudError>> + Send + 'a>>;

pub trait CloudFeed: Send + Sync {
    fn fetch_changes<'a>(&'a self, cursor: Option<&'a str>, limit: usize) -> FeedFuture<'a>;
}

#[derive(Debug, Deserialize)]
struct RawPage {
    #[serde(default)]
    events: Vec<CloudEvent>,
    #[serde(default, rename = "nextCursor")]
    next_cursor: Option<String>,
    #[serde(default, rename = "hasMore")]
    has_more: bool,
}

pub struct HttpCloudFeed {
    pub client: Client,
    pub base_url: String,
    pub token: Option<String>,
}

impl HttpCloudFeed {
    pub fn new(base_url: impl Into<String>, token: Option<String>) -> Self {
        Self {
            client: Client::builder()
                .timeout(std::time::Duration::from_secs(20))
                .build()
                .unwrap_or_else(|_| Client::new()),
            base_url: base_url.into(),
            token,
        }
    }
}

impl CloudFeed for HttpCloudFeed {
    fn fetch_changes<'a>(&'a self, cursor: Option<&'a str>, limit: usize) -> FeedFuture<'a> {
        Box::pin(async move {
            let url = format!("{}/sync/changes", self.base_url.trim_end_matches('/'));
            let mut request = self.client.get(url).query(&[("limit", limit.to_string())]);
            if let Some(cursor) = cursor {
                request = request.query(&[("cursor", cursor)]);
            }
            if let Some(token) = &self.token {
                request = request.bearer_auth(token);
            }
            let response = request.send().await.map_err(|error| {
                if error.is_timeout() {
                    CloudError::new(ErrorCategory::Timeout, 0, error.to_string())
                } else {
                    CloudError::new(ErrorCategory::NetworkError, 0, error.to_string())
                }
            })?;
            let status = response.status().as_u16();
            let text = response.text().await.unwrap_or_default();
            if !(200..300).contains(&status) {
                return Err(classify_http(status, &text));
            }
            let page: RawPage = serde_json::from_str(&text).map_err(|error| {
                CloudError::new(
                    ErrorCategory::SchemaMismatch,
                    status,
                    format!("unexpected change feed response: {error}"),
                )
            })?;
            Ok(ChangePage {
                events: page.events,
                next_cursor: page.next_cursor,
                has_more: page.has_more,
            })
        })
    }
}

/// Maps an HTTP failure from the cloud API to one structured category.
pub fn classify_http(status: u16, body: &str) -> CloudError {
    let lower = body.to_ascii_lowercase();
    let category = match status {
        0 => ErrorCategory::NetworkError,
        401 => ErrorCategory::AuthenticationError,
        403 if lower.contains("row-level security") || lower.contains("rls") => {
            ErrorCategory::RlsPolicyError
        }
        403 => ErrorCategory::AuthorizationError,
        404 | 405 => ErrorCategory::SchemaMismatch,
        408 | 504 => ErrorCategory::Timeout,
        409 => ErrorCategory::VersionConflict,
        400 | 422 => ErrorCategory::ValidationError,
        429 => ErrorCategory::RateLimitError,
        500..=599 => ErrorCategory::CloudUnavailable,
        _ => ErrorCategory::UnknownError,
    };
    CloudError::new(category, status, summarize(body, status))
}

fn summarize(body: &str, status: u16) -> String {
    let value: Option<Value> = serde_json::from_str(body).ok();
    let message = value
        .as_ref()
        .and_then(|v| v.get("message").or_else(|| v.get("error")))
        .and_then(|v| v.as_str())
        .map(str::to_string)
        .unwrap_or_else(|| body.chars().take(300).collect());
    if message.is_empty() {
        format!("HTTP {status}")
    } else {
        format!("HTTP {status}: {message}")
    }
}

/// Exponential backoff with bounded jitter. `seed` keeps the jitter
/// deterministic in tests and random enough in production (event id bytes).
pub fn backoff_seconds(attempts: i64, seed: u64) -> i64 {
    let exponent = (attempts + 1).clamp(0, 9) as u32;
    let base = 2_i64.saturating_pow(exponent).min(300);
    let jitter = base / 5; // +/- 20%
    if jitter == 0 {
        return base;
    }
    let offset = (seed % (2 * jitter as u64 + 1)) as i64 - jitter;
    (base + offset).clamp(1, 300)
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{routing::get, Json, Router};
    use std::net::SocketAddr;

    fn seed(id: &str) -> u64 {
        use sha2::{Digest, Sha256};
        let digest = Sha256::digest(id.as_bytes());
        u64::from_le_bytes(digest[..8].try_into().unwrap())
    }

    #[test]
    fn backoff_grows_and_is_capped_with_jitter() {
        for id in ["a", "b", "c"] {
            let first = backoff_seconds(0, seed(id));
            let later = backoff_seconds(8, seed(id));
            assert!((1..=4).contains(&first));
            assert!((240..=300).contains(&later));
        }
    }

    #[test]
    fn http_errors_map_to_structured_categories() {
        assert_eq!(
            classify_http(401, "{}").category,
            ErrorCategory::AuthenticationError
        );
        assert_eq!(
            classify_http(403, "{\"message\":\"row-level security\"}").category,
            ErrorCategory::RlsPolicyError
        );
        assert_eq!(
            classify_http(403, "{}").category,
            ErrorCategory::AuthorizationError
        );
        assert_eq!(
            classify_http(409, "{}").category,
            ErrorCategory::VersionConflict
        );
        assert_eq!(
            classify_http(429, "{}").category,
            ErrorCategory::RateLimitError
        );
        assert_eq!(
            classify_http(503, "{}").category,
            ErrorCategory::CloudUnavailable
        );
        assert!(classify_http(503, "{}").retryable());
        assert!(!classify_http(409, "{}").retryable());
    }

    #[tokio::test]
    async fn http_feed_reads_a_page_and_sends_the_cursor() {
        let app = Router::new().route(
            "/sync/changes",
            get(
                |axum::extract::Query(query): axum::extract::Query<
                    std::collections::HashMap<String, String>,
                >| async move {
                    assert_eq!(query.get("cursor").map(String::as_str), Some("7"));
                    Json(serde_json::json!({
                        "events": [{
                            "id": "e1", "seq": 8, "entityType": "product", "entityId": "p1",
                            "operation": "upsert", "version": 2, "payload": {"price": 10}
                        }],
                        "nextCursor": "8",
                        "hasMore": false
                    }))
                },
            ),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr: SocketAddr = listener.local_addr().unwrap();
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        let feed = HttpCloudFeed::new(format!("http://{addr}"), None);
        let page = feed.fetch_changes(Some("7"), 50).await.unwrap();
        assert_eq!(page.events.len(), 1);
        assert_eq!(page.next_cursor.as_deref(), Some("8"));
        assert_eq!(page.events[0].entity_type, "product");
    }

    #[tokio::test]
    async fn http_feed_classifies_a_missing_endpoint() {
        let app = Router::new();
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr: SocketAddr = listener.local_addr().unwrap();
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        let feed = HttpCloudFeed::new(format!("http://{addr}"), None);
        let error = feed.fetch_changes(None, 50).await.unwrap_err();
        assert_eq!(error.category, ErrorCategory::SchemaMismatch);
    }
}
