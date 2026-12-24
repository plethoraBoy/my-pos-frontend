"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  Check,
  CircleUserRound,
  CreditCard,
  HardDrive,
  Plus,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Button, Field, Input } from "@restaurant-pos/ui";
import { StatusBadge } from "@/components/business/StatusBadge";
import { ErrorState, LoadingState } from "@/components/common/PageStates";
import { useApiErrorMessage } from "@/hooks/useApiErrorMessage";
import { usePermissions } from "@/hooks/usePermissions";
import api from "@/lib/api";

interface Branch {
  id: string;
  name: string;
  code: string;
  address?: string | null;
  phone?: string | null;
}
interface Device {
  id: string;
  deviceId: string;
  label?: string | null;
  active: boolean;
  lastSeenAt?: string | null;
}
interface Tenant {
  id: string;
  slug: string;
  name: string;
  status: string;
  billingEmail?: string | null;
  restaurantId?: string | null;
  restaurant?: { id: string; name: string; address?: string | null; phone?: string | null; email?: string | null; gstin?: string | null } | null;
  subscription?: { status: string; planId: string; planName: string; periodEnd?: string | null } | null;
  branches: Branch[];
  devices: Device[];
}
interface Staff {
  id: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
  branchId?: string | null;
  branchName?: string | null;
}
interface Feature {
  featureKey: string;
  enabled: boolean;
  limitValue: number | null;
  source: string;
  planIncluded: boolean;
  tenantOverride?: string | null;
}
interface Overview {
  branches: number;
  staff: number;
  ordersToday: number;
  salesToday: number;
}
const blankProfile = { name: "", billingEmail: "", address: "", phone: "", email: "", gstin: "" };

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

