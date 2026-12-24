//! Native desktop UI for Skyview POS. No WebView, no browser runtime.
//! It shares the local SQLite outbox, credential store and sync engine with the
//! Tauri mobile shell, and talks to the Axum gateway directly.

use eframe::egui;
use serde_json::{json, Value};
use skyview_tauri_lib::api_base_url;
use skyview_tauri_lib::core::auth::Secrets;
use skyview_tauri_lib::core::db::{Database, NewOperation};
use skyview_tauri_lib::core::http::{client, perform, ApiRequest, ApiResponse};
use skyview_tauri_lib::core::sync::SyncEngine;
use skyview_tauri_lib::core::worker;
use std::path::PathBuf;
use std::sync::Arc;
use tokio::runtime::Runtime;

struct Page {
    label: &'static str,
    endpoint: &'static str,
    fields: &'static [&'static str],
}

const PAGES: &[Page] = &[
    Page {
        label: "Dashboard",
        endpoint: "/api/v1/reports/dashboard",
        fields: &[],
    },
    Page {
        label: "POS Terminal",
        endpoint: "/api/v1/menu-items",
        fields: &[],
    },
    Page {
        label: "Orders",
        endpoint: "/api/v1/orders",
        fields: &["customerId", "tableId", "notes"],
    },
    Page {
        label: "Invoices",
        endpoint: "/api/v1/invoices",
        fields: &["orderId", "notes"],
    },
    Page {
        label: "Payments",
        endpoint: "/api/v1/payments",
        fields: &["orderId", "amount", "method"],
    },
    Page {
        label: "Menu Items",
        endpoint: "/api/v1/menu-items",
        fields: &["name", "sku", "price", "categoryId"],
    },
    Page {
        label: "Categories",
        endpoint: "/api/v1/categories",
        fields: &["name", "description"],
    },
    Page {
        label: "Inventory",
        endpoint: "/api/v1/inventory",
        fields: &["name", "quantity", "unit"],
    },
    Page {
        label: "Recipes",
        endpoint: "/api/v1/recipes",
        fields: &["name", "itemId", "quantity"],
    },
    Page {
        label: "Kitchen",
        endpoint: "/api/v1/kitchen/tickets",
        fields: &["orderId", "stationId", "status"],
    },
    Page {
        label: "Tables",
        endpoint: "/api/v1/tables",
        fields: &["name", "floorId", "seats"],
    },
    Page {
        label: "Reservations",
        endpoint: "/api/v1/reservations",
        fields: &["customerId", "tableId", "reservedAt"],
    },
    Page {
        label: "Customers",
        endpoint: "/api/v1/customers",
        fields: &["name", "phone", "email"],
    },
    Page {
        label: "Loyalty",
        endpoint: "/api/v1/loyalty",
        fields: &["customerId", "points"],
    },
    Page {
        label: "Staff",
        endpoint: "/api/v1/users",
        fields: &["name", "email", "roleId"],
    },
    Page {
        label: "Roles",
        endpoint: "/api/v1/roles",
        fields: &["name", "description"],
    },
    Page {
        label: "Branches",
        endpoint: "/api/v1/branches",
        fields: &["name", "code", "address"],
    },
    Page {
        label: "Shifts",
        endpoint: "/api/v1/shifts",
        fields: &["userId", "startedAt", "endedAt"],
    },
    Page {
        label: "Stations",
        endpoint: "/api/v1/stations",
        fields: &["name", "type"],
    },
    Page {
        label: "Discounts",
        endpoint: "/api/v1/discounts",
        fields: &["name", "percentage", "code"],
    },
    Page {
        label: "Taxes",
        endpoint: "/api/v1/taxes",
        fields: &["name", "percentage"],
    },
    Page {
        label: "Waste",
        endpoint: "/api/v1/waste",
        fields: &["itemId", "quantity", "reason"],
    },
    Page {
        label: "Purchase Orders",
        endpoint: "/api/v1/purchase-orders",
        fields: &["supplierId", "itemId", "quantity"],
    },
    Page {
        label: "Refunds",
        endpoint: "/api/v1/refunds",
        fields: &["orderId", "amount", "reason"],
    },
    Page {
        label: "Reports",
        endpoint: "/api/v1/reports/sales",
        fields: &[],
    },
    Page {
        label: "Audit Logs",
        endpoint: "/api/v1/audit",
        fields: &[],
    },
    Page {
        label: "Integrations",
        endpoint: "/api/v1/integrations",
        fields: &["name", "config"],
    },
    Page {
        label: "Automation",
        endpoint: "/api/v1/automation/tasks",
        fields: &["name", "schedule", "action"],
    },
    Page {
        label: "Settings",
        endpoint: "/api/v1/settings",
        fields: &["key", "value"],
    },
    Page {
        label: "Theme Designer",
        endpoint: "/api/v1/settings/theme-config",
        fields: &["key", "value"],
    },
];

