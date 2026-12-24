use serde_json::{json, Value};
use std::collections::HashMap;
use std::net::{SocketAddr, TcpStream};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{path::BaseDirectory, AppHandle, Manager};

const SERVICES: [(&str, u16); 12] = [
    ("identity", 8001),
    ("orders", 8002),
    ("catalog", 8003),
    ("kitchen", 8004),
    ("payments", 8005),
    ("billing", 8006),
    ("inventory", 8007),
    ("restaurant", 8008),
    ("customers", 8009),
    ("reporting", 8010),
    ("notifications", 8011),
    ("platform", 8012),
];

const CONFIG_KEYS: [&str; 10] = [
    "DATABASE_URL",
    "DIRECT_URL",
    "JWT_SECRET",
    "JWT_REFRESH_SECRET",
    "CORS_ORIGIN",
    "APP_ENV",
    "UPSTREAM_TIMEOUT_MS",
    "RATE_LIMIT_MAX",
    "RUST_LOG",
    "RUST_BACKTRACE",
];

struct ManagedProcess {
    name: String,
    port: u16,
    child: Child,
}

pub struct ManagedServices {
    mode: String,
    message: String,
    processes: Mutex<Vec<ManagedProcess>>,
}

impl ManagedServices {
    pub fn start(
        app: &AppHandle,
        data_dir: &Path,
        settings: HashMap<String, String>,
    ) -> Self {
        let required = ["DATABASE_URL", "JWT_SECRET", "JWT_REFRESH_SECRET"];
        let missing: Vec<_> = required
            .iter()
            .filter(|key| settings.get(**key).is_none_or(|value| value.trim().is_empty()))
            .copied()
            .collect();
        if !missing.is_empty() {
            let template = data_dir.join("backend.env.example");
            if !template.exists() {
                let _ = std::fs::write(
                    template,
                    "# Copy this file to backend.env, then fill in real values.\n\
                     DATABASE_URL=\n\
                     JWT_SECRET=\n\
                     JWT_REFRESH_SECRET=\n",
                );
            }
            return Self::idle(
                "configuration_required",
                &format!(
                    "Copy {} to backend.env and fill in DATABASE_URL, JWT_SECRET, and JWT_REFRESH_SECRET.",
                    data_dir.join("backend.env.example").display()
                ),
            );
        }

        let mut binaries = Vec::with_capacity(SERVICES.len() + 1);
        for (name, port) in SERVICES {
            let binary = format!("skyview-{name}-service.exe");
            match app
                .path()
                .resolve(Path::new("backend").join(&binary), BaseDirectory::Resource)
            {
                Ok(path) if path.is_file() => binaries.push((name.to_string(), port, path)),
                _ => {
                    return Self::idle(
                        "resources_missing",
                        "The bundled microservice files were not found. Rebuild the desktop installer with the backend bundle enabled.",
                    );
                }
            }
        }
        let gateway = match app.path().resolve(
            Path::new("backend").join("skyview-api-gateway.exe"),
            BaseDirectory::Resource,
        ) {
            Ok(path) if path.is_file() => path,
            _ => {
                return Self::idle(
                    "resources_missing",
                    "The API gateway binary was not found in the desktop resources.",
                );
            }
        };

        if port_is_open(8000) {
            return Self::idle(
                "existing_local_backend",
                "A local API already listens on port 8000; the desktop will use it without starting a duplicate backend.",
            );
        }
        if let Some((_, port)) = SERVICES.iter().find(|(_, port)| port_is_open(*port)) {
            return Self::idle(
                "port_conflict",
                &format!("Local backend port {port} is already in use; no bundled services were started."),
            );
        }

        let mut processes = Vec::with_capacity(SERVICES.len() + 1);
        for (name, port, binary) in binaries.into_iter().chain(std::iter::once((
            "api-gateway".to_string(),
            8000,
            gateway,
        ))) {
            let mut command = Command::new(&binary);
            command
                .current_dir(data_dir)
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .env_clear();
            for key in ["SystemRoot", "WINDIR", "TEMP", "TMP"] {
                if let Ok(value) = std::env::var(key) {
                    command.env(key, value);
                }
            }
            for key in CONFIG_KEYS {
                if let Some(value) = settings.get(key) {
                    command.env(key, value);
                }
            }
            for (service, service_port) in SERVICES {
                command.env(
                    format!("SERVICE_{}_URL", service.to_uppercase()),
                    format!("http://127.0.0.1:{service_port}"),
                );
            }
            command
                .env("AUTO_MIGRATE", "false")
                .env("PORT", port.to_string());
            if name == "api-gateway" {
                command.env("API_GATEWAY_PORT", "8000");
            }
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                command.creation_flags(0x08000000);
            }
            match command.spawn() {
                Ok(child) => processes.push(ManagedProcess { name, port, child }),
                Err(error) => {
                    stop_processes(&mut processes);
                    return Self {
                        mode: "start_failed".into(),
                        message: format!("Could not start bundled backend service: {error}"),
                        processes: Mutex::new(Vec::new()),
                    };
                }
            }
        }

        Self {
            mode: "starting".into(),
            message: "Bundled gateway and 12 microservices are starting on loopback.".into(),
            processes: Mutex::new(processes),
        }
    }

    fn idle(mode: &str, message: &str) -> Self {
        Self {
            mode: mode.into(),
            message: message.into(),
            processes: Mutex::new(Vec::new()),
        }
    }

    pub fn status(&self) -> Value {
        let mut processes = self.processes.lock().unwrap_or_else(|error| error.into_inner());
        let services: Vec<_> = processes
            .iter_mut()
            .map(|process| {
                let running = matches!(process.child.try_wait(), Ok(None));
                json!({"name": process.name, "port": process.port, "running": running})
            })
            .collect();
        let mode: &str = if !processes.is_empty() && services.iter().any(|service| service["running"] == false) {
            "degraded"
        } else if processes.len() == SERVICES.len() + 1 {
            "running"
        } else {
            &self.mode
        };
        json!({"mode": mode, "message": self.message, "services": services})
    }

    pub fn shutdown(&self) {
        let mut processes = self.processes.lock().unwrap_or_else(|error| error.into_inner());
        stop_processes(&mut processes);
    }
}

fn port_is_open(port: u16) -> bool {
    TcpStream::connect_timeout(
        &SocketAddr::from(([127, 0, 0, 1], port)),
        Duration::from_millis(100),
    )
    .is_ok()
}

fn stop_processes(processes: &mut Vec<ManagedProcess>) {
    for process in processes.iter_mut().rev() {
        let _ = process.child.kill();
        let _ = process.child.wait();
    }
    processes.clear();
}

impl Drop for ManagedServices {
    fn drop(&mut self) {
        self.shutdown();
    }
}
