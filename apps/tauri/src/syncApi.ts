/**
 * Typed client for the local Cloud Sync Center commands.
 *
 * Every call goes through Tauri IPC to the Rust core, which reads the real
 * SQLite state or probes the network. Nothing here is mocked.
 */
import { invoke } from "@tauri-apps/api/core";

export interface SyncCounts {
  pending: number;
  synced: number;
  failed: number;
  conflicts: number;
  processing: number;
  dead_letter: number;
}

export interface WorkerStatus {
  worker: string;
  status: string;
  startedAt: string;
  lastHeartbeat: string;
  lastCycleAt: string | null;
  processed: number;
  failed: number;
  lastError: string | null;
}

export interface SyncOverview {
  outbox: SyncCounts;
  inbox: { pending: number; failed: number };
  openConflicts: number;
  workers: WorkerStatus[];
  settings: Record<string, unknown>;
  lastActivityAt: string | null;
  lastSyncedAt: string | null;
  checkpoints: { inboundSequence: string | null; inboundFeed: string | null };
  schemaVersion: number;
  databasePath: string;
  apiBaseUrl: string;
  hasAccessToken: boolean;
  generatedAt: string;
}

export interface SyncHealth {
  sqlite: {
    ok: boolean;
    integrity: string;
    path: string;
    sizeBytes: number;
    schemaVersion: number;
    lastActivityAt: string | null;
    lastSyncedAt: string | null;
    pendingOutbox: number;
    pendingInbox: number;
    failedInbox: number;
    openConflicts: number;
  };
  cloud: {
    apiBaseUrl: string;
    internetAvailable: boolean;
    apiReachable: boolean;
    latencyMs: number;
    authenticated: boolean;
  };
  embeddedBackend: {
    baseUrl: string;
    reachable: boolean;
    latencyMs: number;
    error: string | null;
  };
  managedBackend: {
    mode: string;
    message: string;
    services: { name: string; port: number; running: boolean }[];
  };
  workers: WorkerStatus[];
  checkedAt: string;
}

export interface ActivityRow {
  id: string;
  eventId: string;
  direction: string;
  attempt: number;
  status: string;
  errorCategory: string | null;
  durationMs: number | null;
  at: string;
  entityType: string | null;
  entityId: string | null;
}

export interface OutboxRow {
  id: string;
  kind: string;
  method: string;
  path: string;
  payload: unknown;
  idempotency_key: string;
  status: string;
  attempts: number;
  last_error: string | null;
  created_at: string;
  next_attempt_at: string;
  confirmed_at: string | null;
  entity_type: string | null;
  entity_id: string | null;
  last_attempt_at: string | null;
  completed_at: string | null;
  error_category: string | null;
  lease_owner: string | null;
  lease_expires_at: string | null;
  batch_id: string | null;
  server_response: string | null;
}

export interface EventAttempt {
  attempt: number;
  status: string;
  errorCategory: string | null;
  errorDetail: string | null;
  durationMs: number | null;
  at: string;
}

export interface EventDetail {
  event: Record<string, unknown>;
  attempts: EventAttempt[];
  guidance: string;
  secretRedaction: string;
}

export interface ConflictRow {
  id: string;
  source: "inbound" | "outbound";
  entityType: string;
  entityId: string;
  localVersion: number | null;
  cloudVersion: number | null;
  localPayload: unknown;
  cloudPayload: unknown;
  reason: string;
  status: string;
  resolution?: string | null;
  resolvedBy?: string | null;
  resolvedAt?: string | null;
  createdAt: string;
}

export interface BatchRow {
  id: string;
  direction: string;
  startedAt: string;
  completedAt: string | null;
  attempted: number;
  succeeded: number;
  failed: number;
  result: string | null;
}

export interface CompareResult {
  generatedAt: string;
  entities: Array<{
    entityType: string;
    localMirror: number;
    pendingOutbound: number;
    failedOutbound: number;
    openConflicts: number;
  }>;
  cloudRecordCounts: string;
  note: string;
}