#[derive(Clone, Copy, PartialEq, Eq)]
enum Screen {
    Login,
    Page(usize),
}

struct NativeApp {
    rt: Runtime,
    db: Arc<Database>,
    secrets: Arc<Secrets>,
    sync: Arc<SyncEngine>,
    api_base: String,
    http: reqwest::Client,
    token: Option<String>,
    screen: Screen,
    identifier: String,
    password: String,
    status: String,
    rows: Vec<Value>,
    selected: Option<usize>,
    form: Vec<String>,
    menu: Vec<Value>,
    cart: Vec<(String, String, f64, u32)>,
}

impl NativeApp {
    fn new() -> Self {
        let data_dir = dirs::data_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("com.skyview.pos");
        let db = Arc::new(
            Database::open(&data_dir.join("skyview.sqlite")).expect("open local database"),
        );
        let secrets = Arc::new(Secrets);
        let api_base = api_base_url();
        let sync = Arc::new(SyncEngine::new(
            db.clone(),
            secrets.clone(),
            api_base.clone(),
        ));
        let token = secrets.access_token();
        let app = Self {
            rt: Runtime::new().expect("tokio runtime"),
            db,
            secrets,
            sync,
            api_base,
            http: client(15_000),
            token,
            screen: Screen::Login,
            identifier: String::new(),
            password: String::new(),
            status: String::new(),
            rows: Vec::new(),
            selected: None,
            form: Vec::new(),
            menu: Vec::new(),
            cart: Vec::new(),
        };
        let prepared = worker::prepare(app.sync.clone(), app.api_base.clone());
        app.rt.spawn(prepared.task);
        app
    }

    fn request(
        &self,
        method: &str,
        path: &str,
        body: Option<Value>,
        idempotency: Option<String>,
    ) -> ApiResponse {
        let request = ApiRequest {
            method: method.to_string(),
            path: path.to_string(),
            query: None,
            body,
            idempotency_key: idempotency,
        };
        self.rt.block_on(perform(
            &self.http,
            &self.api_base,
            &request,
            self.token.as_deref(),
        ))
    }

    fn login(&mut self) {
        let response = self.request(
            "POST",
            "/api/v1/auth/login",
            Some(json!({ "identifier": self.identifier, "password": self.password })),
            None,
        );
        if !response.ok {
            self.status = response
                .error
                .map(|e| e.message)
                .unwrap_or("Sign-in failed".into());
            return;
        }
        if let Some(data) = response.data {
            let access = data
                .get("accessToken")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let refresh = data
                .get("refreshToken")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            if access.is_empty() {
                self.status = "Sign-in response had no access token".into();
                return;
            }
            if !refresh.is_empty() {
                if let Err(error) = self.secrets.set_tokens(&access, &refresh) {
                    self.status = format!("Secure token store: {error}");
                    return;
                }
            }
            self.token = Some(access);
            self.screen = Screen::Page(0);
            self.status = "Signed in".into();
            self.load_page(0);
        }
    }

    fn load_page(&mut self, index: usize) {
        self.screen = Screen::Page(index);
        self.selected = None;
        self.form.clear();
        let endpoint = PAGES[index].endpoint.to_string();
        let response = self.request("GET", &endpoint, None, None);
        if response.ok {
            self.rows = response
                .data
                .and_then(|v| v.as_array().cloned())
                .unwrap_or_default();
            if let Ok(value) = serde_json::to_string(&self.rows) {
                let _ = self
                    .db
                    .state_set(&format!("native:cache:{endpoint}"), &value);
            }
            self.status = format!("{} — {} records", PAGES[index].label, self.rows.len());
            if index == 1 {
                self.menu = self.rows.clone();
            }
        } else {
            let cached = self
                .db
                .state_get(&format!("native:cache:{endpoint}"))
                .ok()
                .flatten();
            self.rows = cached
                .and_then(|value| serde_json::from_str::<Vec<Value>>(&value).ok())
                .unwrap_or_default();
            self.status = if self.rows.is_empty() {
                format!(
                    "Offline: no cached data for {}. Connect to the gateway to load it.",
                    PAGES[index].label
                )
            } else {
                format!("Offline: showing cached {} records", self.rows.len())
            };
        }
    }

