"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowUpRight,
  Building2,
  CreditCard,
  HardDrive,
  KeyRound,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import api from "@/lib/api";
import { useApiErrorMessage } from "@/hooks/useApiErrorMessage";
import { usePermissions } from "@/hooks/usePermissions";
import { useAuthStore } from "@/store/authStore";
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

interface Subscription {
  id: string;
  status: string;
  plan: Plan;
  currentPeriodEnd: string | null;
}

interface Tenant {
  id: string;
  slug: string;
  name: string;
  status: string;
  subscriptions: Subscription[];
  devices: Array<{ id: string; deviceId: string; active: boolean }>;
}

function Metric({
  label,
  value,
  detail,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  detail: string;
  icon: typeof Building2;
}) {
  return (
    <section className="rounded-lg border border-line bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium text-muted">{label}</p>
        <Icon size={17} className="text-muted" aria-hidden />
      </div>
      <p className="mt-3 text-2xl font-semibold tabular-nums text-foreground">{value}</p>
      <p className="mt-1 text-xs text-muted">{detail}</p>
    </section>
  );
}

function tenantIsActive(status: string) {
  return ["ACTIVE", "TRIAL"].includes(status.toUpperCase());
}

export default function PlatformPage() {
  const { isSuperAdmin } = usePermissions();
  const user = useAuthStore((state) => state.user);
  const apiError = useApiErrorMessage();

  const plansQuery = useQuery({
    queryKey: ["saas", "plans"],
    queryFn: async () => (await api.get<Plan[]>("/plans")).data,
    enabled: isSuperAdmin,
  });
  const tenantsQuery = useQuery({
    queryKey: ["saas", "tenants"],
    queryFn: async () => (await api.get<Tenant[]>("/tenants")).data,
    enabled: isSuperAdmin,
  });

  const plans = plansQuery.data ?? [];
  const tenants = tenantsQuery.data ?? [];
  const deviceCount = useMemo(
    () => tenants.reduce((total, tenant) => total + (tenant.devices?.length ?? 0), 0),
    [tenants],
  );
  const activeTenantCount = useMemo(
    () => tenants.filter((tenant) => tenantIsActive(tenant.status)).length,
    [tenants],
  );
  const activePlanCount = useMemo(
    () => plans.filter((plan) => plan.active).length,
    [plans],
  );
  const suspendedTenantCount = useMemo(
    () => tenants.filter((tenant) => tenant.status.toUpperCase() === "SUSPENDED").length,
    [tenants],
  );

  if (!isSuperAdmin) {
    return (
      <div className="mx-auto max-w-3xl rounded-lg border border-line bg-card p-6">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <ShieldCheck size={18} aria-hidden /> Platform access restricted
        </div>
        <p className="mt-2 text-sm text-muted">
          Platform administration is available only to the existing backend Super Admin authority.
          Restaurant owner and manager permissions do not grant platform access.
        </p>
      </div>
    );
  }

  if (plansQuery.isPending || tenantsQuery.isPending) {
    return <LoadingState label="Loading platform data…" />;
  }

  if (plansQuery.isError || tenantsQuery.isError) {
    return <ErrorState label={apiError(plansQuery.error ?? tenantsQuery.error)} />;
  }

  const recentTenants = tenants.slice(0, 8);

  return (
    <div className="mx-auto w-full max-w-[var(--layout-content-max-width)] space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-line pb-5 lg:flex-row lg:items-end">
        <div className="min-w-0">
          <p className="mb-1 flex items-center gap-2 text-xs font-semibold text-primary">
            <ShieldCheck size={14} aria-hidden /> SKYVIEW POS · PLATFORM
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Platform control center
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            Manage the restaurant network, subscription plans, feature entitlements and registered terminals.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md border border-line bg-surface px-3 py-2 text-xs text-muted">
            Signed in as <strong className="text-foreground">{user?.role ?? "Super Admin"}</strong>
          </span>
          <Link href="/admin/subscriptions" className="btn-primary inline-flex min-h-10 items-center gap-2 px-3 text-sm">
            Manage tenants and plans <ArrowUpRight size={15} aria-hidden />
          </Link>
        </div>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" aria-label="Platform metrics">
        <Metric label="Restaurants / tenants" value={tenants.length} detail="Records returned by the platform API" icon={Building2} />
        <Metric label="Active tenants" value={activeTenantCount} detail="Active or trial status" icon={Activity} />
        <Metric label="Suspended tenants" value={suspendedTenantCount} detail="Currently marked suspended" icon={ShieldCheck} />
        <Metric label="Active plans" value={activePlanCount} detail="Available subscription plans" icon={CreditCard} />
        <Metric label="Registered devices" value={deviceCount} detail="Devices registered to tenants" icon={HardDrive} />
      </section>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(18rem,0.8fr)]">
        <div className="overflow-hidden rounded-lg border border-line bg-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Restaurant network</h2>
              <p className="mt-0.5 text-xs text-muted">Tenant status, assigned plan and registered devices</p>
            </div>
            <Link href="/admin/subscriptions" className="text-xs font-semibold text-primary hover:underline">
              Open tenant management
            </Link>
          </div>
          {recentTenants.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-sm">
                <thead className="bg-surface text-xs text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">Restaurant</th>
                    <th scope="col" className="px-4 py-3 font-medium">Status</th>
                    <th scope="col" className="px-4 py-3 font-medium">Subscription</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Devices</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {recentTenants.map((tenant) => {
                    const subscription = tenant.subscriptions?.[0];
                    return (
                      <tr key={tenant.id} className="hover:bg-surface/70">
                        <td className="px-4 py-3">
                          <p className="font-medium text-foreground">{tenant.name}</p>
                          <p className="mt-0.5 text-xs text-muted">{tenant.slug}</p>
                        </td>
                        <td className="px-4 py-3"><StatusBadge status={tenant.status} /></td>
                        <td className="px-4 py-3 text-muted">{subscription?.plan?.name ?? "No plan assigned"}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-foreground">{tenant.devices?.length ?? 0}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="px-4 py-10 text-center text-sm text-muted">No tenants have been returned by the platform API.</div>
          )}
          <div className="border-t border-line px-4 py-3 text-xs text-muted">
            Showing {recentTenants.length} of {tenants.length} tenant records.
          </div>
        </div>

        <div className="space-y-3">
          <Link
            href="/platform/features"
            className="group flex items-start gap-3 rounded-lg border border-line bg-card p-4 transition-colors hover:bg-surface"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-md bg-surface text-primary">
              <SlidersHorizontal size={17} aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-foreground">Feature entitlements</span>
              <span className="mt-1 block text-xs leading-5 text-muted">Enable or remove feature keys and set plan limits using the existing plan API.</span>
            </span>
            <ArrowUpRight size={15} className="mt-1 text-muted group-hover:text-primary" aria-hidden />
          </Link>
          <Link
            href="/admin/subscriptions"
            className="group flex items-start gap-3 rounded-lg border border-line bg-card p-4 transition-colors hover:bg-surface"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-md bg-surface text-primary">
              <CreditCard size={17} aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-foreground">Plans, billing and devices</span>
              <span className="mt-1 block text-xs leading-5 text-muted">Manage subscription plans, tenant assignments and registered floor devices.</span>
            </span>
            <ArrowUpRight size={15} className="mt-1 text-muted group-hover:text-primary" aria-hidden />
          </Link>
          <div className="rounded-lg border border-line bg-card p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <KeyRound size={16} aria-hidden /> Security boundary
            </div>
            <p className="mt-2 text-xs leading-5 text-muted">
              This workspace is gated by the existing Super Admin role. Restaurant Owner, Manager and staff roles remain tenant-scoped and do not inherit platform authority.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-line bg-card">
        <div className="border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold text-foreground">Platform controls requiring backend support</h2>
          <p className="mt-1 text-xs text-muted">These controls are intentionally not presented as working switches because the current API does not expose them.</p>
        </div>
        <div className="grid gap-0 divide-y divide-line sm:grid-cols-2 sm:divide-y-0 sm:divide-x xl:grid-cols-3">
          {[
            ["Tenant feature overrides", "Per-restaurant enablement independent of its subscription plan."],
            ["Global flags and staged rollout", "Global kill switches, percentage rollout and scheduled releases."],
            ["Platform administrator roles", "Separate Platform Owner, Platform Super Admin and Support Admin provisioning."],
            ["Platform audit stream", "A durable record of platform-level configuration and access changes."],
            ["Maintenance and service health", "Platform-wide maintenance mode, service health and incident status."],
            ["Support access workflow", "Time-bound, approved support access with reason capture and audit."],
          ].map(([title, description]) => (
            <div key={title} className="flex items-start gap-2.5 p-4">
              <span className="mt-0.5 rounded border border-line px-1.5 py-0.5 text-[10px] font-semibold text-muted">API GAP</span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">{title}</p>
                <p className="mt-1 text-xs leading-5 text-muted">{description}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="flex items-start gap-3 rounded-lg border border-line bg-surface p-4">
        <ShieldCheck size={17} className="mt-0.5 shrink-0 text-primary" aria-hidden />
        <div className="text-xs leading-5 text-muted">
          Plan features are subscription entitlements, not authorization checks. Backend route guards must continue to enforce permissions and tenant isolation independently of feature availability.
        </div>
      </section>
    </div>
  );
}
