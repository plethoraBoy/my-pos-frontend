import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  buildKitchenTicketCommand,
  buildReceiptCommand,
  drawerPulseBytes,
} from "../../../packages/hardware/src/escpos";

type Listener<T> = (value: T) => void;
type Unsubscribe = () => void;

interface Emitter<T> {
  listeners: Set<Listener<T>>;
  emit(value: T): void;
  subscribe(listener: Listener<T>): Unsubscribe;
}

function emitter<T>(): Emitter<T> {
  const listeners = new Set<Listener<T>>();
  return {
    listeners,
    emit(value) {
      for (const listener of listeners) listener(value);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const cacheChanges = emitter<string>();
const hardwareChanges = emitter<Record<string, unknown>>();
const syncChanges = emitter<Record<string, unknown>>();
const shortcutEvents = emitter<Record<string, unknown>>();
const scannerEvents = emitter<Record<string, unknown>>();

const SHORTCUTS = [
  { id: "focusSearch", key: "F2", modifiers: [] },
  { id: "pay", key: "F9", modifiers: [] },
  { id: "closeModal", key: "Escape", modifiers: [] },
  { id: "print", key: "P", modifiers: ["ctrl"] },
  { id: "print", key: "P", modifiers: ["meta"] },
];

function shortcutFromEvent(event: KeyboardEvent) {
  const modifiers: string[] = [];
  if (event.ctrlKey) modifiers.push("ctrl");
  if (event.metaKey) modifiers.push("meta");
  if (event.shiftKey) modifiers.push("shift");
  if (event.altKey) modifiers.push("alt");
  return SHORTCUTS.find(
    (binding) =>
      binding.key.toLowerCase() === event.key.toLowerCase() &&
      binding.modifiers.length === modifiers.length &&
      binding.modifiers.every((modifier) => modifiers.includes(modifier)),
  );
}

let scannerBuffer = "";
let scannerLastKey = 0;

function attachInputListeners() {
  window.addEventListener("keydown", (event) => {
    const shortcut = shortcutFromEvent(event);
    if (shortcut) {
      event.preventDefault();
      shortcutEvents.emit({ ...shortcut, at: new Date().toISOString() });
    }
    const now = Date.now();
    if (event.key.length === 1) {
      if (now - scannerLastKey > 200) scannerBuffer = "";
      scannerBuffer += event.key;
      scannerLastKey = now;
      if (scannerBuffer.length >= 128) scannerBuffer = scannerBuffer.slice(-128);
    } else if (event.key === "Enter" && scannerBuffer.length >= 3 && now - scannerLastKey < 200) {
      scannerEvents.emit({ code: scannerBuffer, source: "keyboard-wedge", at: new Date().toISOString() });
      scannerBuffer = "";
    }
  });
}

function printerTarget(preferences: Record<string, unknown>) {
  const printer = (preferences.printer ?? {}) as Record<string, unknown>;
  const host = typeof printer.host === "string" ? printer.host : "";
  const port = Number(printer.port ?? 9100);
  return host && Number.isFinite(port) ? { host, port } : null;
}

function unavailable(kind: string, message: string) {
  return {
    overall: "unavailable",
    components: [
      { id: kind, kind, state: "unavailable", message, lastCheckedAt: new Date().toISOString() },
    ],
  };
}

function ready(kind: string, detail: string) {
  return {
    overall: "ready",
    components: [
      { id: kind, kind, state: "ready", message: detail, lastCheckedAt: new Date().toISOString() },
    ],
  };
}

async function printBytes(bytes: Uint8Array, kind: "receipt-printer" | "kitchen-printer") {
  const preferences = await invoke<Record<string, unknown>>("preferences_get");
  const target = printerTarget(preferences);
  if (!target) {
    return unavailable(kind, "No LAN printer configured. Set printer.host and printer.port in settings.");
  }
  const result = await invoke<{ ok: boolean; detail: string }>("printer_send", {
    host: target.host,
    port: target.port,
    bytes: Array.from(bytes),
  });
  const status = result.ok ? ready(kind, result.detail) : unavailable(kind, result.detail);
  hardwareChanges.emit(status);
  return status;
}

function mapStatus(counts: Record<string, unknown>, online: boolean) {
  const pending = Number(counts.pending ?? 0);
  const processing = Number(counts.processing ?? 0);
  const failed = Number(counts.failed ?? 0) + Number(counts.dead_letter ?? 0);
  const conflicts = Number(counts.conflicts ?? 0);
  const lastSyncedAt = typeof counts.lastSyncedAt === "string" ? counts.lastSyncedAt : undefined;
  return {
    status: pending + processing > 0 ? "PENDING" : conflicts > 0 ? "CONFLICT" : failed > 0 ? "FAILED" : "SYNCED",
    online,
    pending,
    syncing: processing,
    failed: failed + conflicts,
    ...(lastSyncedAt ? { lastSyncedAt } : {}),
  };
}

async function currentSyncStatus() {
  const counts = await invoke<Record<string, number>>("sync_status");
  const network = await invoke<{ online: boolean }>("network_status");
  return mapStatus(counts, network.online);
}

function scheduleSync() {
  window.setTimeout(async () => {
    try {
      await invoke("sync_trigger");
      syncChanges.emit(await currentSyncStatus());
    } catch {
      // The outbox remains durable; the next online event retries it.
    }
  }, 0);
}

function mapOperation(op: Record<string, unknown>) {
  const status = String(op.status ?? "pending");
  const mapped = status === "synced" ? "SYNCED" : status === "conflict" ? "CONFLICT" : status === "failed" ? "FAILED" : "PENDING";
  return {
    id: op.id,
    idempotencyKey: op.idempotency_key,
    type: op.kind,
    payload: op.payload,
    createdAt: op.created_at,
    attempts: op.attempts,
    status: mapped,
    ...(op.last_error ? { lastError: op.last_error } : {}),
    ...(op.next_attempt_at ? { nextAttemptAt: op.next_attempt_at } : {}),
  };
}

interface BridgeApi {
  api: { request(input: Record<string, unknown>): Promise<any> };
  app: {
    getInfo(): Promise<any>;
    getStartupConfig(): Promise<any>;
    getStorageStatus(): Promise<any>;
    getLanInfo(): Promise<any>;
    onStorageError(listener: (value: any) => void): Unsubscribe;
    openExternal(url: string): Promise<void>;
  };
  preferences: {
    get(): Promise<Record<string, unknown>>;
    set(value: Record<string, unknown>): Promise<Record<string, unknown>>;
    onChange(listener: (value: any) => void): Unsubscribe;
  };
  locale: { set(locale: string): Promise<string> };
  cache: {
    get(key: string): Promise<unknown>;
    set(key: string, value: unknown): Promise<void>;
    onChange(listener: (key: string) => void): Unsubscribe;
  };
  offline: {
    enqueue(operation: any): Promise<any>;
    list(): Promise<any[]>;
    remove(id: string): Promise<void>;
    clear(): Promise<void>;
    retry(id?: string): Promise<void>;
    onChange(listener: () => void): Unsubscribe;
  };
  hardware: {
    getStatus(): Promise<any>;
    printReceipt(receipt: any): Promise<any>;
    printKitchenTicket(ticket: any): Promise<any>;
    openDrawer(options?: any): Promise<any>;
    showCustomerDisplay(message: any): Promise<any>;
    configureScanner(config: any): Promise<any>;
    onStatus(listener: (status: any) => void): Unsubscribe;
  };
  scanner: { onScan(listener: (event: any) => void): Unsubscribe };
  shortcuts: {
    getBindings(): Promise<any[]>;
    onShortcut(listener: (event: any) => void): Unsubscribe;
  };
  sync: {
    getStatus(): Promise<any>;
    trigger(): Promise<any>;
    onStatus(listener: (status: any) => void): Unsubscribe;
  };
  auth: {
    setTokens(tokens: { accessToken: string; refreshToken: string }): Promise<void>;
    clearTokens(): Promise<void>;
    hasTokens(): Promise<boolean>;
  };
  updater: {
    getStatus(): Promise<any>;
    check(): Promise<any>;
    download(): Promise<any>;
    install(): Promise<void>;
    onStatus(listener: (status: any) => void): Unsubscribe;
  };
}

export function installBridge() {
  if (window.posDesktop) return;
  attachInputListeners();
  void listen("skyview://cache-changed", (event) => cacheChanges.emit(String(event.payload)));
  void listen<string>("skyview://navigate", (event) => {
    const target = String(event.payload ?? "");
    if (!target.startsWith("/")) return;
    window.history.pushState({}, "", target);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });

  const bridge: BridgeApi = {
    api: {
      request: (input) => invoke("api_request", { input }),
    },
    app: {
      getInfo: () => invoke("app_get_info"),
      getStartupConfig: () => invoke("app_get_startup_config"),
      getStorageStatus: () => invoke("app_get_storage_status"),
      getLanInfo: async () => {
        const config = await invoke<{
          apiBaseUrl: string;
          backendBaseUrl: string;
          embeddedIdentityBaseUrl?: string | null;
          embeddedBackend: { ready: boolean };
        }>("app_get_startup_config");
        return {
          origin: config.apiBaseUrl,
          backendHealthUrl: config.backendBaseUrl,
          backendStatus: config.embeddedBackend.ready
            ? config.embeddedIdentityBaseUrl
              ? "embedded-identity-fallback"
              : "embedded-health-only"
            : "starting",
        };
      },
      onStorageError: () => () => {},
      openExternal: (url) => invoke("app_open_external", { url }),
    },
    preferences: {
      get: () => invoke("preferences_get"),
      set: (value) => invoke("preferences_set", { value }),
      onChange: () => () => {},
    },
    locale: {
      set: (locale) => invoke("locale_set", { locale }),
    },
    cache: {
      get: (key) => invoke("cache_get", { key }),
      set: async (key, value) => {
        await invoke("cache_set", { key, value });
        cacheChanges.emit(key);
      },
      onChange: cacheChanges.subscribe,
    },
    offline: {
      enqueue: async (operation) => {
        const result = await invoke<Record<string, unknown>>("offline_enqueue", { input: operation });
        scheduleSync();
        return mapOperation(result);
      },
      list: async () => {
        const rows = await invoke<Record<string, unknown>[]>("offline_list");
        return rows.map(mapOperation);
      },
      remove: (id) => invoke("offline_remove", { id }),
      clear: () => invoke("offline_clear"),
      retry: async (id) => {
        await invoke("offline_retry", { id: id ?? null });
        scheduleSync();
      },
      onChange: () => () => {},
    },
    hardware: {
      getStatus: async () => {
        const preferences = await invoke<Record<string, unknown>>("preferences_get");
        const target = printerTarget(preferences);
        if (!target) return unavailable("receipt-printer", "No LAN printer configured.");
        const result = await invoke<{ ok: boolean; detail: string }>("printer_probe", {
          host: target.host,
          port: target.port,
        });
        return result.ok ? ready("receipt-printer", result.detail) : unavailable("receipt-printer", result.detail);
      },
      printReceipt: (receipt) => printBytes(buildReceiptCommand(receipt as never).bytes, "receipt-printer"),
      printKitchenTicket: (ticket) =>
        printBytes(buildKitchenTicketCommand(ticket as never).bytes, "kitchen-printer"),
      openDrawer: async (options) => {
        const preferences = await invoke<Record<string, unknown>>("preferences_get");
        const target = printerTarget(preferences);
        if (!target) return unavailable("cash-drawer", "No LAN printer configured for the drawer pulse.");
        const result = await invoke<{ ok: boolean; detail: string }>("printer_send", {
          host: target.host,
          port: target.port,
          bytes: Array.from(drawerPulseBytes(options?.pulseMs ?? 100)),
        });
        return result.ok ? ready("cash-drawer", result.detail) : unavailable("cash-drawer", result.detail);
      },
      showCustomerDisplay: async () =>
        unavailable("customer-display", "Customer display is not supported by this device."),
      configureScanner: async (config) => {
        await invoke("preferences_set", {
          value: { scanner: config },
        });
        return ready("scanner", "Keyboard-wedge scanner enabled");
      },
      onStatus: hardwareChanges.subscribe,
    },
    scanner: { onScan: scannerEvents.subscribe },
    shortcuts: {
      getBindings: async () => SHORTCUTS,
      onShortcut: shortcutEvents.subscribe,
    },
    sync: {
      getStatus: currentSyncStatus,
      trigger: async () => {
        await invoke("sync_trigger");
        const status = await currentSyncStatus();
        syncChanges.emit(status);
        return status;
      },
      onStatus: syncChanges.subscribe,
    },
    auth: {
      setTokens: (tokens) =>
        invoke("auth_set_tokens", {
          tokens: { access: tokens.accessToken, refresh: tokens.refreshToken },
        }),
      clearTokens: () => invoke("auth_clear_tokens"),
      hasTokens: () => invoke("auth_has_tokens"),
    },
    updater: {
      getStatus: async () => ({
        status: "disabled",
        message: "No release feed is configured for this build.",
      }),
      check: async () => ({
        status: "disabled",
        message: "No release feed is configured for this build.",
      }),
      download: async () => ({
        status: "disabled",
        message: "No release feed is configured for this build.",
      }),
      install: async () => {
        throw new Error("No release feed is configured for this build.");
      },
      onStatus: () => () => {},
    },
  };

  window.posDesktop = bridge;
  window.addEventListener("online", () => scheduleSync());
}
