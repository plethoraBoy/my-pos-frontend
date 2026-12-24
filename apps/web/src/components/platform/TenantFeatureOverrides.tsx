"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Save, ShieldCheck, Trash2 } from "lucide-react";
import { Button, Field, Input } from "@restaurant-pos/ui";
import { StatusBadge } from "@/components/business/StatusBadge";
import { useApiErrorMessage } from "@/hooks/useApiErrorMessage";
import api from "@/lib/api";

interface Override {
  id: string;
  featureKey: string;
  effect: "ALLOW" | "DENY" | string;
  limitValue: number | null;
}
interface EffectiveFeature {
  featureKey: string;
  enabled: boolean;
  limitValue: number | null;
  source: string;
  planIncluded: boolean;
  tenantOverride?: string | null;
}

export default function TenantFeatureOverrides({ tenantId, canManage }: { tenantId: string; canManage: boolean }) {
  const queryClient = useQueryClient();
  const apiError = useApiErrorMessage();
  const [featureKey, setFeatureKey] = useState("");
  const [effect, setEffect] = useState<"ALLOW" | "DENY">("ALLOW");
  const [limitValue, setLimitValue] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const overridesQuery = useQuery({
    queryKey: ["platform", "tenant-feature-overrides", tenantId],
    queryFn: async () => (await api.get<Override[]>("/tenants/" + tenantId + "/feature-overrides")).data,
  });
  const effectiveQuery = useQuery({
    queryKey: ["platform", "tenant-effective-features", tenantId],
    queryFn: async () => (await api.get<EffectiveFeature[]>("/tenants/" + tenantId + "/features/effective")).data,
  });
  const save = useMutation({
    mutationFn: async (features: Array<{ featureKey: string; effect: string; limitValue: number | null }>) =>
      (await api.put("/tenants/" + tenantId + "/feature-overrides", { features })).data,
    onSuccess: async () => {
      setMessage("Tenant feature overrides saved.");
      setError("");
      await queryClient.invalidateQueries({ queryKey: ["platform", "tenant-feature-overrides", tenantId] });
      await queryClient.invalidateQueries({ queryKey: ["platform", "tenant-effective-features", tenantId] });
    },
    onError: (mutationError) => { setMessage(""); setError(apiError(mutationError)); },
  });

  if (overridesQuery.isPending || effectiveQuery.isPending) {
    return <p className="text-xs text-muted">Loading tenant feature configuration…</p>;
  }
  if (overridesQuery.isError || effectiveQuery.isError) {
    return <p role="alert" className="text-xs text-danger">{apiError(overridesQuery.error ?? effectiveQuery.error)}</p>;
  }

  const overrides = overridesQuery.data ?? [];
  const effective = effectiveQuery.data ?? [];

  const addOverride = () => {
    const key = featureKey.trim().toLowerCase();
    if (!/^[a-z0-9]+([._-][a-z0-9]+)*$/.test(key)) {
      setError("Use a valid feature key such as reports.export.");
      return;
    }
    if (overrides.some((item) => item.featureKey === key)) {
      setError("This tenant already has an override for that feature.");
      return;
    }
    const limit = limitValue.trim() ? Number(limitValue) : null;
    if (limit !== null && (!Number.isInteger(limit) || limit < 0)) {
      setError("Limit must be a non-negative whole number.");
      return;
    }
    save.mutate([...overrides.map((item) => ({ featureKey: item.featureKey, effect: item.effect, limitValue: item.limitValue })), { featureKey: key, effect, limitValue: limit }]);
    setFeatureKey("");
    setLimitValue("");
  };

  const removeOverride = (key: string) => {
    save.mutate(overrides.filter((item) => item.featureKey !== key).map((item) => ({ featureKey: item.featureKey, effect: item.effect, limitValue: item.limitValue })));
  };

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2"><ShieldCheck size={15} className="text-primary" aria-hidden /><h4 className="text-xs font-semibold text-foreground">TENANT FEATURE OVERRIDES</h4></div>
          <p className="mt-1 text-xs text-muted">Explicit ALLOW/DENY rules override the subscription plan, but global kill switches remain authoritative.</p>
        </div>
        <span className="shrink-0 text-xs text-muted">{overrides.length} overrides</span>
      </div>

      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_8rem_auto] sm:items-end">
        <Field label="Feature key"><Input value={featureKey} onChange={(event) => setFeatureKey(event.target.value)} placeholder="reports.export" disabled={!canManage} /></Field>
        <Field label="Effect"><select value={effect} onChange={(event) => setEffect(event.target.value as "ALLOW" | "DENY")} disabled={!canManage} className="h-10 w-full rounded-md border border-line bg-background px-3 text-sm text-foreground"><option value="ALLOW">Allow</option><option value="DENY">Deny</option></select></Field>
        <Field label="Limit (optional)"><Input type="number" min={0} value={limitValue} onChange={(event) => setLimitValue(event.target.value)} placeholder="Unlimited" disabled={!canManage} /></Field>
        <Button size="sm" variant="outline" disabled={!canManage || !featureKey.trim() || save.isPending} onClick={addOverride}><Plus size={14} aria-hidden /> Add</Button>
      </div>

      {message ? <p role="status" className="text-xs text-foreground">{message}</p> : null}
      {error ? <p role="alert" className="text-xs text-danger">{error}</p> : null}

      <div className="grid gap-2 md:grid-cols-2">
        {effective.map((feature) => (
          <div key={feature.featureKey} className="flex items-center justify-between gap-3 rounded-md border border-line px-3 py-2">
            <div className="min-w-0">
              <p className="truncate font-mono text-xs text-foreground">{feature.featureKey}</p>
              <p className="mt-1 text-[11px] text-muted">{feature.source.replaceAll("_", " ")} · {feature.limitValue === null ? "Unlimited" : "Limit " + feature.limitValue}</p>
            </div>
            <StatusBadge status={feature.enabled ? "ENABLED" : "DISABLED"} />
          </div>
        ))}
        {!effective.length ? <p className="text-xs text-muted">No effective features were returned.</p> : null}
      </div>

      {overrides.length ? (
        <div className="flex flex-wrap gap-2 border-t border-line pt-3">
          {overrides.map((item) => (
            <div key={item.featureKey} className="inline-flex items-center gap-2 rounded-md border border-line px-2 py-1.5 text-xs">
              <span className="font-mono text-foreground">{item.featureKey}</span>
              <StatusBadge status={item.effect} />
              {canManage ? <button type="button" onClick={() => removeOverride(item.featureKey)} disabled={save.isPending} aria-label={"Remove " + item.featureKey + " override"} className="text-muted hover:text-danger disabled:opacity-50"><Trash2 size={13} aria-hidden /></button> : null}
            </div>
          ))}
        </div>
      ) : null}

      {canManage ? <div className="flex justify-end"><Button size="sm" variant="ghost" disabled={!overrides.length || save.isPending} onClick={() => save.mutate([])}><Save size={13} aria-hidden /> Clear all overrides</Button></div> : null}
    </div>
  );
}