export default function TenantAdminPage() {
  const { isTenantAdmin } = usePermissions();
  const queryClient = useQueryClient();
  const apiError = useApiErrorMessage();
  const [profileDraft, setProfileDraft] = useState<Partial<typeof blankProfile>>({});
  const [branchForm, setBranchForm] = useState({ name: "", code: "", address: "", phone: "" });
  const [staffForm, setStaffForm] = useState({ userId: "", branchId: "", role: "STAFF" });
  const [adminForm, setAdminForm] = useState({ userId: "", role: "ADMIN" });
  const [deviceForm, setDeviceForm] = useState({ deviceId: "", label: "" });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const tenantQuery = useQuery({
    queryKey: ["tenant", "me"],
    queryFn: async () => (await api.get<Tenant>("/tenant/me")).data,
    enabled: isTenantAdmin,
  });
  const overviewQuery = useQuery({
    queryKey: ["tenant", "overview"],
    queryFn: async () => (await api.get<Overview>("/tenant/me/overview")).data,
    enabled: isTenantAdmin,
  });
  const branchesQuery = useQuery({
    queryKey: ["tenant", "branches"],
    queryFn: async () => (await api.get<Branch[]>("/tenant/me/branches")).data,
    enabled: isTenantAdmin,
  });
  const staffQuery = useQuery({
    queryKey: ["tenant", "staff"],
    queryFn: async () => (await api.get<Staff[]>("/tenant/me/staff")).data,
    enabled: isTenantAdmin,
  });
  const adminsQuery = useQuery({
    queryKey: ["tenant", "admins"],
    queryFn: async () => (await api.get<Staff[]>("/tenant/me/admins")).data,
    enabled: isTenantAdmin,
  });
  const devicesQuery = useQuery({
    queryKey: ["tenant", "devices"],
    queryFn: async () => (await api.get<Device[]>("/tenant/me/devices")).data,
    enabled: isTenantAdmin,
  });
  const featuresQuery = useQuery({
    queryKey: ["tenant", "features"],
    queryFn: async () => (await api.get<Feature[]>("/tenant/me/features")).data,
    enabled: isTenantAdmin,
  });

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["tenant"] }),
      queryClient.invalidateQueries({ queryKey: ["branches"] }),
      queryClient.invalidateQueries({ queryKey: ["users"] }),
    ]);
  };
  const profileValues = {
    name: profileDraft.name ?? tenantQuery.data?.name ?? "",
    billingEmail: profileDraft.billingEmail ?? tenantQuery.data?.billingEmail ?? "",
    address: profileDraft.address ?? tenantQuery.data?.restaurant?.address ?? "",
    phone: profileDraft.phone ?? tenantQuery.data?.restaurant?.phone ?? "",
    email: profileDraft.email ?? tenantQuery.data?.restaurant?.email ?? "",
    gstin: profileDraft.gstin ?? tenantQuery.data?.restaurant?.gstin ?? "",
  };

  const saveProfile = useMutation({
    mutationFn: async () => (await api.patch("/tenant/me", profileValues)).data,
    onSuccess: async () => { setProfileDraft({}); setMessage("Restaurant profile saved."); setError(""); await invalidateAll(); },
    onError: (mutationError) => { setMessage(""); setError(apiError(mutationError)); },
  });
  const createBranch = useMutation({
    mutationFn: async () => (await api.post("/tenant/me/branches", branchForm)).data,
    onSuccess: async () => { setBranchForm({ name: "", code: "", address: "", phone: "" }); setMessage("Branch created."); setError(""); await invalidateAll(); },
    onError: (mutationError) => { setMessage(""); setError(apiError(mutationError)); },
  });
  const addStaff = useMutation({
    mutationFn: async () => (await api.post("/tenant/me/staff", staffForm)).data,
    onSuccess: async () => { setStaffForm({ userId: "", branchId: branchesQuery.data?.[0]?.id ?? "", role: "STAFF" }); setMessage("Staff membership assigned."); setError(""); await invalidateAll(); },
    onError: (mutationError) => { setMessage(""); setError(apiError(mutationError)); },
  });
  const updateStaff = useMutation({
    mutationFn: async ({ userId, active }: { userId: string; active: boolean }) =>
      (await api.patch("/tenant/me/staff/" + userId, { active })).data,
    onSuccess: async () => { setMessage("Staff membership updated."); setError(""); await invalidateAll(); },
    onError: (mutationError) => setError(apiError(mutationError)),
  });
  const addAdmin = useMutation({
    mutationFn: async () => (await api.post("/tenant/me/admins", adminForm)).data,
    onSuccess: async () => { setAdminForm({ userId: "", role: "ADMIN" }); setMessage("Tenant administrator assigned."); setError(""); await invalidateAll(); },
    onError: (mutationError) => { setMessage(""); setError(apiError(mutationError)); },
  });
  const registerDevice = useMutation({
    mutationFn: async () => (await api.post("/tenant/me/devices", {
      deviceId: deviceForm.deviceId.trim(),
      label: deviceForm.label.trim() || deviceForm.deviceId.trim(),
    })).data,
    onSuccess: async () => { setDeviceForm({ deviceId: "", label: "" }); setMessage("POS device registered."); setError(""); await invalidateAll(); },
    onError: (mutationError) => { setMessage(""); setError(apiError(mutationError)); },
  });
  const deactivateDevice = useMutation({
    mutationFn: async (deviceId: string) => api.delete("/tenant/me/devices/" + deviceId),
    onSuccess: async () => { setMessage("Device deactivated."); setError(""); await invalidateAll(); },
    onError: (mutationError) => setError(apiError(mutationError)),
  });

  if (!isTenantAdmin) return <div className="rounded-lg border border-line bg-card p-5 text-sm text-muted">Restaurant administration is available to Tenant Owner and Tenant Admin roles.</div>;
  if (tenantQuery.isPending || overviewQuery.isPending) return <LoadingState label="Loading restaurant workspace…" />;
  if (tenantQuery.isError || overviewQuery.isError) return <ErrorState label={apiError(tenantQuery.error ?? overviewQuery.error)} />;

  const tenant = tenantQuery.data;
  const overview = overviewQuery.data;
  const branches = branchesQuery.data ?? tenant.branches ?? [];
  const staff = staffQuery.data ?? [];
  const admins = adminsQuery.data ?? [];
  const devices = devicesQuery.data ?? tenant.devices ?? [];
  const features = featuresQuery.data ?? [];

  return (
    <div className="mx-auto w-full max-w-[var(--layout-content-max-width)] space-y-6">
      <header className="flex flex-col justify-between gap-3 border-b border-line pb-5 lg:flex-row lg:items-end">
        <div>
          <p className="mb-1 flex items-center gap-2 text-xs font-semibold text-primary"><Building2 size={14} aria-hidden /> RESTAURANT WORKSPACE · TENANT ADMIN</p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{tenant.restaurant?.name ?? tenant.name}</h1>
          <p className="mt-2 text-sm text-muted">{tenant.slug} · {tenant.branches?.length ?? branches.length} linked branches · {tenant.subscription?.planName ?? "No subscription plan"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2"><StatusBadge status={tenant.status} /><span className="rounded-md border border-line bg-surface px-3 py-2 text-xs text-muted">Tenant-scoped access</span></div>
      </header>

      {message ? <p role="status" className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-foreground">{message}</p> : null}
      {error ? <p role="alert" className="rounded-md border border-danger/30 bg-danger-bg px-3 py-2 text-sm text-danger">{error}</p> : null}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Branches" value={overview.branches} detail="Linked restaurant locations" icon={Building2} />
        <Metric label="Staff members" value={overview.staff} detail="Active users in tenant branches" icon={Users} />
        <Metric label="Orders today" value={overview.ordersToday} detail="All linked branches" icon={CreditCard} />
        <Metric label="Sales today" value={Number(overview.salesToday ?? 0).toLocaleString(undefined, { style: "currency", currency: "INR" })} detail="Net of cancelled and refunded orders" icon={CreditCard} />
      </section>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(20rem,0.85fr)]">
        <div className="rounded-lg border border-line bg-card p-4 sm:p-5">
          <div className="mb-4 flex items-center gap-2"><CircleUserRound size={17} className="text-primary" aria-hidden /><h2 className="text-sm font-semibold text-foreground">Restaurant profile</h2></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Restaurant name"><Input value={profileValues.name} onChange={(event) => setProfileDraft({ ...profileDraft, name: event.target.value })} /></Field>
            <Field label="Billing email"><Input value={profileValues.billingEmail} onChange={(event) => setProfileDraft({ ...profileDraft, billingEmail: event.target.value })} /></Field>
            <Field label="Business email"><Input value={profileValues.email} onChange={(event) => setProfileDraft({ ...profileDraft, email: event.target.value })} /></Field>
            <Field label="Phone"><Input value={profileValues.phone} onChange={(event) => setProfileDraft({ ...profileDraft, phone: event.target.value })} /></Field>
            <Field label="GSTIN"><Input value={profileValues.gstin} onChange={(event) => setProfileDraft({ ...profileDraft, gstin: event.target.value })} /></Field>
            <Field label="Address"><Input value={profileValues.address} onChange={(event) => setProfileDraft({ ...profileDraft, address: event.target.value })} /></Field>
          </div>
          <div className="mt-4 flex justify-end"><Button disabled={saveProfile.isPending} onClick={() => saveProfile.mutate()}><Check size={14} aria-hidden /> Save profile</Button></div>
        </div>

        <div className="rounded-lg border border-line bg-card p-4 sm:p-5">
          <div className="mb-4 flex items-center gap-2"><CreditCard size={17} className="text-primary" aria-hidden /><h2 className="text-sm font-semibold text-foreground">Subscription and entitlements</h2></div>
          <p className="text-lg font-semibold text-foreground">{tenant.subscription?.planName ?? "No plan assigned"}</p>
          <div className="mt-1 flex items-center gap-2 text-xs text-muted"><StatusBadge status={tenant.subscription?.status ?? "UNASSIGNED"} />{tenant.subscription?.periodEnd ? "Renews / ends " + new Date(tenant.subscription.periodEnd).toLocaleDateString() : ""}</div>
          <div className="mt-4 space-y-2 border-t border-line pt-3">
            {features.slice(0, 8).map((feature) => (
              <div key={feature.featureKey} className="flex items-center justify-between gap-3 text-xs">
                <span className="font-mono text-foreground">{feature.featureKey}</span>
                <span className="flex items-center gap-2"><StatusBadge status={feature.enabled ? "ENABLED" : "DISABLED"} /><span className="text-muted">{feature.limitValue === null ? "Unlimited" : "Limit " + feature.limitValue}</span></span>
              </div>
            ))}
            {!features.length ? <p className="text-xs text-muted">Feature entitlements are not configured for this tenant yet.</p> : null}
          </div>
          <p className="mt-3 text-xs leading-5 text-muted">Feature availability is controlled by your subscription and provider-level rollout settings. Contact the platform provider for plan changes or feature overrides.</p>
        </div>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <div className="rounded-lg border border-line bg-card p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-2"><div className="flex items-center gap-2"><Building2 size={17} className="text-primary" aria-hidden /><h2 className="text-sm font-semibold text-foreground">Branches</h2></div><span className="text-xs text-muted">{branches.length}</span></div>
          <div className="space-y-2">
            {branches.map((branch) => <div key={branch.id} className="flex items-center justify-between gap-3 rounded-md border border-line px-3 py-2"><div><p className="text-sm font-medium text-foreground">{branch.name}</p><p className="text-xs text-muted">{branch.code} · {branch.address ?? "No address"}</p></div><StatusBadge status="ACTIVE" /></div>)}
            {!branches.length ? <p className="text-sm text-muted">No branches linked to this tenant.</p> : null}
          </div>
          <div className="mt-4 border-t border-line pt-4">
            <h3 className="mb-2 text-xs font-semibold text-muted">ADD BRANCH</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="Name"><Input value={branchForm.name} onChange={(event) => setBranchForm({ ...branchForm, name: event.target.value })} placeholder="Airport branch" /></Field>
              <Field label="Code"><Input value={branchForm.code} onChange={(event) => setBranchForm({ ...branchForm, code: event.target.value })} placeholder="AIRPORT" /></Field>
              <Field label="Address"><Input value={branchForm.address} onChange={(event) => setBranchForm({ ...branchForm, address: event.target.value })} /></Field>
              <Field label="Phone"><Input value={branchForm.phone} onChange={(event) => setBranchForm({ ...branchForm, phone: event.target.value })} /></Field>
            </div>
            <div className="mt-3 flex justify-end"><Button size="sm" variant="outline" disabled={!branchForm.name.trim() || !branchForm.code.trim() || createBranch.isPending} onClick={() => createBranch.mutate()}><Plus size={14} aria-hidden /> Create branch</Button></div>
          </div>
        </div>

        <div className="rounded-lg border border-line bg-card p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-2"><div className="flex items-center gap-2"><Users size={17} className="text-primary" aria-hidden /><h2 className="text-sm font-semibold text-foreground">Staff and access</h2></div><span className="text-xs text-muted">{staff.length} users</span></div>
          <div className="max-h-64 space-y-2 overflow-y-auto">
            {staff.map((person) => <div key={person.id} className="flex items-center justify-between gap-3 rounded-md border border-line px-3 py-2"><div className="min-w-0"><p className="truncate text-sm font-medium text-foreground">{person.name}</p><p className="truncate text-xs text-muted">{person.email} · {person.branchName ?? "Unassigned branch"}</p></div><div className="flex shrink-0 items-center gap-2"><StatusBadge status={person.role} /><Button size="sm" variant="ghost" disabled={!person.active || updateStaff.isPending} onClick={() => updateStaff.mutate({ userId: person.id, active: false })}>Deactivate</Button></div></div>)}
            {!staff.length ? <p className="text-sm text-muted">No staff memberships have been assigned.</p> : null}
          </div>
          <div className="mt-4 border-t border-line pt-4">
            <h3 className="mb-2 text-xs font-semibold text-muted">ASSIGN EXISTING POS USER</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="User ID"><Input value={staffForm.userId} onChange={(event) => setStaffForm({ ...staffForm, userId: event.target.value })} placeholder="Existing account ID" /></Field>
              <Field label="Branch">
                <select value={staffForm.branchId} onChange={(event) => setStaffForm({ ...staffForm, branchId: event.target.value })} className="h-10 w-full rounded-md border border-line bg-background px-3 text-sm text-foreground">
                  <option value="">Select branch</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                </select>
              </Field>
              <Field label="Tenant role">
                <select value={staffForm.role} onChange={(event) => setStaffForm({ ...staffForm, role: event.target.value })} className="h-10 w-full rounded-md border border-line bg-background px-3 text-sm text-foreground">
                  <option value="STAFF">Staff</option><option value="MANAGER">Manager</option><option value="CASHIER">Cashier</option><option value="WAITER">Waiter</option><option value="KITCHEN">Kitchen</option><option value="INVENTORY">Inventory</option>
                </select>
              </Field>
            </div>
            <div className="mt-3 flex justify-end"><Button size="sm" variant="outline" disabled={!staffForm.userId.trim() || !staffForm.branchId || addStaff.isPending} onClick={() => addStaff.mutate()}><CircleUserRound size={14} aria-hidden /> Assign staff</Button></div>
          </div>
        </div>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <div className="rounded-lg border border-line bg-card p-4 sm:p-5">
          <div className="mb-4 flex items-center gap-2"><ShieldCheck size={17} className="text-primary" aria-hidden /><h2 className="text-sm font-semibold text-foreground">Tenant administrators</h2></div>
          <div className="space-y-2">
            {admins.map((person) => <div key={person.id} className="flex items-center justify-between gap-3 rounded-md border border-line px-3 py-2"><div><p className="text-sm font-medium text-foreground">{person.name}</p><p className="text-xs text-muted">{person.email}</p></div><StatusBadge status={person.role} /></div>)}
            {!admins.length ? <p className="text-sm text-muted">No tenant admins assigned.</p> : null}
          </div>
          <div className="mt-4 border-t border-line pt-4">
            <h3 className="mb-2 text-xs font-semibold text-muted">ADD TENANT ADMIN</h3>
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_10rem_auto] sm:items-end">
              <Field label="Existing user ID"><Input value={adminForm.userId} onChange={(event) => setAdminForm({ ...adminForm, userId: event.target.value })} placeholder="Existing account ID" /></Field>
              <Field label="Role"><select value={adminForm.role} onChange={(event) => setAdminForm({ ...adminForm, role: event.target.value })} className="h-10 w-full rounded-md border border-line bg-background px-3 text-sm text-foreground"><option value="ADMIN">Admin</option><option value="MANAGER">Manager</option><option value="STAFF">Staff</option></select></Field>
              <Button size="sm" variant="outline" disabled={!adminForm.userId.trim() || addAdmin.isPending} onClick={() => addAdmin.mutate()}><Plus size={14} aria-hidden /> Add</Button>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-line bg-card p-4 sm:p-5">
          <div className="mb-4 flex items-center gap-2"><HardDrive size={17} className="text-primary" aria-hidden /><h2 className="text-sm font-semibold text-foreground">POS devices</h2></div>
          <div className="space-y-2">
            {devices.map((device) => <div key={device.id} className="flex items-center justify-between gap-3 rounded-md border border-line px-3 py-2"><div><p className="text-sm font-medium text-foreground">{device.label ?? device.deviceId}</p><p className="text-xs text-muted">{device.deviceId} · {device.lastSeenAt ? new Date(device.lastSeenAt).toLocaleString() : "Never connected"}</p></div><div className="flex items-center gap-2"><StatusBadge status={device.active ? "ACTIVE" : "INACTIVE"} />{device.active ? <Button size="sm" variant="ghost" disabled={deactivateDevice.isPending} onClick={() => deactivateDevice.mutate(device.id)}>Disable</Button> : null}</div></div>)}
            {!devices.length ? <p className="text-sm text-muted">No terminals registered.</p> : null}
          </div>
          <div className="mt-4 border-t border-line pt-4">
            <h3 className="mb-2 text-xs font-semibold text-muted">REGISTER POS DEVICE</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="Device ID"><Input value={deviceForm.deviceId} onChange={(event) => setDeviceForm({ ...deviceForm, deviceId: event.target.value })} placeholder="POS-TABLET-01" /></Field>
              <Field label="Device label"><Input value={deviceForm.label} onChange={(event) => setDeviceForm({ ...deviceForm, label: event.target.value })} placeholder="Front counter tablet" /></Field>
            </div>
            <div className="mt-3 flex justify-end"><Button size="sm" variant="outline" disabled={!deviceForm.deviceId.trim() || registerDevice.isPending} onClick={() => registerDevice.mutate()}><Plus size={14} aria-hidden /> Register device</Button></div>
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-line bg-surface p-4"><p className="text-xs leading-5 text-muted">This workspace is scoped to {tenant.name}. Staff and devices are managed for linked branches only. Subscription changes, global feature releases and tenant suspensions remain controlled by the POS provider.</p></section>
    </div>
  );
}
