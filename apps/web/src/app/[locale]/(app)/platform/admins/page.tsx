"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ShieldCheck, UserPlus } from "lucide-react";
import { Button, Field, Input } from "@restaurant-pos/ui";
import { Link } from "@/i18n/navigation";
import { StatusBadge } from "@/components/business/StatusBadge";
import { ErrorState, LoadingState } from "@/components/common/PageStates";
import { useApiErrorMessage } from "@/hooks/useApiErrorMessage";
import { usePermissions } from "@/hooks/usePermissions";
import api from "@/lib/api";

interface PlatformAdmin {
  id: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
  lastLoginAt?: string | null;
}

export default function PlatformAdminsPage() {
  const { canAccessPlatform, isPlatformAdmin, isPlatformOwner } = usePermissions();
  const queryClient = useQueryClient();
  const apiError = useApiErrorMessage();
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState("Platform Support Admin");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const adminsQuery = useQuery({
    queryKey: ["platform", "admins"],
    queryFn: async () => (await api.get<PlatformAdmin[]>("/platform/admins")).data,
    enabled: canAccessPlatform,
  });
  const assign = useMutation({
    mutationFn: async () => (await api.post("/platform/admins", { userId: userId.trim(), role })).data,
    onSuccess: async () => {
      setUserId(""); setMessage("Platform role assigned."); setError("");
      await queryClient.invalidateQueries({ queryKey: ["platform", "admins"] });
      await queryClient.invalidateQueries({ queryKey: ["platform", "overview"] });
    },
    onError: (mutationError) => { setMessage(""); setError(apiError(mutationError)); },
  });

  if (!canAccessPlatform) return <div className="rounded-lg border border-line bg-card p-5 text-sm text-muted">Platform access is restricted.</div>;
  if (adminsQuery.isPending) return <LoadingState label="Loading platform administrators…" />;
  if (adminsQuery.isError) return <ErrorState label={apiError(adminsQuery.error)} />;

  return (
    <div className="mx-auto w-full max-w-[var(--layout-content-max-width)] space-y-6">
      <header className="border-b border-line pb-5">
        <Link href="/platform" className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-primary"><ArrowLeft size={14} aria-hidden /> Platform control center</Link>
        <p className="flex items-center gap-2 text-xs font-semibold text-primary"><ShieldCheck size={14} aria-hidden /> PROVIDER SECURITY</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">Platform administrators</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">Assign provider-side roles independently of restaurant membership. Platform roles do not automatically grant access to any restaurant tenant.</p>
      </header>

      {message ? <p role="status" className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-foreground">{message}</p> : null}
      {error ? <p role="alert" className="rounded-md border border-danger/30 bg-danger-bg px-3 py-2 text-sm text-danger">{error}</p> : null}

      {isPlatformAdmin ? (
        <section className="rounded-lg border border-line bg-card p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-foreground">Assign a platform role to an existing user</h2>
          <p className="mt-1 text-xs leading-5 text-muted">Enter an existing user ID. Only a Platform Owner can assign another Platform Owner or Platform Admin; Platform Admins can assign read-only Support Admins.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(12rem,0.65fr)_auto] sm:items-end">
            <Field label="User ID"><Input value={userId} onChange={(event) => setUserId(event.target.value)} placeholder="Existing account ID" /></Field>
            <Field label="Platform role">
              <select value={role} onChange={(event) => setRole(event.target.value)} className="h-10 w-full rounded-md border border-line bg-background px-3 text-sm text-foreground">
                <option value="Platform Support Admin">Platform Support Admin</option>
                {isPlatformOwner ? <><option value="Platform Admin">Platform Admin</option><option value="Platform Owner">Platform Owner</option></> : null}
              </select>
            </Field>
            <Button disabled={!userId.trim() || assign.isPending} onClick={() => assign.mutate()}><UserPlus size={15} aria-hidden /> Assign role</Button>
          </div>
        </section>
      ) : null}

      <section className="overflow-hidden rounded-lg border border-line bg-card">
        <div className="border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold text-foreground">Provider access roster</h2>
          <p className="mt-0.5 text-xs text-muted">{adminsQuery.data?.length ?? 0} platform accounts</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead className="bg-surface text-xs text-muted">
              <tr><th className="px-4 py-3 font-medium">Administrator</th><th className="px-4 py-3 font-medium">Role</th><th className="px-4 py-3 font-medium">Account</th><th className="px-4 py-3 font-medium">Last login</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(adminsQuery.data ?? []).map((admin) => (
                <tr key={admin.id}>
                  <td className="px-4 py-3"><p className="font-medium text-foreground">{admin.name}</p><p className="text-xs text-muted">{admin.email} · {admin.id}</p></td>
                  <td className="px-4 py-3"><StatusBadge status={admin.role} /></td>
                  <td className="px-4 py-3"><StatusBadge status={admin.active ? "ACTIVE" : "INACTIVE"} /></td>
                  <td className="px-4 py-3 text-xs text-muted">{admin.lastLoginAt ? new Date(admin.lastLoginAt).toLocaleString() : "Not recorded"}</td>
                </tr>
              ))}
              {!adminsQuery.data?.length ? <tr><td className="px-4 py-8 text-center text-sm text-muted" colSpan={4}>No platform administrators found.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </section>
      <section className="rounded-lg border border-line bg-surface p-4"><p className="text-xs leading-5 text-muted">Provider roles govern platform-wide tenant, plan and feature configuration. Restaurant Owner and Tenant Admin roles are managed separately in the restaurant workspace and cannot open this provider control plane.</p></section>
    </div>
  );
}
