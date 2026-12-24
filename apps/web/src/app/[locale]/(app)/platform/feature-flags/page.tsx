"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Flag, Plus, Power, Save } from "lucide-react";
import { Button, Field, Input } from "@restaurant-pos/ui";
import { Link } from "@/i18n/navigation";
import { StatusBadge } from "@/components/business/StatusBadge";
import { ErrorState, LoadingState } from "@/components/common/PageStates";
import { useApiErrorMessage } from "@/hooks/useApiErrorMessage";
import { usePermissions } from "@/hooks/usePermissions";
import api from "@/lib/api";

interface FeatureFlag {
  id: string;
  key: string;
  description?: string | null;
  enabled: boolean;
  killSwitch: boolean;
  rolloutPercentage: number;
  scheduledAt?: string | null;
}

export default function PlatformFeatureFlagsPage() {
  const { canAccessPlatform, isPlatformAdmin } = usePermissions();
  const apiError = useApiErrorMessage();
  const queryClient = useQueryClient();
  const [key, setKey] = useState("");
  const [description, setDescription] = useState("");
  const [rollout, setRollout] = useState("100");
  const [enabled, setEnabled] = useState(false);
  const [killSwitch, setKillSwitch] = useState(false);
  const [schedule, setSchedule] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const flagsQuery = useQuery({
    queryKey: ["platform", "feature-flags"],
    queryFn: async () => (await api.get<FeatureFlag[]>("/platform/feature-flags")).data,
    enabled: canAccessPlatform,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["platform", "feature-flags"] });
  const create = useMutation({
    mutationFn: async () => (await api.post("/platform/feature-flags", {
      key: key.trim(),
      description: description.trim() || undefined,
      enabled,
      killSwitch,
      rolloutPercentage: Number(rollout),
      ...(schedule ? { scheduledAt: new Date(schedule).toISOString() } : {}),
    })).data,
    onSuccess: async () => {
      setKey(""); setDescription(""); setRollout("100"); setEnabled(false); setKillSwitch(false); setSchedule("");
      setMessage("Global feature flag created."); setError(""); await refresh();
    },
    onError: (mutationError) => { setMessage(""); setError(apiError(mutationError)); },
  });
  const patchFlag = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<Pick<FeatureFlag, "enabled" | "killSwitch" | "rolloutPercentage">> }) =>
      (await api.patch("/platform/feature-flags/" + id, patch)).data,
    onSuccess: async () => { setMessage("Feature flag updated."); setError(""); await refresh(); },
    onError: (mutationError) => setError(apiError(mutationError)),
  });

  if (!canAccessPlatform) return <div className="rounded-lg border border-line bg-card p-5 text-sm text-muted">Platform access is restricted.</div>;
  if (flagsQuery.isPending) return <LoadingState label="Loading global feature flags…" />;
  if (flagsQuery.isError) return <ErrorState label={apiError(flagsQuery.error)} />;

  return (
    <div className="mx-auto w-full max-w-[var(--layout-content-max-width)] space-y-6">
      <header className="border-b border-line pb-5">
        <Link href="/platform" className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-primary"><ArrowLeft size={14} aria-hidden /> Platform control center</Link>
        <p className="flex items-center gap-2 text-xs font-semibold text-primary"><Flag size={14} aria-hidden /> RELEASE GOVERNANCE</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">Global feature flags</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">Control global availability, percentage rollout, scheduled release and emergency kill switches. Effective tenant features still require plan entitlement or an explicit tenant override.</p>
      </header>

      {message ? <p role="status" className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-foreground">{message}</p> : null}
      {error ? <p role="alert" className="rounded-md border border-danger/30 bg-danger-bg px-3 py-2 text-sm text-danger">{error}</p> : null}

      {isPlatformAdmin ? (
        <section className="rounded-lg border border-line bg-card p-4 sm:p-5">
          <div className="mb-4 flex items-center gap-2"><Plus size={16} className="text-primary" aria-hidden /><h2 className="text-sm font-semibold text-foreground">Create a global feature flag</h2></div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Field label="Feature key"><Input value={key} onChange={(event) => setKey(event.target.value)} placeholder="orders.advanced-discounts" /></Field>
            <Field label="Description"><Input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Describe the release gate" /></Field>
            <Field label="Rollout percentage"><Input type="number" min={0} max={100} value={rollout} onChange={(event) => setRollout(event.target.value)} /></Field>
            <label className="flex items-center gap-2 text-sm text-foreground"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /> Enabled globally</label>
            <label className="flex items-center gap-2 text-sm text-foreground"><input type="checkbox" checked={killSwitch} onChange={(event) => setKillSwitch(event.target.checked)} /> Emergency kill switch</label>
            <Field label="Scheduled activation (optional)"><Input type="datetime-local" value={schedule} onChange={(event) => setSchedule(event.target.value)} /></Field>
          </div>
          <div className="mt-4 flex justify-end"><Button disabled={!key.trim() || Number(rollout) < 0 || Number(rollout) > 100 || create.isPending} onClick={() => create.mutate()}><Plus size={15} aria-hidden /> Create flag</Button></div>
        </section>
      ) : null}

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold text-foreground">Release controls</h2><span className="text-xs text-muted">{flagsQuery.data?.length ?? 0} flags</span></div>
        {(flagsQuery.data ?? []).map((flag) => (
          <article key={flag.id} className="rounded-lg border border-line bg-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-mono text-sm font-semibold text-foreground">{flag.key}</p>
                <p className="mt-1 text-xs text-muted">{flag.description || "No description provided."}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <StatusBadge status={flag.enabled && !flag.killSwitch ? "ACTIVE" : "INACTIVE"} />
                  {flag.killSwitch ? <StatusBadge status="KILL SWITCH" /> : null}
                  <span className="text-xs text-muted">{flag.rolloutPercentage}% rollout</span>
                  {flag.scheduledAt ? <span className="text-xs text-muted">Scheduled: {new Date(flag.scheduledAt).toLocaleString()}</span> : null}
                </div>
              </div>
              {isPlatformAdmin ? (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" disabled={patchFlag.isPending} onClick={() => patchFlag.mutate({ id: flag.id, patch: { enabled: !flag.enabled } })}>{flag.enabled ? "Disable" : "Enable"}</Button>
                  <Button size="sm" variant={flag.killSwitch ? "outline" : "danger"} disabled={patchFlag.isPending} onClick={() => patchFlag.mutate({ id: flag.id, patch: { killSwitch: !flag.killSwitch } })}><Power size={14} aria-hidden /> {flag.killSwitch ? "Release kill switch" : "Kill switch"}</Button>
                </div>
              ) : null}
            </div>
            {isPlatformAdmin ? (
              <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-3">
                <div className="w-40"><Field label="Rollout percentage"><Input type="number" min={0} max={100} defaultValue={String(flag.rolloutPercentage)} id={"rollout-" + flag.id} /></Field></div>
                <Button size="sm" variant="outline" onClick={() => {
                  const element = document.getElementById("rollout-" + flag.id) as HTMLInputElement | null;
                  const value = Number(element?.value ?? flag.rolloutPercentage);
                  if (Number.isInteger(value) && value >= 0 && value <= 100) patchFlag.mutate({ id: flag.id, patch: { rolloutPercentage: value } });
                }}><Save size={14} aria-hidden /> Save rollout</Button>
              </div>
            ) : null}
          </article>
        ))}
        {!flagsQuery.data?.length ? <div className="rounded-lg border border-dashed border-line p-8 text-center text-sm text-muted">No global feature flags have been configured.</div> : null}
      </section>
      <section className="rounded-lg border border-line bg-surface p-4"><p className="text-xs leading-5 text-muted">The global flag is a release gate, not an authorization grant. A restaurant still needs the feature included in its plan or an explicit tenant-level ALLOW override. A kill switch always disables the flag regardless of tenant entitlements.</p></section>
    </div>
  );
}
