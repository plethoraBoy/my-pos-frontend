"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Plus, Save, SlidersHorizontal } from "lucide-react";
import { Button, Field, Input } from "@restaurant-pos/ui";
import { Link } from "@/i18n/navigation";
import api from "@/lib/api";
import { useApiErrorMessage } from "@/hooks/useApiErrorMessage";
import { usePermissions } from "@/hooks/usePermissions";
import { ErrorState, LoadingState } from "@/components/common/PageStates";
import { StatusBadge } from "@/components/business/StatusBadge";

interface PlanFeature {
  featureKey: string;
  limitValue: number | null;
}

interface Plan {
  id: string;
  code: string;
  name: string;
  priceMinor: number;
  interval: string;
  active: boolean;
  features: PlanFeature[];
}

function signature(features: PlanFeature[]) {
  return JSON.stringify(
    [...features].sort((left, right) => left.featureKey.localeCompare(right.featureKey)),
  );
}

export default function PlatformFeaturesPage() {
  const { canAccessPlatform, isPlatformAdmin } = usePermissions();
  const queryClient = useQueryClient();
  const apiError = useApiErrorMessage();
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [drafts, setDrafts] = useState<Record<string, PlanFeature[]>>({});
  const [newFeatureKey, setNewFeatureKey] = useState("");
  const [formError, setFormError] = useState("");
  const [saveError, setSaveError] = useState("");

  const plansQuery = useQuery({
    queryKey: ["saas", "plans"],
    queryFn: async () => (await api.get<Plan[]>("/plans")).data,
    enabled: canAccessPlatform,
  });

  const plans = plansQuery.data ?? [];
  const selectedPlan = plans.find((plan) => plan.id === selectedPlanId) ?? plans[0];
  const activeFeatures = selectedPlan
    ? drafts[selectedPlan.id] ?? selectedPlan.features ?? []
    : [];
  const dirty = Boolean(selectedPlan && signature(activeFeatures) !== signature(selectedPlan.features ?? []));

  const saveFeatures = useMutation({
    mutationFn: async ({ planId, features }: { planId: string; features: PlanFeature[] }) =>
      (await api.put(`/plans/${planId}/features`, { features })).data,
    onSuccess: async (_data, variables) => {
      setDrafts((current) => ({ ...current, [variables.planId]: variables.features }));
      setSaveError("");
      await queryClient.invalidateQueries({ queryKey: ["saas", "plans"] });
    },
    onError: (error) => setSaveError(apiError(error)),
  });

  const featureCount = activeFeatures.length;

  const toggleFeature = (featureKey: string, enabled: boolean) => {
    if (!selectedPlan) return;
    setDrafts((current) => {
      const existing = current[selectedPlan.id] ?? selectedPlan.features ?? [];
      const next = enabled
        ? [...existing, { featureKey, limitValue: null }]
        : existing.filter((feature) => feature.featureKey !== featureKey);
      return { ...current, [selectedPlan.id]: next };
    });
  };

  const updateLimit = (featureKey: string, value: string) => {
    if (!selectedPlan) return;
    const limitValue = value.trim() === "" ? null : Math.max(0, Number(value));
    setDrafts((current) => {
      const existing = current[selectedPlan.id] ?? selectedPlan.features ?? [];
      return {
        ...current,
        [selectedPlan.id]: existing.map((feature) =>
          feature.featureKey === featureKey
            ? { ...feature, limitValue: Number.isFinite(limitValue) ? limitValue : null }
            : feature,
        ),
      };
    });
  };

  const addFeature = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedPlan) return;
    const key = newFeatureKey.trim().toLowerCase();
    if (!/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/.test(key)) {
      setFormError("Use a stable feature key such as orders.create or reports.export.");
      return;
    }
    if (activeFeatures.some((feature) => feature.featureKey === key)) {
      setFormError("That feature is already enabled for this plan.");
      return;
    }
    setDrafts((current) => ({
      ...current,
      [selectedPlan.id]: [...(current[selectedPlan.id] ?? selectedPlan.features ?? []), { featureKey: key, limitValue: null }],
    }));
    setNewFeatureKey("");
    setFormError("");
  };

  if (!canAccessPlatform) {
    return <div className="rounded-lg border border-line bg-card p-5 text-sm text-muted">Platform access is restricted to the existing Super Admin authority.</div>;
  }

  if (plansQuery.isPending) return <LoadingState label="Loading subscription plans…" />;
  if (plansQuery.isError) return <ErrorState label={apiError(plansQuery.error)} />;

  return (
    <div className="mx-auto w-full max-w-[var(--layout-content-max-width)] space-y-6">
      <header className="flex flex-col justify-between gap-3 border-b border-line pb-5 sm:flex-row sm:items-end">
        <div>
          <Link href="/platform" className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-primary">
            <ArrowLeft size={14} aria-hidden /> Platform control center
          </Link>
          <p className="flex items-center gap-2 text-xs font-semibold text-primary">
            <SlidersHorizontal size={14} aria-hidden /> PLATFORM CONFIGURATION
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">Feature entitlements</h1>
          <p className="mt-2 text-sm text-muted">Manage the feature keys and usage limits included in each subscription plan.</p>
        </div>
        <span className="rounded-md border border-line bg-surface px-3 py-2 text-xs text-muted">
          Plan-level controls · existing API
        </span>
      </header>

      {saveError ? <div role="alert" className="rounded-md border border-danger/30 bg-danger-bg px-3 py-2 text-sm text-danger">{saveError}</div> : null}

      {plans.length === 0 ? (
        <div className="rounded-lg border border-line bg-card p-6 text-sm text-muted">No subscription plans were returned by the platform API. Create a plan in tenant and subscription management first.</div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(15rem,0.65fr)_minmax(0,1.5fr)]">
          <aside className="rounded-lg border border-line bg-card p-3">
            <h2 className="px-2 py-2 text-xs font-semibold text-muted">SUBSCRIPTION PLANS</h2>
            <div className="space-y-1">
              {plans.map((plan) => {
                const selected = plan.id === (selectedPlan?.id ?? "");
                return (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => {
                      setSelectedPlanId(plan.id);
                      setFormError("");
                      setSaveError("");
                    }}
                    aria-pressed={selected}
                    className={`flex w-full items-center justify-between gap-3 rounded-md border px-3 py-3 text-left transition-colors ${selected ? "border-primary/40 bg-primary/5" : "border-transparent hover:bg-surface"}`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-foreground">{plan.name}</span>
                      <span className="mt-0.5 block text-xs text-muted">{plan.code} · {plan.features?.length ?? 0} features</span>
                    </span>
                    <StatusBadge status={plan.active ? "ACTIVE" : "INACTIVE"} />
                  </button>
                );
              })}
            </div>
          </aside>

          <section className="min-w-0 rounded-lg border border-line bg-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold text-foreground">{selectedPlan?.name}</h2>
                <p className="mt-0.5 text-xs text-muted">{selectedPlan?.code} · {featureCount} enabled feature keys</p>
              </div>
              <Button type="button" disabled={!isPlatformAdmin || !dirty || saveFeatures.isPending} onClick={() => selectedPlan && saveFeatures.mutate({ planId: selectedPlan.id, features: activeFeatures })}>
                <Save size={15} aria-hidden /> Save entitlements
              </Button>
            </div>

            <div className="space-y-4 p-4">
              <form onSubmit={addFeature} className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="min-w-0 flex-1">
                  <Field label="Add feature key">
                    <Input value={newFeatureKey} onChange={(event) => setNewFeatureKey(event.target.value)} placeholder="example: orders.create" />
                  </Field>
                </div>
                <Button type="submit" variant="outline" disabled={!isPlatformAdmin || !newFeatureKey.trim()}>
                  <Plus size={15} aria-hidden /> Add feature
                </Button>
              </form>
              {formError ? <p role="alert" className="text-xs text-danger">{formError}</p> : null}

              {activeFeatures.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[480px] text-left text-sm">
                    <thead className="border-b border-line text-xs text-muted">
                      <tr>
                        <th scope="col" className="py-2 pr-3 font-medium">Enabled feature</th>
                        <th scope="col" className="w-40 px-3 py-2 font-medium">Usage limit</th>
                        <th scope="col" className="w-24 py-2 text-right font-medium">Included</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {activeFeatures.map((feature) => (
                        <tr key={feature.featureKey}>
                          <td className="py-3 pr-3 font-mono text-xs text-foreground">{feature.featureKey}</td>
                          <td className="px-3 py-2">
                            <Input
                              type="number"
                              min={0}
                              step={1}
                              value={feature.limitValue ?? ""}
                              disabled={!isPlatformAdmin}
                              onChange={(event) => updateLimit(feature.featureKey, event.target.value)}
                              placeholder="Unlimited"
                              aria-label={`Usage limit for ${feature.featureKey} (blank means unlimited)`}
                            />
                          </td>
                          <td className="py-3 text-right">
                            <button type="button" onClick={() => toggleFeature(feature.featureKey, false)} disabled={!isPlatformAdmin}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-danger hover:underline disabled:cursor-not-allowed disabled:opacity-50">
                              Remove
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="rounded-md border border-dashed border-line px-4 py-8 text-center text-sm text-muted">No feature keys are enabled for this plan yet.</div>
              )}
            </div>
          </section>
        </div>
      )}

      <section className="rounded-lg border border-line bg-surface p-4">
        <div className="flex items-start gap-2.5">
          <Check size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden />
          <div>
            <h2 className="text-sm font-semibold text-foreground">Authorization remains separate</h2>
            <p className="mt-1 text-xs leading-5 text-muted">
              These settings update subscription entitlements only. They do not grant API permissions. The backend must continue to enforce RBAC and tenant isolation for every request.
            </p>
          </div>
        </div>
        <p className="mt-3 border-t border-line pt-3 text-xs leading-5 text-muted">
          Tenant-specific overrides, global feature flags, staged rollout and emergency kill switches are not exposed by the current plan-feature API, so they are not simulated here.
        </p>
      </section>
    </div>
  );
}
