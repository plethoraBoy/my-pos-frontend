"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowUpRight,
  Building2,
  CreditCard,
  Flag,
  HardDrive,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import api from "@/lib/api";
import { useApiErrorMessage } from "@/hooks/useApiErrorMessage";
import { usePermissions } from "@/hooks/usePermissions";
import { useAuthStore } from "@/store/authStore";
import { ErrorState, LoadingState } from "@/components/common/PageStates";
import { StatusBadge } from "@/components/business/StatusBadge";

interface PlatformOverview {
  tenants: number;
  activeTenants: number;
  suspendedTenants: number;
  plans: number;
  devices: number;
  platformAdmins: number;
}

interface Tenant {
  id: string;
  slug: string;
  name: string;
  status: string;
  subscriptions?: Array<{ id: string; status: string; plan?: { id: string; name: string } }>;
  devices?: Array<{ id: string; deviceId: string; active: boolean }>;
}

function Metric({ label, value, detail, icon: Icon }: {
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

function ControlLink({ href, icon: Icon, title, description }: {
  href: string;
  icon: typeof Building2;
  title: string;
  description: string;
}) {
  return (
    <Link href={href} className="group flex items-start gap-3 rounded-lg border border-line bg-card p-4 transition-colors hover:bg-surface">
      <span className="grid size-9 shrink-0 place-items-center rounded-md bg-surface text-primary">
        <Icon size={17} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-foreground">{title}</span>
        <span className="mt-1 block text-xs leading-5 text-muted">{description}</span>
      </span>
      <ArrowUpRight size={15} className="mt-1 text-muted group-hover:text-primary" aria-hidden />
    </Link>
  );
}

export default function PlatformPage() {
  const { canAccessPlatform } = usePermissions();
  const user = useAuthStore((state) => state.user);
  const apiError = useApiErrorMessage();

  const overviewQuery = useQuery({
    queryKey: ["platform", "overview"],
    queryFn: async () => (await api.get<PlatformOverview>("/platform/overview")).data,
    enabled: canAccessPlatform,
  });
  const tenantsQuery = useQuery({
    queryKey: ["saas", "tenants"],
    queryFn: async () => (await api.get<Tenant[]>("/tenants")).data,
    enabled: canAccessPlatform,
  });

  if (!canAccessPlatform) {
    return <div className="mx-auto max-w-3xl rounded-lg border border-line bg-card p-6 text-sm text-muted">Platform access is restricted to provider administrators.</div>;
  }
  if (overviewQuery.isPending || tenantsQuery.isPending) return <LoadingState label="Loading platform data…" />;
  if (overviewQuery.isError || tenantsQuery.isError) {
    return <ErrorState label={apiError(overviewQuery.error ?? tenantsQuery.error)} />;
  }

  const overview = overviewQuery.data;
  const tenants = tenantsQuery.data ?? [];

  return (
    <div className="mx-auto w-full max-w-[var(--layout-content-max-width)] space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-line pb-5 lg:flex-row lg:items-end">
        <div>
          <p className="mb-1 flex items-center gap-2 text-xs font-semibold text-primary">
            <ShieldCheck size={14} aria-hidden /> SKYVIEW POS · PROVIDER CONTROL PLANE
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Platform control center</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            Manage the POS platform, restaurant tenants, provider administrators, subscriptions and global feature releases.
          </p>
        </div>
        <span className="rounded-md border border-line bg-surface px-3 py-2 text-xs text-muted">
          Signed in as <strong className="text-foreground">{user?.role ?? "Platform Admin"}</strong>
        </span>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Platform metrics">
        <Metric label="Restaurant tenants" value={overview?.tenants ?? 0} detail="Provisioned businesses" icon={Building2} />
        <Metric label="Active tenants" value={overview?.activeTenants ?? 0} detail="Active and trial accounts" icon={Activity} />
        <Metric label="Suspended tenants" value={overview?.suspendedTenants ?? 0} detail="Access currently suspended" icon={ShieldCheck} />
        <Metric label="Subscription plans" value={overview?.plans ?? 0} detail="Available commercial plans" icon={CreditCard} />
        <Metric label="Registered devices" value={overview?.devices ?? 0} detail="Across all restaurant tenants" icon={HardDrive} />
        <Metric label="Platform administrators" value={overview?.platformAdmins ?? 0} detail="Provider-side privileged accounts" icon={Users} />
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <ControlLink href="/platform/tenants" icon={Building2} title="Tenant management" description="Provision restaurants, attach branches, assign plans and suspend or reactivate tenants." />
        <ControlLink href="/platform/admins" icon={Users} title="Platform administrators" description="Assign Platform Owner, Platform Admin and read-only Support Admin roles." />
        <ControlLink href="/platform/feature-flags" icon={Flag} title="Global feature flags" description="Control global releases, tenant rollout percentages and emergency kill switches." />
        <ControlLink href="/platform/features" icon={CreditCard} title="Plan entitlements" description="Set the features and usage limits included with each subscription plan." />
      </section>

      <section className="overflow-hidden rounded-lg border border-line bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Restaurant network</h2>
            <p className="mt-0.5 text-xs text-muted">Current tenants, their commercial status and active terminal count</p>
          </div>
          <Link href="/platform/tenants" className="text-xs font-semibold text-primary hover:underline">Open tenant management</Link>
        </div>
        {tenants.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="bg-surface text-xs text-muted">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Restaurant</th>
                  <th scope="col" className="px-4 py-3 font-medium">Status</th>
                  <th scope="col" className="px-4 py-3 font-medium">Subscription</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Devices</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {tenants.slice(0, 8).map((tenant) => (
                  <tr key={tenant.id} className="hover:bg-surface/70">
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{tenant.name}</p>
                      <p className="mt-0.5 text-xs text-muted">{tenant.slug}</p>
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={tenant.status} /></td>
                    <td className="px-4 py-3 text-muted">{tenant.subscriptions?.[0]?.plan?.name ?? "No plan assigned"}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-foreground">{tenant.devices?.filter((device) => device.active).length ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-4 py-10 text-center text-sm text-muted">No restaurant tenants have been created yet.</div>
        )}
        <div className="border-t border-line px-4 py-3 text-xs text-muted">Showing {Math.min(tenants.length, 8)} of {tenants.length} tenants.</div>
      </section>
    </div>
  );
}
