"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Plus, RefreshCw, UserPlus } from "lucide-react";
import { Button, Field, Input } from "@restaurant-pos/ui";
import { Link } from "@/i18n/navigation";
import { StatusBadge } from "@/components/business/StatusBadge";
import { ErrorState, LoadingState } from "@/components/common/PageStates";
import { useApiErrorMessage } from "@/hooks/useApiErrorMessage";
import { usePermissions } from "@/hooks/usePermissions";
import api from "@/lib/api";
import TenantFeatureOverrides from "@/components/platform/TenantFeatureOverrides";

interface Plan {
  id: string;
  code: string;
  name: string;
  priceMinor: number;
  interval: string;
  active: boolean;
}
interface Tenant {
  id: string;
  slug: string;
  name: string;
  status: string;
  billingEmail?: string | null;
  subscriptions?: Array<{ id: string; status: string; planId: string; plan?: { id: string; name: string } }>;
  devices?: Array<{ id: string; deviceId: string; label?: string; active: boolean }>;
}
const emptyTenant = { slug: "", name: "", billingEmail: "", restaurantId: "", ownerUserId: "", branchIds: "" };

export default function PlatformTenantsPage() {
  const { canAccessPlatform, isPlatformAdmin } = usePermissions();
  const queryClient = useQueryClient();
  const apiError = useApiErrorMessage();
  const [form, setForm] = useState(emptyTenant);
  const [subscriptionPlans, setSubscriptionPlans] = useState<Record<string, string>>({});
  const [memberDrafts, setMemberDrafts] = useState<Record<string, { userId: string; role: string }>>({});
  const [deviceDrafts, setDeviceDrafts] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const tenantsQuery = useQuery({
    queryKey: ["saas", "tenants"],
    queryFn: async () => (await api.get<Tenant[]>("/tenants")).data,
    enabled: canAccessPlatform,
  });
  const plansQuery = useQuery({
    queryKey: ["saas", "plans"],
    queryFn: async () => (await api.get<Plan[]>("/plans")).data,
    enabled: canAccessPlatform,
  });
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["saas", "tenants"] }),
      queryClient.invalidateQueries({ queryKey: ["platform", "overview"] }),
    ]);
  };

  const createTenant = useMutation({
    mutationFn: async () => {
      const branchIds = form.branchIds.split(",").map((id) => id.trim()).filter(Boolean);
      return (await api.post("/tenants", {
        slug: form.slug.trim(),
        name: form.name.trim(),
        ...(form.billingEmail.trim() ? { billingEmail: form.billingEmail.trim() } : {}),
        ...(form.restaurantId.trim() ? { restaurantId: form.restaurantId.trim() } : {}),
        ...(form.ownerUserId.trim() ? { ownerUserId: form.ownerUserId.trim() } : {}),
        ...(branchIds.length ? { branchIds } : {}),
      })).data;
    },
    onSuccess: async () => {
      setForm(emptyTenant);
      setMessage("Tenant provisioned.");
      setError("");
      await refresh();
    },
    onError: (mutationError) => { setMessage(""); setError(apiError(mutationError)); },
  });
  const setSubscription = useMutation({
    mutationFn: async ({ tenantId, planId }: { tenantId: string; planId: string }) =>
      (await api.put("/tenants/" + tenantId + "/subscription", { planId })).data,
    onSuccess: async () => { setMessage("Subscription plan updated."); setError(""); await refresh(); },
    onError: (mutationError) => setError(apiError(mutationError)),
  });
  const updateStatus = useMutation({
    mutationFn: async ({ tenantId, status }: { tenantId: string; status: string }) =>
      (await api.patch("/tenants/" + tenantId + "/status", { status })).data,
    onSuccess: async () => { setMessage("Tenant status updated."); setError(""); await refresh(); },
    onError: (mutationError) => setError(apiError(mutationError)),
  });
  const assignMember = useMutation({
    mutationFn: async ({ tenantId, userId, role }: { tenantId: string; userId: string; role: string }) =>
      (await api.post("/tenants/" + tenantId + "/admins", { userId, role })).data,
    onSuccess: async (_data, variables) => {
      setMemberDrafts((current) => ({ ...current, [variables.tenantId]: { userId: "", role: "ADMIN" } }));
      setMessage("Tenant membership assigned."); setError(""); await refresh();
    },
    onError: (mutationError) => setError(apiError(mutationError)),
  });
  const registerDevice = useMutation({
    mutationFn: async ({ tenantId, deviceId }: { tenantId: string; deviceId: string }) =>
      (await api.post("/tenants/" + tenantId + "/devices", { deviceId, label: deviceId })).data,
    onSuccess: async (_data, variables) => {
      setDeviceDrafts((current) => ({ ...current, [variables.tenantId]: "" }));
      setMessage("Device registered."); setError(""); await refresh();
    },
    onError: (mutationError) => setError(apiError(mutationError)),
  });

  if (!canAccessPlatform) return <div className="rounded-lg border border-line bg-card p-5 text-sm text-muted">Platform access is restricted.</div>;
  if (tenantsQuery.isPending || plansQuery.isPending) return <LoadingState label="Loading tenant network…" />;
  if (tenantsQuery.isError || plansQuery.isError) return <ErrorState label={apiError(tenantsQuery.error ?? plansQuery.error)} />;

  const tenants = tenantsQuery.data ?? [];
  const plans = (plansQuery.data ?? []).filter((plan) => plan.active);

  return (
    <div className="mx-auto w-full max-w-[var(--layout-content-max-width)] space-y-6">
      <header className="flex flex-col justify-between gap-3 border-b border-line pb-5 sm:flex-row sm:items-end">
        <div>
          <Link href="/platform" className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-primary">← Platform control center</Link>
          <p className="flex items-center gap-2 text-xs font-semibold text-primary"><Building2 size={14} aria-hidden /> PLATFORM NETWORK</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">Tenant management</h1>
          <p className="mt-2 text-sm text-muted">Provision restaurant businesses, map their restaurant records and branches, manage subscriptions and tenant administrators.</p>
        </div>
        <div className="rounded-md border border-line bg-surface px-3 py-2 text-xs text-muted">{tenants.length} tenants · {plans.length} active plans</div>
      </header>

      {message ? <p role="status" className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-foreground">{message}</p> : null}
      {error ? <p role="alert" className="rounded-md border border-danger/30 bg-danger-bg px-3 py-2 text-sm text-danger">{error}</p> : null}

      {isPlatformAdmin ? (
        <section className="rounded-lg border border-line bg-card p-4 sm:p-5">
          <div className="mb-4 flex items-center gap-2">
            <Plus size={17} className="text-primary" aria-hidden />
            <div>
              <h2 className="text-sm font-semibold text-foreground">Provision a restaurant tenant</h2>
              <p className="mt-0.5 text-xs text-muted">A tenant represents one restaurant business. Link it to an existing restaurant record or provide one or more existing branch IDs. Create the restaurant and branches in Restaurant Management first.</p>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Field label="Tenant slug"><Input value={form.slug} onChange={(event) => setForm({ ...form, slug: event.target.value })} placeholder="skyview-chennai" /></Field>
            <Field label="Tenant / restaurant name"><Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="The Skyview Rooftop" /></Field>
            <Field label="Billing email"><Input value={form.billingEmail} onChange={(event) => setForm({ ...form, billingEmail: event.target.value })} placeholder="billing@example.com" /></Field>
            <Field label="Restaurant record ID"><Input value={form.restaurantId} onChange={(event) => setForm({ ...form, restaurantId: event.target.value })} placeholder="Existing restaurant ID" /></Field>
            <Field label="Owner user ID"><Input value={form.ownerUserId} onChange={(event) => setForm({ ...form, ownerUserId: event.target.value })} placeholder="Existing active user ID" /></Field>
            <Field label="Branch IDs (comma-separated)"><Input value={form.branchIds} onChange={(event) => setForm({ ...form, branchIds: event.target.value })} placeholder="branch-main, branch-2" /></Field>
          </div>
          <div className="mt-4 flex justify-end">
            <Button onClick={() => createTenant.mutate()} disabled={!form.slug.trim() || !form.name.trim() || (!form.restaurantId.trim() && !form.branchIds.trim()) || createTenant.isPending}>
              {createTenant.isPending ? "Provisioning…" : "Create tenant"}
            </Button>
          </div>
        </section>
      ) : null}

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">Restaurant tenants</h2>
          <Button variant="outline" size="sm" onClick={() => void refresh()}><RefreshCw size={14} aria-hidden /> Refresh</Button>
        </div>
        {tenants.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line p-8 text-center text-sm text-muted">No tenants have been provisioned yet.</div>
        ) : tenants.map((tenant) => {
          const activeSubscription = tenant.subscriptions?.find((item) => item.status === "ACTIVE") ?? tenant.subscriptions?.[0];
          const draft = memberDrafts[tenant.id] ?? { userId: "", role: "ADMIN" };
          return (
            <article key={tenant.id} className="overflow-hidden rounded-lg border border-line bg-card">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-4">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-foreground">{tenant.name}</h3>
                  <p className="mt-1 text-xs text-muted">{tenant.slug} · {tenant.id}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <StatusBadge status={tenant.status} />
                    <span className="text-xs text-muted">{activeSubscription?.plan?.name ?? "No plan assigned"}</span>
                    <span className="text-xs text-muted">{tenant.devices?.filter((device) => device.active).length ?? 0} active devices</span>
                  </div>
                </div>
                {isPlatformAdmin ? (
                  <Button size="sm" variant="outline" disabled={updateStatus.isPending}
                    onClick={() => updateStatus.mutate({ tenantId: tenant.id, status: tenant.status === "SUSPENDED" ? "ACTIVE" : "SUSPENDED" })}>
                    {tenant.status === "SUSPENDED" ? "Reactivate" : "Suspend tenant"}
                  </Button>
                ) : null}
              </div>

              <div className="grid gap-4 p-4 xl:grid-cols-3">
                <section className="space-y-2">
                  <h4 className="text-xs font-semibold text-muted">SUBSCRIPTION</h4>
                  <p className="text-sm text-foreground">{activeSubscription?.plan?.name ?? "No plan assigned"}</p>
                  {isPlatformAdmin ? (
                    <div className="flex gap-2">
                      <select value={subscriptionPlans[tenant.id] ?? activeSubscription?.planId ?? ""}
                        onChange={(event) => setSubscriptionPlans({ ...subscriptionPlans, [tenant.id]: event.target.value })}
                        className="min-w-0 flex-1 rounded-md border border-line bg-background px-2 py-2 text-xs text-foreground"
                        aria-label={"Subscription plan for " + tenant.name}>
                        <option value="">Select plan</option>
                        {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
                      </select>
                      <Button size="sm" variant="outline"
                        disabled={!(subscriptionPlans[tenant.id] ?? activeSubscription?.planId)}
                        onClick={() => setSubscription.mutate({ tenantId: tenant.id, planId: subscriptionPlans[tenant.id] ?? activeSubscription?.planId ?? "" })}>Apply</Button>
                    </div>
                  ) : null}
                </section>

                <section className="space-y-2">
                  <h4 className="text-xs font-semibold text-muted">TENANT ADMINISTRATORS</h4>
                  {isPlatformAdmin ? (
                    <div className="space-y-2">
                      <Input value={draft.userId} onChange={(event) => setMemberDrafts({ ...memberDrafts, [tenant.id]: { ...draft, userId: event.target.value } })}
                        placeholder="Existing user ID" aria-label={"User ID for " + tenant.name} />
                      <div className="flex gap-2">
                        <select value={draft.role} onChange={(event) => setMemberDrafts({ ...memberDrafts, [tenant.id]: { ...draft, role: event.target.value } })}
                          className="min-w-0 flex-1 rounded-md border border-line bg-background px-2 py-2 text-xs text-foreground" aria-label="Tenant member role">
                          <option value="OWNER">Owner</option><option value="ADMIN">Admin</option><option value="MANAGER">Manager</option><option value="STAFF">Staff</option>
                        </select>
                        <Button size="sm" variant="outline" disabled={!draft.userId.trim() || assignMember.isPending}
                          onClick={() => assignMember.mutate({ tenantId: tenant.id, userId: draft.userId.trim(), role: draft.role })}><UserPlus size={14} aria-hidden /> Assign</Button>
                      </div>
                    </div>
                  ) : <p className="text-xs text-muted">Membership changes require a Platform Admin.</p>}
                </section>

                <section className="space-y-2">
                  <h4 className="text-xs font-semibold text-muted">REGISTERED DEVICES</h4>
                  <div className="space-y-1">
                    {(tenant.devices ?? []).slice(0, 3).map((device) => (
                      <div key={device.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate text-foreground">{device.label ?? device.deviceId}</span>
                        <StatusBadge status={device.active ? "ACTIVE" : "INACTIVE"} />
                      </div>
                    ))}
                    {!tenant.devices?.length ? <p className="text-xs text-muted">No devices registered.</p> : null}
                  </div>
                  {isPlatformAdmin ? (
                    <div className="flex gap-2">
                      <Input value={deviceDrafts[tenant.id] ?? ""} onChange={(event) => setDeviceDrafts({ ...deviceDrafts, [tenant.id]: event.target.value })}
                        placeholder="Device ID" aria-label={"New device for " + tenant.name} />
                      <Button size="sm" variant="outline" disabled={!deviceDrafts[tenant.id]?.trim() || registerDevice.isPending}
                        onClick={() => registerDevice.mutate({ tenantId: tenant.id, deviceId: deviceDrafts[tenant.id].trim() })}>Add</Button>
                    </div>
                  ) : null}
                </section>
              </div>
              <div className="border-t border-line px-4 py-4">
                <TenantFeatureOverrides tenantId={tenant.id} canManage={isPlatformAdmin} />
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