    fn save(&mut self, index: usize) {
        let page = &PAGES[index];
        let mut object = serde_json::Map::new();
        for (field, value) in page.fields.iter().zip(self.form.iter()) {
            if !value.trim().is_empty() {
                object.insert(field.to_string(), Value::String(value.trim().to_string()));
            }
        }
        if object.is_empty() {
            self.status = "Fill at least one field".into();
            return;
        }
        let body = Value::Object(object);
        let (method, path) = match self.selected {
            Some(row) => (
                "PUT",
                format!("{}/{}", page.endpoint, row_id(&self.rows[row])),
            ),
            None => ("POST", page.endpoint.to_string()),
        };
        let key = uuid::Uuid::new_v4().to_string();
        let response = self.request(method, &path, Some(body.clone()), Some(key.clone()));
        if response.ok {
            self.status = format!("Saved {}", page.label);
            self.form.clear();
            self.selected = None;
            self.load_page(index);
        } else if let Err(error) = self.db.enqueue(NewOperation {
            kind: "native_crud".into(),
            method: method.into(),
            path,
            payload: body,
            idempotency_key: Some(key),
        }) {
            self.status = format!("Offline queue rejected the change: {error}");
        } else {
            self.status = "Queued offline — will sync when the gateway is reachable".to_string();
        }
    }

    fn delete(&mut self, index: usize) {
        let Some(row) = self.selected else { return };
        let page = &PAGES[index];
        let path = format!("{}/{}", page.endpoint, row_id(&self.rows[row]));
        let key = uuid::Uuid::new_v4().to_string();
        let response = self.request("DELETE", &path, None, Some(key.clone()));
        if response.ok {
            self.status = format!("Deleted from {}", page.label);
            self.selected = None;
            self.load_page(index);
        } else {
            let body = self.rows[row].clone();
            match self.db.enqueue(NewOperation {
                kind: "native_crud".into(),
                method: "DELETE".into(),
                path,
                payload: body,
                idempotency_key: Some(key),
            }) {
                Ok(_) => self.status = "Delete queued offline".into(),
                Err(error) => self.status = format!("Offline queue rejected the delete: {error}"),
            }
        }
    }

    fn checkout(&mut self) {
        if self.cart.is_empty() {
            self.status = "Cart is empty".into();
            return;
        }
        let local_id = uuid::Uuid::new_v4().to_string();
        let lines: Vec<Value> = self
            .cart
            .iter()
            .map(|(id, name, price, qty)| json!({ "itemId": id, "name": name, "price": price, "quantity": qty }))
            .collect();
        // Sum in integer minor units so repeated float addition cannot drift a cent.
        let total_minor: i64 = self
            .cart
            .iter()
            .map(|(_, _, price, qty)| (price * 100.0).round() as i64 * *qty as i64)
            .sum();
        let total = total_minor as f64 / 100.0;
        let payload = json!({
            "localId": local_id,
            "lines": lines,
            "total": total,
            "source": "native-desktop",
        });
        let key = uuid::Uuid::new_v4().to_string();
        match self.db.enqueue_order(
            NewOperation {
                kind: "order".into(),
                method: "POST".into(),
                path: "/api/v1/orders".into(),
                payload: payload.clone(),
                idempotency_key: Some(key),
            },
            &local_id,
        ) {
            Ok(_) => {
                self.cart.clear();
                match self.rt.block_on(self.sync.run_once()) {
                    Ok(counts) if counts.pending == 0 => {
                        self.status = "Order confirmed by server".into()
                    }
                    Ok(counts) => {
                        self.status = format!(
                            "Order queued offline — {} operations pending",
                            counts.pending
                        )
                    }
                    Err(error) => {
                        self.status = format!("Sync error: {error}; order remains queued")
                    }
                }
            }
            Err(error) => self.status = format!("Could not store offline order: {error}"),
        }
    }

    fn sync_now(&mut self) {
        match self.rt.block_on(self.sync.run_once()) {
            Ok(counts) => {
                self.status = format!(
                    "Sync: {} pending, {} synced, {} failed, {} conflicts",
                    counts.pending, counts.synced, counts.failed, counts.conflicts
                )
            }
            Err(error) => self.status = format!("Sync failed: {error}"),
        }
    }

    fn draw_login(&mut self, ui: &mut egui::Ui) {
        ui.vertical_centered(|ui| {
            ui.add_space(80.0);
            ui.heading("Skyview POS — native desktop");
            ui.label("Sign in to the restaurant gateway");
            ui.add_space(20.0);
        });
        ui.allocate_ui_with_layout(
            egui::vec2(360.0, 220.0),
            egui::Layout::top_down(egui::Align::Center),
            |ui| {
                ui.label("Email or username");
                ui.text_edit_singleline(&mut self.identifier);
                ui.label("Password");
                ui.add(egui::TextEdit::singleline(&mut self.password).password(true));
                if ui.button("Sign in").clicked() {
                    self.login();
                }
                ui.label(&self.status);
            },
        );
    }

