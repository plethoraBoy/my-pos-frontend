use std::time::Duration;
use std::{net::IpAddr, net::ToSocketAddrs};

pub async fn reachable(api_base: &str, timeout_ms: u64) -> bool {
    let base = api_base.trim_end_matches('/');
    let service_root = base.strip_suffix("/api/v1").unwrap_or(base);
    let url = format!("{service_root}/health");
    let client = match reqwest::Client::builder()
        .timeout(Duration::from_millis(timeout_ms))
        .build()
    {
        Ok(client) => client,
        Err(_) => return false,
    };
    match client.get(url).send().await {
        Ok(response) => response.status().is_success(),
        Err(_) => false,
    }
}

/// Distinguishes "no internet" from "internet but the API is down": if the API
/// is unreachable, DNS resolution of its host still proves connectivity.
pub async fn internet_available(api_base: &str) -> bool {
    let host = reqwest::Url::parse(api_base)
        .ok()
        .and_then(|url| url.host_str().map(str::to_owned))
        .unwrap_or_default();
    if host.is_empty() {
        return false;
    }

    let is_loopback = host.eq_ignore_ascii_case("localhost")
        || host
            .parse::<IpAddr>()
            .map(|address| address.is_loopback())
            .unwrap_or(false);
    if is_loopback {
        return resolves_https_host("example.com".to_owned()).await;
    }
    if reachable(api_base, 2_000).await {
        return true;
    }
    resolves_https_host(host).await
}

async fn resolves_https_host(host: String) -> bool {
    tokio::task::spawn_blocking(move || {
        (host.as_str(), 443u16)
            .to_socket_addrs()
            .map(|mut addresses| addresses.next().is_some())
            .unwrap_or(false)
    })
    .await
    .unwrap_or(false)
}
