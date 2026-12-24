/**
 * Cloud Sync Center (desktop only).
 *
 * Every number on this page comes from the Rust core through Tauri IPC: the
 * local SQLite database, the durable sync queues or a live network probe.
 * When monitoring data cannot be refreshed it is marked stale, never shown as
 * live health.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  Spinner,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@restaurant-pos/ui";
import {
  ArrowLeft,
  CheckCircle2,
  CloudCog,
  Database,
  Download,
  HardDriveDownload,
  Pause,
  Play,
  PlugZap,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import {
  syncApi,
  type ActivityRow,
  type BatchRow,
  type CompareResult,
  type ConflictRow,
  type EventDetail,
  type HealthSnapshot,
  type OutboxRow,
  type SyncHealth,
  type SyncOverview,
} from "../syncApi";
import { Link } from "../shims/navigation";

// ---------------------------------------------------------------- utilities

const REFRESH_MS = 5_000;
const STALE_MS = 20_000;

function formatTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function relative(iso: string | null | undefined, now: number): string {
  if (!iso) return "never";
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return iso;
  const seconds = Math.max(0, Math.round((now - time) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h ago`;
  return `${Math.round(seconds / 86400)}d ago`;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, index)).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function shortId(id: string | null | undefined): string {
  if (!id) return "—";
  return id.length > 14 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id;
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return JSON.stringify(error);
}

function useAsync<T>(loader: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const value = await loaderRef.current();
      setData(value);
      setError(null);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, loading, reload };
}

function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

function statusTone(status: string): "success" | "warning" | "danger" | "info" | "neutral" {
  switch (status) {
    case "synced":
    case "applied":
    case "success":
    case "completed":
      return "success";
    case "pending":
    case "retry":
    case "waiting_for_network":
    case "waiting_for_authentication":
      return "info";
    case "processing":
      return "warning";
    case "conflict":
    case "potentially_stuck":
      return "warning";
    case "failed":
    case "dead_letter":
      return "danger";
    default:
      return "neutral";
  }
}

function StatusBadge({ status }: { status: string }) {
  return (
    <Badge tone={statusTone(status)} variant="soft" size="sm">
      {status.replaceAll("_", " ")}
    </Badge>
  );
}

function Metric({
  label,
  value,
  hint,
  tone = "neutral",
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: "neutral" | "success" | "warning" | "danger" | "info";
}) {
  const color =
    tone === "danger"
      ? "text-danger"
      : tone === "warning"
        ? "text-warning"
        : tone === "success"
          ? "text-success"
          : tone === "info"
            ? "text-info"
            : "text-foreground";
  return (
    <div className="min-w-0 rounded-[var(--radius-md)] border border-line bg-card p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-1 truncate text-2xl font-semibold tabular-nums ${color}`}>{value}</p>
      {hint ? <p className="mt-1 truncate text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

function TableShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-[var(--radius-md)] border border-line">
      <table className="w-full min-w-[720px] border-collapse text-left text-sm">{children}</table>
    </div>
  );
}

function Th({
  children,
  className,
  title,
}: {
  children?: React.ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <th
      scope="col"
      title={title}
      className={`sticky top-0 z-10 border-b border-line bg-secondary px-3 py-2 text-xs font-semibold text-muted ${className ?? ""}`}
    >
      {children}
    </th>
  );
}

function Td({
  children,
  className,
  title,
}: {
  children?: React.ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <td title={title} className={`border-b border-line/60 px-3 py-2 align-top ${className ?? ""}`}>
      {children}
    </td>
  );
}

function SectionNote({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-muted">{children}</p>;
}

function Payload({ value }: { value: unknown }) {
  return (
    <pre className="max-h-64 overflow-auto rounded-[var(--radius-sm)] bg-secondary p-2 text-xs">
      {JSON.stringify(value ?? null, null, 2)}
    </pre>
  );
}

// ---------------------------------------------------------------- page shell

type TabId =
  | "overview"
  | "activity"
  | "pending"
  | "stuck"
  | "failed"
  | "compare"
  | "conflicts"
  | "history"
  | "diagnostics"
  | "settings";

interface Notice {
  tone: "success" | "warning" | "danger" | "info";
  text: string;
}

export function CloudSyncCenter() {
  const [tab, setTab] = useState<TabId>("overview");
  const [overview, setOverview] = useState<SyncOverview | null>(null);
  const [health, setHealth] = useState<SyncHealth | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const now = useNow();
  const refreshing = useRef(false);

  const refreshCore = useCallback(async () => {
    if (refreshing.current) return;
    refreshing.current = true;
    try {
      const [nextOverview, nextHealth] = await Promise.all([syncApi.overview(), syncApi.health()]);
      setOverview(nextOverview);
      setHealth(nextHealth);
      setOverviewError(null);
      setLastUpdated(Date.now());
    } catch (cause) {
      setOverviewError(errorText(cause));
    } finally {
      refreshing.current = false;
    }
  }, []);

  useEffect(() => {
    void refreshCore();
    const timer = window.setInterval(() => void refreshCore(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [refreshCore]);

  const stale = lastUpdated === null || now - lastUpdated > STALE_MS;
  const paused = overview?.settings.auto_sync === false;

  const runAction = useCallback(
    async (name: string, action: () => Promise<unknown>, success: string) => {
      setBusy(name);
      setNotice(null);
      try {
        await action();
        setNotice({ tone: "success", text: success });
        await refreshCore();
      } catch (cause) {
        setNotice({ tone: "danger", text: errorText(cause) });
      } finally {
        setBusy(null);
      }
    },
    [refreshCore],
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-line bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-3 px-4 py-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground"
          >
            <ArrowLeft size={16} aria-hidden /> Back
          </Link>
          <div className="mr-auto flex items-center gap-2">
            <CloudCog size={20} aria-hidden className="text-primary" />
            <div>
              <h1 className="text-base font-semibold leading-tight">Cloud Sync Center</h1>
              <p className="text-xs text-muted">
                {stale ? (
                  <span className="text-warning">
                    Stale · last updated {lastUpdated ? relative(new Date(lastUpdated).toISOString(), now) : "never"}
                  </span>
                ) : (
                  <>Live · updated {lastUpdated ? relative(new Date(lastUpdated).toISOString(), now) : "…"}</>
                )}
                {overviewError ? <span className="text-danger"> · {overviewError}</span> : null}
              </p>
            </div>
          </div>
          <Button
            size="sm"
            variant="primary"
            isPending={busy === "run"}
            onClick={() => void runAction("run", () => syncApi.run(), "Sync cycle completed")}
          >
            <RefreshCw size={14} aria-hidden /> Sync now
          </Button>
          <Button
            size="sm"
            variant="outline"
            isPending={busy === "reconnect"}
            onClick={() =>
              void runAction("reconnect", () => syncApi.reconnect(), "Cloud connection re-checked")
            }
          >
            <PlugZap size={14} aria-hidden /> Reconnect
          </Button>
          <Button
            size="sm"
            variant="outline"
            isPending={busy === "pause"}
            onClick={() =>
              void runAction(
                "pause",
                () => (paused ? syncApi.resume() : syncApi.pause()),
                paused ? "Background sync resumed" : "Background sync paused",
              )
            }
          >
            {paused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
            {paused ? "Resume" : "Pause"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            isPending={busy === "health"}
            onClick={() =>
              void runAction("health", () => syncApi.healthCheck(), "Health check recorded")
            }
          >
            <ShieldCheck size={14} aria-hidden /> Health check
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-[1500px] px-4 py-4">
        {notice ? (
          <Alert
            tone={notice.tone}
            title={notice.text}
            className="mb-4"
          />
        ) : null}

        <Tabs value={tab} onValueChange={(value) => setTab(value as TabId)}>
          <TabsList className="mb-4 flex-wrap">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="activity">Live activity</TabsTrigger>
            <TabsTrigger value="pending">Pending</TabsTrigger>
            <TabsTrigger value="stuck">Stuck</TabsTrigger>
            <TabsTrigger value="failed">Failed</TabsTrigger>
            <TabsTrigger value="compare">Comparison</TabsTrigger>
            <TabsTrigger value="conflicts">Conflicts</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
            <TabsTrigger value="diagnostics">Diagnostics</TabsTrigger>
            <TabsTrigger value="settings">Settings</TabsTrigger>
          </TabsList>

          <TabsContent value="overview">
            <OverviewSection overview={overview} health={health} now={now} />
          </TabsContent>
          <TabsContent value="activity">
            <ActivitySection />
          </TabsContent>
          <TabsContent value="pending">
            <OutboxSection mode="pending" />
          </TabsContent>
          <TabsContent value="stuck">
            <OutboxSection mode="stuck" />
          </TabsContent>
          <TabsContent value="failed">
            <OutboxSection mode="failed" />
          </TabsContent>
          <TabsContent value="compare">
            <CompareSection />
          </TabsContent>
          <TabsContent value="conflicts">
            <ConflictsSection />
          </TabsContent>
          <TabsContent value="history">
            <HistorySection />
          </TabsContent>
          <TabsContent value="diagnostics">
            <DiagnosticsSection health={health} />
          </TabsContent>
          <TabsContent value="settings">
            <SettingsSection />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}

// ---------------------------------------------------------------- overview

function OverviewSection({
  overview,
  health,
  now,
}: {
  overview: SyncOverview | null;
  health: SyncHealth | null;
  now: number;
}) {
  if (!overview) {
    return <EmptyState title="Loading local sync state…" compact />;
  }
  const outbox = overview.outbox;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Metric label="Pending upload" value={outbox.pending} tone={outbox.pending ? "info" : "success"} />
        <Metric label="Processing" value={outbox.processing} tone={outbox.processing ? "warning" : "neutral"} />
        <Metric label="Synced events" value={outbox.synced} tone="success" />
        <Metric label="Failed" value={outbox.failed} tone={outbox.failed ? "danger" : "neutral"} />
        <Metric label="Dead letter" value={outbox.dead_letter} tone={outbox.dead_letter ? "danger" : "neutral"} />
        <Metric label="Conflicts" value={overview.openConflicts} tone={overview.openConflicts ? "warning" : "neutral"} />
        <Metric label="Pending download" value={overview.inbox.pending} tone={overview.inbox.pending ? "info" : "neutral"} />
        <Metric label="Failed download" value={overview.inbox.failed} tone={overview.inbox.failed ? "danger" : "neutral"} />
        <Metric
          label="Last synced"
          value={<span className="text-base">{relative(overview.lastSyncedAt, now)}</span>}
          hint={formatTime(overview.lastSyncedAt)}
        />
        <Metric
          label="Last activity"
          value={<span className="text-base">{relative(overview.lastActivityAt, now)}</span>}
          hint={formatTime(overview.lastActivityAt)}
        />
        <Metric label="Schema version" value={`v${overview.schemaVersion}`} hint={shortId(overview.databasePath)} />
        <Metric
          label="Cloud auth"
          value={overview.hasAccessToken ? "Token present" : "Signed out"}
          tone={overview.hasAccessToken ? "success" : "warning"}
          hint={overview.apiBaseUrl}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-[var(--radius-md)] border border-line bg-card p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <Database size={16} aria-hidden /> SQLite health
          </h2>
          {health ? (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted">Integrity</dt>
              <dd>
                <Badge tone={health.sqlite.ok ? "success" : "danger"} size="sm">
                  {health.sqlite.integrity}
                </Badge>
              </dd>
              <dt className="text-muted">File size</dt>
              <dd className="tabular-nums">{formatBytes(health.sqlite.sizeBytes)}</dd>
              <dt className="text-muted">Database</dt>
              <dd className="truncate" title={health.sqlite.path}>{health.sqlite.path}</dd>
              <dt className="text-muted">Pending outbox</dt>
              <dd className="tabular-nums">{health.sqlite.pendingOutbox}</dd>
              <dt className="text-muted">Pending inbox</dt>
              <dd className="tabular-nums">{health.sqlite.pendingInbox}</dd>
              <dt className="text-muted">Open conflicts</dt>
              <dd className="tabular-nums">{health.sqlite.openConflicts}</dd>
            </dl>
          ) : (
            <Spinner label="Checking SQLite" />
          )}
        </section>

        <section className="rounded-[var(--radius-md)] border border-line bg-card p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <PlugZap size={16} aria-hidden /> Cloud connections
          </h2>
          {health ? (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted">Embedded health</dt>
              <dd>
                <Badge tone={health.embeddedBackend.reachable ? "success" : "danger"} size="sm">
                  {health.embeddedBackend.reachable ? "ready" : "unreachable"}
                </Badge>
              </dd>
              <dt className="text-muted">Embedded listener</dt>
              <dd className="truncate" title={health.embeddedBackend.baseUrl}>{health.embeddedBackend.baseUrl}</dd>
              <dt className="text-muted">Local health latency</dt>
              <dd className="tabular-nums">{health.embeddedBackend.latencyMs} ms</dd>
              <dt className="text-muted">Bundled microservices</dt>
              <dd>
                <Badge
                  tone={health.managedBackend.mode === "running" || health.managedBackend.mode === "existing_local_backend" ? "success" : health.managedBackend.mode === "starting" ? "warning" : "danger"}
                  size="sm"
                >
                  {health.managedBackend.mode.replaceAll("_", " ")}
                </Badge>
              </dd>
              <dt className="text-muted">Backend setup</dt>
              <dd className="truncate" title={health.managedBackend.message}>{health.managedBackend.message}</dd>
              {health.managedBackend.mode === "running" && (
                <>
                  <dt className="text-muted">Running services</dt>
                  <dd className="tabular-nums">{health.managedBackend.services.filter((service) => service.running).length} / 13</dd>
                </>
              )}
              <dt className="text-muted">Internet</dt>
              <dd>
                <Badge tone={health.cloud.internetAvailable ? "success" : "danger"} size="sm">
                  {health.cloud.internetAvailable ? "available" : "unavailable"}
                </Badge>
              </dd>
              <dt className="text-muted">Configured API</dt>
              <dd>
                <Badge tone={health.cloud.apiReachable ? "success" : "warning"} size="sm">
                  {health.cloud.apiReachable ? "reachable" : "unreachable"}
                </Badge>
              </dd>
              <dt className="text-muted">Latency</dt>
              <dd className="tabular-nums">{health.cloud.latencyMs} ms</dd>
              <dt className="text-muted">Authentication</dt>
              <dd>
                <Badge tone={health.cloud.authenticated ? "success" : "warning"} size="sm">
                  {health.cloud.authenticated ? "token present" : "signed out"}
                </Badge>
              </dd>
              <dt className="text-muted">Endpoint</dt>
              <dd className="truncate" title={health.cloud.apiBaseUrl}>{health.cloud.apiBaseUrl}</dd>
              <dt className="text-muted">Checked</dt>
              <dd>{formatTime(health.checkedAt)}</dd>
            </dl>
          ) : (
            <Spinner label="Probing cloud" />
          )}
          <p className="mt-3 text-xs text-muted">
            Embedded backend health is probed separately. Cloud status checks the configured API endpoint;
            it does not confirm a direct Supabase connection.
          </p>
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-[var(--radius-md)] border border-line bg-card p-4">
          <h2 className="mb-3 text-sm font-semibold">Workers</h2>
          {overview.workers.length === 0 ? (
            <SectionNote>No worker heartbeat recorded yet.</SectionNote>
          ) : (
            <TableShell>
              <thead>
                <tr>
                  <Th>Worker</Th>
                  <Th>Status</Th>
                  <Th>Heartbeat</Th>
                  <Th>Processed</Th>
                  <Th>Failed</Th>
                  <Th>Last error</Th>
                </tr>
              </thead>
              <tbody>
                {overview.workers.map((worker) => (
                  <tr key={worker.worker}>
                    <Td>{worker.worker}</Td>
                    <Td><StatusBadge status={worker.status} /></Td>
                    <Td>{formatTime(worker.lastHeartbeat)}</Td>
                    <Td className="tabular-nums">{worker.processed}</Td>
                    <Td className="tabular-nums">{worker.failed}</Td>
                    <Td className="max-w-[240px] truncate" title={worker.lastError ?? ""}>{worker.lastError ?? "—"}</Td>
                  </tr>
                ))}
              </tbody>
            </TableShell>
          )}
        </section>

        <section className="rounded-[var(--radius-md)] border border-line bg-card p-4">
          <h2 className="mb-3 text-sm font-semibold">Checkpoints</h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted">Inbound sequence</dt>
            <dd className="tabular-nums">{overview.checkpoints.inboundSequence ?? "none"}</dd>
            <dt className="text-muted">Inbound feed cursor</dt>
            <dd className="tabular-nums">{overview.checkpoints.inboundFeed ?? "none"}</dd>
            <dt className="text-muted">Settings</dt>
            <dd className="truncate">{JSON.stringify(overview.settings)}</dd>
          </dl>
        </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- activity

function ActivitySection() {
  const [rows, setRows] = useState<ActivityRow[]>([]);
  const [direction, setDirection] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await syncApi.activity(direction || undefined, 200));
      setError(null);
    } catch (cause) {
      setError(errorText(cause));
    }
  }, [direction]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm text-muted" htmlFor="activity-direction">Direction</label>
        <select
          id="activity-direction"
          className="h-9 rounded-[var(--radius-sm)] border border-line bg-card px-2 text-sm"
          value={direction}
          onChange={(event) => setDirection(event.target.value)}
        >
          <option value="">All</option>
          <option value="outbound">SQLite → Supabase</option>
          <option value="inbound">Supabase → SQLite</option>
        </select>
        <Button size="sm" variant="outline" onClick={() => void load()}>
          <RefreshCw size={14} aria-hidden /> Refresh
        </Button>
        <SectionNote>Durable attempt log · newest first · auto-refresh {REFRESH_MS / 1000}s</SectionNote>
      </div>
      {error ? <Alert tone="danger" title="Could not read activity" description={error} /> : null}
      {rows.length === 0 ? (
        <EmptyState title="No sync activity yet" description="Attempts appear here after the first synchronization cycle." compact />
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>Time</Th>
              <Th>Direction</Th>
              <Th>Entity</Th>
              <Th>Event</Th>
              <Th>Attempt</Th>
              <Th>Status</Th>
              <Th>Category</Th>
              <Th>Duration</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <Td className="whitespace-nowrap">{formatTime(row.at)}</Td>
                <Td>{row.direction === "inbound" ? "Supabase → SQLite" : "SQLite → Supabase"}</Td>
                <Td>
                  {row.entityType ?? "—"}
                  <span className="block text-xs text-muted">{shortId(row.entityId)}</span>
                </Td>
                <Td className="font-mono text-xs">{shortId(row.eventId)}</Td>
                <Td className="tabular-nums">{row.attempt}</Td>
                <Td><StatusBadge status={row.status} /></Td>
                <Td>{row.errorCategory ?? "—"}</Td>
                <Td className="tabular-nums">{row.durationMs != null ? `${row.durationMs} ms` : "—"}</Td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- outbox queues

function OutboxSection({ mode }: { mode: "pending" | "stuck" | "failed" }) {
  const [rows, setRows] = useState<OutboxRow[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const limit = 50;

  const load = useCallback(async () => {
    try {
      if (mode === "stuck") {
        const stuck = await syncApi.stuck();
        setRows(stuck);
        setTotal(stuck.length);
      } else {
        const page =
          mode === "pending" ? await syncApi.pending(limit, offset) : await syncApi.failed(limit, offset);
        setRows(page.rows);
        setTotal(page.total);
      }
      setError(null);
    } catch (cause) {
      setError(errorText(cause));
    }
  }, [mode, offset]);

  useEffect(() => {
    void load();
  }, [load]);

  const retry = useCallback(
    async (id: string) => {
      setBusy(id);
      try {
        await syncApi.retry(id);
        await load();
      } catch (cause) {
        setError(errorText(cause));
      } finally {
        setBusy(null);
      }
    },
    [load],
  );

  const retryAll = useCallback(async () => {
    setBusy("all");
    try {
      await syncApi.retryBatch();
      await load();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(null);
    }
  }, [load]);

  const title =
    mode === "pending" ? "Pending records" : mode === "stuck" ? "Stuck records" : "Failed sync events";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-sm font-semibold">
          {title} <span className="text-muted">({total})</span>
        </h2>
        <Button size="sm" variant="outline" onClick={() => void load()}>
          <RefreshCw size={14} aria-hidden /> Refresh
        </Button>
        {mode !== "pending" ? (
          <Button size="sm" variant="outline" isPending={busy === "all"} onClick={() => void retryAll()}>
            <RotateCcw size={14} aria-hidden /> Retry all eligible
          </Button>
        ) : null}
        {mode !== "stuck" ? (
          <>
            <Button size="sm" variant="ghost" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - limit))}>
              Previous
            </Button>
            <Button size="sm" variant="ghost" disabled={offset + limit >= total} onClick={() => setOffset(offset + limit)}>
              Next
            </Button>
          </>
        ) : null}
      </div>

      {mode === "stuck" ? (
        <SectionNote>
          A row is stuck only when its processing lease expired without a result. Old queued work is
          not treated as failed.
        </SectionNote>
      ) : null}
      {error ? <Alert tone="danger" title="Queue read failed" description={error} /> : null}

      {rows.length === 0 ? (
        <EmptyState
          title={mode === "pending" ? "Nothing waiting" : mode === "stuck" ? "No stuck records" : "No failed events"}
          description="The queue is empty right now."
          compact
        />
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>Entity</Th>
              <Th>Status</Th>
              <Th>Attempts</Th>
              <Th>Created</Th>
              <Th>Last attempt</Th>
              <Th>Next retry</Th>
              <Th>Error</Th>
              <Th>Actions</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <Td>
                  <span className="font-medium">{row.entity_type ?? row.kind}</span>
                  <span className="block text-xs text-muted">{shortId(row.entity_id ?? row.id)}</span>
                </Td>
                <Td><StatusBadge status={row.status} /></Td>
                <Td className="tabular-nums">{row.attempts}</Td>
                <Td className="whitespace-nowrap">{formatTime(row.created_at)}</Td>
                <Td className="whitespace-nowrap">{formatTime(row.last_attempt_at)}</Td>
                <Td className="whitespace-nowrap">{formatTime(row.next_attempt_at)}</Td>
                <Td className="max-w-[220px]">
                  <span className="block truncate" title={row.last_error ?? ""}>{row.last_error ?? "—"}</span>
                  {row.error_category ? <span className="text-xs text-muted">{row.error_category}</span> : null}
                </Td>
                <Td>
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setSelected(row.id)}>
                      Inspect
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      isPending={busy === row.id}
                      onClick={() => void retry(row.id)}
                    >
                      Retry
                    </Button>
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}

      <EventInspector id={selected} onClose={() => setSelected(null)} onRetried={() => void load()} />
    </div>
  );
}

// ---------------------------------------------------------------- event inspector

function EventInspector({
  id,
  onClose,
  onRetried,
}: {
  id: string | null;
  onClose: () => void;
  onRetried: () => void;
}) {
  const [detail, setDetail] = useState<EventDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDetail(null);
    setError(null);
    if (!id) return;
    let active = true;
    syncApi
      .event(id)
      .then((value) => active && setDetail(value))
      .catch((cause) => active && setError(errorText(cause)));
    return () => {
      active = false;
    };
  }, [id]);

  const event = detail?.event ?? {};
  const status = String(event.status ?? "");
  const retryable = ["retry", "failed", "dead_letter", "conflict"].includes(status);

  const retry = async () => {
    if (!id) return;
    setBusy(true);
    try {
      await syncApi.retry(id);
      onRetried();
      onClose();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={Boolean(id)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl" closeLabel="Close">
        <DialogHeader>
          <DialogTitle>Event inspector</DialogTitle>
          <DialogDescription className="font-mono text-xs">{id}</DialogDescription>
        </DialogHeader>
        {error ? <Alert tone="danger" title="Could not load event" description={error} /> : null}
        {!detail && !error ? <Spinner label="Loading event" /> : null}
        {detail ? (
          <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
              {Object.entries(event)
                .filter(([key]) => !["payload", "serverResponse"].includes(key))
                .map(([key, value]) => (
                  <React.Fragment key={key}>
                    <dt className="text-muted">{key}</dt>
                    <dd className="truncate" title={String(value ?? "")}>{String(value ?? "—")}</dd>
                  </React.Fragment>
                ))}
            </dl>
            {detail.guidance ? <Alert tone="info" title="What to do" description={detail.guidance} /> : null}
            {event.payload ? (
              <div>
                <h3 className="mb-1 text-sm font-semibold">Payload</h3>
                <Payload value={event.payload} />
              </div>
            ) : null}
            {event.serverResponse ? (
              <div>
                <h3 className="mb-1 text-sm font-semibold">Server response</h3>
                <Payload value={event.serverResponse} />
              </div>
            ) : null}
            <div>
              <h3 className="mb-1 text-sm font-semibold">Attempt history</h3>
              {detail.attempts.length === 0 ? (
                <SectionNote>No attempts recorded.</SectionNote>
              ) : (
                <TableShell>
                  <thead>
                    <tr>
                      <Th>#</Th>
                      <Th>Status</Th>
                      <Th>Category</Th>
                      <Th>Detail</Th>
                      <Th>Duration</Th>
                      <Th>At</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.attempts.map((attempt, index) => (
                      <tr key={`${attempt.attempt}-${index}`}>
                        <Td className="tabular-nums">{attempt.attempt}</Td>
                        <Td><StatusBadge status={attempt.status} /></Td>
                        <Td>{attempt.errorCategory ?? "—"}</Td>
                        <Td className="max-w-[260px] truncate" title={attempt.errorDetail ?? ""}>{attempt.errorDetail ?? "—"}</Td>
                        <Td className="tabular-nums">{attempt.durationMs != null ? `${attempt.durationMs} ms` : "—"}</Td>
                        <Td className="whitespace-nowrap">{formatTime(attempt.at)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </TableShell>
              )}
            </div>
            <SectionNote>{detail.secretRedaction}</SectionNote>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={onClose}>Close</Button>
              <Button variant="primary" disabled={!retryable} isPending={busy} onClick={() => void retry()}>
                <RotateCcw size={14} aria-hidden /> Retry event
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- comparison

function CompareSection() {
  const { data, error, loading, reload } = useAsync<CompareResult>(() => syncApi.compare());
  const [reconcile, setReconcile] = useState<CompareResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const runReconcile = async () => {
    setBusy(true);
    setActionError(null);
    try {
      const result = await syncApi.reconcile();
      setReconcile(result.result);
    } catch (cause) {
      setActionError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  const shown = reconcile ?? data;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-sm font-semibold">Database comparison</h2>
        <Button size="sm" variant="outline" isPending={loading} onClick={() => void reload()}>
          <RefreshCw size={14} aria-hidden /> Refresh
        </Button>
        <Button size="sm" variant="primary" isPending={busy} onClick={() => void runReconcile()}>
          Run reconciliation
        </Button>
      </div>
      {error ? <Alert tone="danger" title="Comparison failed" description={error} /> : null}
      {actionError ? <Alert tone="danger" title="Reconciliation failed" description={actionError} /> : null}
      {shown ? (
        <>
          <Alert
            tone="warning"
            title="Cloud record counts are not available"
            description={shown.cloudRecordCounts}
          />
          {shown.entities.length === 0 ? (
            <EmptyState title="No tracked entities" description="Nothing has been synchronized or queued yet." compact />
          ) : (
            <TableShell>
              <thead>
                <tr>
                  <Th>Entity type</Th>
                  <Th>Local mirror</Th>
                  <Th>Pending outbound</Th>
                  <Th>Failed outbound</Th>
                  <Th>Open conflicts</Th>
                </tr>
              </thead>
              <tbody>
                {shown.entities.map((entity) => (
                  <tr key={entity.entityType}>
                    <Td>{entity.entityType}</Td>
                    <Td className="tabular-nums">{entity.localMirror}</Td>
                    <Td className="tabular-nums">{entity.pendingOutbound}</Td>
                    <Td className="tabular-nums">{entity.failedOutbound}</Td>
                    <Td className="tabular-nums">{entity.openConflicts}</Td>
                  </tr>
                ))}
              </tbody>
            </TableShell>
          )}
          <SectionNote>{shown.note} Generated {formatTime(shown.generatedAt)}.</SectionNote>
        </>
      ) : (
        <Spinner label="Comparing" />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- conflicts

function ConflictsSection() {
  const [rows, setRows] = useState<ConflictRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ConflictRow | null>(null);
  const [resolution, setResolution] = useState<"LOCAL_WINS" | "SERVER_WINS">("SERVER_WINS");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setRows(await syncApi.conflicts("open", 200));
      setError(null);
    } catch (cause) {
      setError(errorText(cause));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const resolve = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await syncApi.resolveConflict(selected.id, resolution);
      setSelected(null);
      await load();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-sm font-semibold">Conflict resolution ({rows.length})</h2>
        <Button size="sm" variant="outline" onClick={() => void load()}>
          <RefreshCw size={14} aria-hidden /> Refresh
        </Button>
      </div>
      <SectionNote>
        Financial records are never overwritten silently. Resolving a conflict is audited with the
        chosen side.
      </SectionNote>
      {error ? <Alert tone="danger" title="Conflict read failed" description={error} /> : null}
      {rows.length === 0 ? (
        <EmptyState title="No open conflicts" description="Both databases agree on every tracked record." compact />
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>Entity</Th>
              <Th>Source</Th>
              <Th>Local v.</Th>
              <Th>Cloud v.</Th>
              <Th>Reason</Th>
              <Th>Created</Th>
              <Th>Actions</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <Td>
                  {row.entityType}
                  <span className="block text-xs text-muted">{shortId(row.entityId)}</span>
                </Td>
                <Td><Badge tone={row.source === "inbound" ? "info" : "warning"} size="sm">{row.source}</Badge></Td>
                <Td className="tabular-nums">{row.localVersion ?? "—"}</Td>
                <Td className="tabular-nums">{row.cloudVersion ?? "—"}</Td>
                <Td className="max-w-[280px] truncate" title={row.reason}>{row.reason}</Td>
                <Td className="whitespace-nowrap">{formatTime(row.createdAt)}</Td>
                <Td>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setSelected(row);
                      setResolution("SERVER_WINS");
                    }}
                  >
                    Resolve
                  </Button>
                </Td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}

      <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-w-3xl" closeLabel="Close">
          <DialogHeader>
            <DialogTitle>Resolve conflict</DialogTitle>
            <DialogDescription>
              {selected?.entityType} · {selected?.entityId}
            </DialogDescription>
          </DialogHeader>
          {selected ? (
            <div className="max-h-[65vh] space-y-3 overflow-y-auto pr-1">
              <p className="text-sm">{selected.reason}</p>
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <h3 className="mb-1 text-sm font-semibold">SQLite (local)</h3>
                  <Payload value={selected.localPayload} />
                </div>
                <div>
                  <h3 className="mb-1 text-sm font-semibold">Supabase (cloud)</h3>
                  <Payload value={selected.cloudPayload} />
                </div>
              </div>
              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold">Resolution</legend>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="resolution"
                    checked={resolution === "SERVER_WINS"}
                    onChange={() => setResolution("SERVER_WINS")}
                  />
                  Keep the cloud copy
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="resolution"
                    checked={resolution === "LOCAL_WINS"}
                    onChange={() => setResolution("LOCAL_WINS")}
                  />
                  Keep the local copy and resend it
                </label>
              </fieldset>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setSelected(null)}>Cancel</Button>
                <Button variant="primary" isPending={busy} onClick={() => void resolve()}>
                  Apply resolution
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------------------------------------------------------- history

function HistorySection() {
  const [direction, setDirection] = useState("");
  const [rows, setRows] = useState<BatchRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await syncApi.history(direction || undefined, 200));
      setError(null);
    } catch (cause) {
      setError(errorText(cause));
    }
  }, [direction]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm text-muted" htmlFor="history-direction">Direction</label>
        <select
          id="history-direction"
          className="h-9 rounded-[var(--radius-sm)] border border-line bg-card px-2 text-sm"
          value={direction}
          onChange={(event) => setDirection(event.target.value)}
        >
          <option value="">All</option>
          <option value="outbound">SQLite → Supabase</option>
          <option value="inbound">Supabase → SQLite</option>
        </select>
        <Button size="sm" variant="outline" onClick={() => void load()}>
          <RefreshCw size={14} aria-hidden /> Refresh
        </Button>
      </div>
      {error ? <Alert tone="danger" title="History read failed" description={error} /> : null}
      {rows.length === 0 ? (
        <EmptyState title="No synchronization batches yet" compact />
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>Started</Th>
              <Th>Completed</Th>
              <Th>Direction</Th>
              <Th>Attempted</Th>
              <Th>Succeeded</Th>
              <Th>Failed</Th>
              <Th>Result</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <Td className="whitespace-nowrap">{formatTime(row.startedAt)}</Td>
                <Td className="whitespace-nowrap">{formatTime(row.completedAt)}</Td>
                <Td>{row.direction}</Td>
                <Td className="tabular-nums">{row.attempted}</Td>
                <Td className="tabular-nums">{row.succeeded}</Td>
                <Td className="tabular-nums">{row.failed}</Td>
                <Td><StatusBadge status={row.result ?? "running"} /></Td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- diagnostics

function DiagnosticsSection({ health }: { health: SyncHealth | null }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const history = useAsync<HealthSnapshot[]>(() => syncApi.healthHistory(100));
  const audit = useAsync(() => syncApi.audit(100));
  const devices = useAsync(() => syncApi.devices());

  const act = async (name: string, action: () => Promise<string>, success: (value: string) => string) => {
    setBusy(name);
    setNotice(null);
    try {
      const value = await action();
      setNotice({ tone: "success", text: success(value) });
      await audit.reload();
    } catch (cause) {
      setNotice({ tone: "danger", text: errorText(cause) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          isPending={busy === "integrity"}
          onClick={() =>
            void act(
              "integrity",
              async () => {
                const result = await syncApi.integrityCheck();
                return `${result.integrity}${result.backupPath ? ` · backup ${result.backupPath}` : ""}`;
              },
              (value) => `Integrity: ${value}`,
            )
          }
        >
          <ShieldCheck size={14} aria-hidden /> Integrity check
        </Button>
        <Button
          size="sm"
          variant="outline"
          isPending={busy === "backup"}
          onClick={() => void act("backup", () => syncApi.backup(), (path) => `Backup written to ${path}`)}
        >
          <HardDriveDownload size={14} aria-hidden /> Backup database
        </Button>
        <Button
          size="sm"
          variant="primary"
          isPending={busy === "export"}
          onClick={() =>
            void act(
              "export",
              () => syncApi.exportDiagnostics(),
              (path) => `Diagnostics exported to ${path}`,
            )
          }
        >
          <Download size={14} aria-hidden /> Export diagnostics
        </Button>
      </div>

      {notice ? <Alert tone={notice.tone} title={notice.text} /> : null}

      {health ? (
        <section className="rounded-[var(--radius-md)] border border-line bg-card p-4">
          <h2 className="mb-2 text-sm font-semibold">Current health</h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm md:grid-cols-3">
            <dt className="text-muted">SQLite</dt>
            <dd>
              <Badge tone={health.sqlite.ok ? "success" : "danger"} size="sm">{health.sqlite.integrity}</Badge>
            </dd>
            <dt className="text-muted">Cloud API</dt>
            <dd>
              <Badge tone={health.cloud.apiReachable ? "success" : "warning"} size="sm">
                {health.cloud.apiReachable ? "reachable" : "unreachable"}
              </Badge>
            </dd>
            <dt className="text-muted">Embedded health</dt>
            <dd>
              <Badge tone={health.embeddedBackend.reachable ? "success" : "danger"} size="sm">
                {health.embeddedBackend.reachable ? "ready" : "unreachable"}
              </Badge>
            </dd>
            <dt className="text-muted">Checked</dt>
            <dd>{formatTime(health.checkedAt)}</dd>
          </dl>
        </section>
      ) : null}

      <section>
        <h2 className="mb-2 text-sm font-semibold">Health history</h2>
        {history.error ? <Alert tone="danger" title="Health history failed" description={history.error} /> : null}
        {history.data && history.data.length > 0 ? (
          <TableShell>
            <thead>
              <tr>
                <Th>Captured</Th>
                <Th>SQLite</Th>
                <Th>Cloud</Th>
                <Th>Pending out</Th>
                <Th>Pending in</Th>
                <Th>Failed</Th>
                <Th>Conflicts</Th>
              </tr>
            </thead>
            <tbody>
              {history.data.map((snapshot) => (
                <tr key={snapshot.capturedAt}>
                  <Td className="whitespace-nowrap">{formatTime(snapshot.capturedAt)}</Td>
                  <Td><Badge tone={snapshot.sqliteOk ? "success" : "danger"} size="sm">{snapshot.sqliteOk ? "ok" : "fail"}</Badge></Td>
                  <Td><Badge tone={snapshot.cloudReachable ? "success" : "warning"} size="sm">{snapshot.cloudReachable ? "up" : "down"}</Badge></Td>
                  <Td className="tabular-nums">{snapshot.pendingOut}</Td>
                  <Td className="tabular-nums">{snapshot.pendingIn}</Td>
                  <Td className="tabular-nums">{snapshot.failed}</Td>
                  <Td className="tabular-nums">{snapshot.conflicts}</Td>
                </tr>
              ))}
            </tbody>
          </TableShell>
        ) : (
          <SectionNote>No captured snapshots yet.</SectionNote>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold">Registered devices</h2>
        {devices.data && devices.data.length > 0 ? (
          <TableShell>
            <thead>
              <tr>
                <Th>Device</Th>
                <Th>Role</Th>
                <Th>Branch</Th>
                <Th>Status</Th>
                <Th>Registered</Th>
                <Th>Heartbeat</Th>
              </tr>
            </thead>
            <tbody>
              {devices.data.map((device) => (
                <tr key={device.id}>
                  <Td>
                    {device.name}
                    <span className="block text-xs text-muted">{shortId(device.id)}</span>
                  </Td>
                  <Td>{device.role}</Td>
                  <Td>{device.branchId ?? "—"}</Td>
                  <Td><StatusBadge status={device.status} /></Td>
                  <Td className="whitespace-nowrap">{formatTime(device.registeredAt)}</Td>
                  <Td className="whitespace-nowrap">{formatTime(device.lastHeartbeat)}</Td>
                </tr>
              ))}
            </tbody>
          </TableShell>
        ) : (
          <SectionNote>No device has been registered on this terminal.</SectionNote>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold">Audit trail</h2>
        {audit.data && audit.data.length > 0 ? (
          <TableShell>
            <thead>
              <tr>
                <Th>At</Th>
                <Th>Action</Th>
                <Th>Actor</Th>
                <Th>Target</Th>
                <Th>Detail</Th>
              </tr>
            </thead>
            <tbody>
              {audit.data.map((entry, index) => (
                <tr key={`${entry.createdAt}-${index}`}>
                  <Td className="whitespace-nowrap">{formatTime(entry.createdAt)}</Td>
                  <Td>{entry.action}</Td>
                  <Td>{entry.actor}</Td>
                  <Td className="max-w-[180px] truncate" title={entry.target ?? ""}>{entry.target ?? "—"}</Td>
                  <Td className="max-w-[280px] truncate" title={entry.detail ?? ""}>{entry.detail ?? "—"}</Td>
                </tr>
              ))}
            </tbody>
          </TableShell>
        ) : (
          <SectionNote>No administrative actions recorded.</SectionNote>
        )}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- settings

const NUMERIC_SETTINGS = [
  { key: "batch_size", label: "Batch size", min: 1, max: 500, hint: "Outbox events per cycle" },
  { key: "max_attempts", label: "Max attempts", min: 1, max: 50, hint: "Before dead-letter" },
  { key: "lease_seconds", label: "Lease seconds", min: 30, max: 3600, hint: "Processing lease" },
  { key: "inbound_limit", label: "Inbound page size", min: 1, max: 1000, hint: "Cloud events per pull" },
] as const;

function SettingsSection() {
  const { data, error, reload } = useAsync<Record<string, unknown>>(() => syncApi.settings());
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [autoSync, setAutoSync] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    if (!data) return;
    setAutoSync(data.auto_sync !== false);
    setDraft(
      Object.fromEntries(
        NUMERIC_SETTINGS.map((setting) => [setting.key, String(data[setting.key] ?? "")]),
      ),
    );
  }, [data]);

  const save = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const patch: Record<string, unknown> = { auto_sync: autoSync };
      for (const setting of NUMERIC_SETTINGS) {
        const raw = draft[setting.key]?.trim();
        if (!raw) continue;
        const value = Number(raw);
        if (!Number.isInteger(value) || value < setting.min || value > setting.max) {
          throw new Error(`${setting.label} must be an integer between ${setting.min} and ${setting.max}`);
        }
        patch[setting.key] = value;
      }
      await syncApi.patchSettings(patch);
      await reload();
      setNotice({ tone: "success", text: "Sync settings saved" });
    } catch (cause) {
      setNotice({ tone: "danger", text: errorText(cause) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-4">
      <h2 className="text-sm font-semibold">Sync settings</h2>
      {error ? <Alert tone="danger" title="Settings read failed" description={error} /> : null}
      {notice ? <Alert tone={notice.tone} title={notice.text} /> : null}
      <div className="space-y-4 rounded-[var(--radius-md)] border border-line bg-card p-4">
        <label className="flex items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={autoSync}
            onChange={(event) => setAutoSync(event.target.checked)}
          />
          <span>
            Continuous background sync
            <span className="block text-xs text-muted">When off, queued work is kept but not sent until resumed.</span>
          </span>
        </label>
        <div className="grid gap-3 md:grid-cols-2">
          {NUMERIC_SETTINGS.map((setting) => (
            <label key={setting.key} className="text-sm">
              <span className="mb-1 block font-medium">{setting.label}</span>
              <Input
                type="number"
                min={setting.min}
                max={setting.max}
                value={draft[setting.key] ?? ""}
                onChange={(event) => setDraft({ ...draft, [setting.key]: event.target.value })}
              />
              <span className="mt-1 block text-xs text-muted">{setting.hint}</span>
            </label>
          ))}
        </div>
        <div className="flex justify-end">
          <Button variant="primary" isPending={busy} onClick={() => void save()}>
            <CheckCircle2 size={14} aria-hidden /> Save settings
          </Button>
        </div>
      </div>
      <Alert
        tone="info"
        title="Settings are stored locally"
        description="Only allow-listed synchronization settings can be edited from the desktop. Business configuration stays in Supabase under the existing authorization rules."
      />
      {busy ? <Spinner label="Saving" /> : null}
      {!data && !error ? <Spinner label="Loading settings" /> : null}
    </div>
  );
}