export interface HealthSnapshot {
  capturedAt: string;
  sqliteOk: boolean;
  cloudReachable: boolean;
  pendingOut: number;
  pendingIn: number;
  failed: number;
  conflicts: number;
}

export interface ReconcileResult {
  jobId: string;
  result: CompareResult;
}

const optional = <T,>(value: T | undefined): T | null => value ?? null;

export const syncApi = {
  overview: () => invoke<SyncOverview>("sync_overview"),
  health: () => invoke<SyncHealth>("sync_health"),
  activity: (direction?: string, limit = 100) =>
    invoke<ActivityRow[]>("sync_activity", { direction: optional(direction), limit }),
  pending: (limit = 100, offset = 0) =>
    invoke<{ rows: OutboxRow[]; total: number }>("sync_pending", { limit, offset }),
  stuck: () => invoke<OutboxRow[]>("sync_stuck"),
  failed: (limit = 100, offset = 0) =>
    invoke<{ rows: OutboxRow[]; total: number }>("sync_failed", { limit, offset }),
  event: (id: string) => invoke<EventDetail>("sync_event", { id }),
  conflicts: (status?: string, limit = 100) =>
    invoke<ConflictRow[]>("sync_conflicts", { status: optional(status), limit }),
  resolveConflict: (id: string, resolution: string, actor?: string) =>
    invoke<Record<string, unknown>>("sync_resolve_conflict", {
      id,
      resolution,
      actor: optional(actor),
    }),
  history: (direction?: string, limit = 100) =>
    invoke<BatchRow[]>("sync_history", { direction: optional(direction), limit }),
  compare: () => invoke<CompareResult>("sync_compare"),
  reconcile: () => invoke<ReconcileResult>("sync_reconcile"),
  reconcileJob: (id: string) => invoke<Record<string, unknown> | null>("sync_reconcile_job", { id }),
  run: () => invoke<Record<string, unknown>>("sync_run"),
  retry: (id: string) => invoke<number>("sync_retry", { id }),
  retryBatch: () => invoke<number>("sync_retry_batch"),
  pause: () => invoke<void>("sync_pause"),
  resume: () => invoke<void>("sync_resume"),
  reconnect: () =>
    invoke<{
      apiReachable: boolean;
      credentialsRefreshed: boolean;
      authenticated: boolean;
      checkedAt: string;
    }>("sync_reconnect"),
  healthCheck: () =>
    invoke<{ cloudReachable: boolean; history: HealthSnapshot[] }>("sync_health_check"),
  healthHistory: (limit = 100) => invoke<HealthSnapshot[]>("sync_health_history", { limit }),
  integrityCheck: () =>
    invoke<{ integrity: string; ok: boolean; backupPath: string | null }>("sync_integrity_check"),
  backup: () => invoke<string>("sync_backup"),
  settings: () => invoke<Record<string, unknown>>("sync_settings"),
  patchSettings: (patch: Record<string, unknown>) =>
    invoke<Record<string, unknown>>("sync_settings_patch", { patch }),
  devices: () =>
    invoke<
      Array<{
        id: string;
        name: string;
        role: string;
        branchId: string | null;
        status: string;
        registeredAt: string;
        lastHeartbeat: string | null;
        syncState: string | null;
      }>
    >("sync_devices"),
  registerDevice: (device: { id: string; name: string; role: string; branchId?: string }) =>
    invoke<void>("sync_register_device", {
      id: device.id,
      name: device.name,
      role: device.role,
      branchId: optional(device.branchId),
    }),
  audit: (limit = 100) =>
    invoke<Array<{ action: string; actor: string; target: string | null; detail: string | null; createdAt: string }>>(
      "sync_audit",
      { limit },
    ),
  exportDiagnostics: () => invoke<string>("sync_export_diagnostics"),
};