    fn draw_sidebar(&mut self, ui: &mut egui::Ui) {
        ui.heading("Skyview POS");
        ui.separator();
        for (index, page) in PAGES.iter().enumerate() {
            if ui
                .selectable_label(self.screen == Screen::Page(index), page.label)
                .clicked()
            {
                self.load_page(index);
            }
        }
        ui.separator();
        if ui.button("Sync now").clicked() {
            self.sync_now();
        }
        if ui.button("Sign out").clicked() {
            let _ = self.secrets.clear();
            self.token = None;
            self.screen = Screen::Login;
        }
    }

    fn draw_page(&mut self, ui: &mut egui::Ui, index: usize) {
        let page = &PAGES[index];
        ui.horizontal(|ui| {
            ui.heading(page.label);
            ui.label(format!("gateway: {}", self.api_base));
        });
        ui.label(&self.status);
        ui.separator();
        if index == 1 {
            self.draw_pos(ui);
            return;
        }
        egui::ScrollArea::vertical().show(ui, |ui| {
            for (position, row) in self.rows.iter().enumerate() {
                let label = row
                    .get("name")
                    .or_else(|| row.get("email"))
                    .or_else(|| row.get("id"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("record")
                    .to_string();
                if ui
                    .selectable_label(self.selected == Some(position), label)
                    .clicked()
                {
                    self.selected = Some(position);
                    self.form = page
                        .fields
                        .iter()
                        .map(|field| {
                            row.get(field)
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string()
                        })
                        .collect();
                }
            }
            if self.rows.is_empty() {
                ui.label("No records available offline or from the gateway.");
            }
        });
        ui.separator();
        if !page.fields.is_empty() {
            for (i, field) in page.fields.iter().enumerate() {
                if self.form.len() <= i {
                    self.form.push(String::new());
                }
                ui.horizontal(|ui| {
                    ui.label(*field);
                    ui.text_edit_singleline(&mut self.form[i]);
                });
            }
            ui.horizontal(|ui| {
                if ui
                    .button(if self.selected.is_some() {
                        "Update"
                    } else {
                        "Create"
                    })
                    .clicked()
                {
                    self.save(index);
                }
                if ui.button("Delete").clicked() {
                    self.delete(index);
                }
                if ui.button("New").clicked() {
                    self.selected = None;
                    self.form.clear();
                }
            });
        }
    }

    fn draw_pos(&mut self, ui: &mut egui::Ui) {
        ui.heading("Offline billing");
        ui.horizontal(|ui| {
            if ui.button("Reload menu").clicked() {
                self.load_page(1);
            }
            ui.label(format!("menu items: {}", self.menu.len()));
        });
        egui::ScrollArea::vertical()
            .max_height(260.0)
            .show(ui, |ui| {
                for item in &self.menu {
                    let name = item.get("name").and_then(|v| v.as_str()).unwrap_or("item");
                    let id = row_id(item);
                    let price = item.get("price").and_then(|v| v.as_f64()).unwrap_or(0.0);
                    if ui.button(format!("{name}  {price:.2}")).clicked() {
                        self.cart.push((id, name.to_string(), price, 1));
                    }
                }
            });
        ui.separator();
        let mut remove_index = None;
        for (index, (_, name, price, qty)) in self.cart.iter_mut().enumerate() {
            ui.horizontal(|ui| {
                ui.label(format!("{name} x {qty} @ {price:.2}"));
                ui.add(egui::DragValue::new(qty).range(1..=99));
                if ui.button("Remove").clicked() {
                    remove_index = Some(index);
                }
            });
        }
        if let Some(index) = remove_index {
            self.cart.remove(index);
        }
        let total: f64 = self
            .cart
            .iter()
            .map(|(_, _, price, qty)| price * *qty as f64)
            .sum();
        ui.label(format!("Total: {total:.2}"));
        if ui.button("Create order").clicked() {
            self.checkout();
        }
    }
}

fn row_id(row: &Value) -> String {
    row.get("id")
        .or_else(|| row.get("Id"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string()
}

impl eframe::App for NativeApp {
    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        if self.screen == Screen::Login {
            self.draw_login(ui);
            return;
        }
        egui::Panel::left("navigation").show(ui, |ui| {
            egui::ScrollArea::vertical().show(ui, |ui| self.draw_sidebar(ui));
        });
        egui::CentralPanel::default().show(ui, |ui| {
            let Screen::Page(index) = self.screen else {
                return;
            };
            self.draw_page(ui, index);
        });
    }
}

fn main() -> eframe::Result<()> {
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_title("Skyview POS")
            .with_inner_size([1280.0, 800.0])
            .with_min_inner_size([800.0, 600.0]),
        ..Default::default()
    };
    eframe::run_native(
        "Skyview POS",
        options,
        Box::new(|_cc| Ok(Box::new(NativeApp::new()))),
    )
}
