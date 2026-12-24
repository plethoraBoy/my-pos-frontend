"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type DataTableColumn,
  useToast,
} from "@restaurant-pos/ui";
import { ConfirmationDialog } from "@/components/common/ConfirmationDialog";
import { LocalizedDataTable as DataTable } from "@/components/common/LocalizedDataTable";
import api from "@/lib/api";
import { usePermissions } from "@/hooks/usePermissions";
import { DialogActions } from "@/components/common/DialogActions";
import { ErrorState, LoadingState } from "@/components/common/PageStates";
import PageAccessMatrix from "@/components/admin/PageAccessMatrix";
import { useApiErrorMessage } from "@/hooks/useApiErrorMessage";
import { PageHeader } from "@/components/layout/PagePrimitives";

interface PermissionRecord {
  id: string;
  key: string;
  label: string;
}

interface RolePermissionRecord {
  permission: PermissionRecord;
}

interface RoleRecord {
  id: string;
  name: string;
  description: string | null;
  rolePerms: RolePermissionRecord[];
}

function humanize(key: string) {
  return key
    .split(".")
    .map((part) => part.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()))
    .join(" · ");
}

export default function AdminPage() {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const tPos = useTranslations("pos");
  const tReports = useTranslations("reports");
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const { toast } = useToast();
  const apiError = useApiErrorMessage();
  const [show, setShow] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<RoleRecord | null>(null);
  const [editing, setEditing] = useState<RoleRecord | null>(null);
  const [form, setForm] = useState({ name: "", description: "" });
  const [selected, setSelected] = useState<string[]>([]);
  // The permission-management nav entry points at /admin#permissions.
  const [tab, setTab] = useState("roles");
  useEffect(() => {
    if (typeof window === "undefined" || window.location.hash !== "#permissions") return;
    const frame = requestAnimationFrame(() => setTab("page-access"));
    return () => cancelAnimationFrame(frame);
  }, []);

  const rolesQuery = useQuery({
    queryKey: ["admin", "roles"],
    queryFn: async () => (await api.get<RoleRecord[]>("/roles")).data,
  });
  const permissionsQuery = useQuery({
    queryKey: ["admin", "permissions"],
    queryFn: async () => (await api.get<PermissionRecord[]>("/permissions")).data,
  });

  const roles = useMemo(
    () => (rolesQuery.data ?? []).map((role) => ({ ...role, rolePerms: role.rolePerms ?? [] })),
    [rolesQuery.data],
  );
  const permissions = useMemo(() => permissionsQuery.data ?? [], [permissionsQuery.data]);

  const groupedPermissions = useMemo(() => {
    const groups = new Map<string, PermissionRecord[]>();
    for (const permission of permissions) {
      const group = permission.key.split(".")[0] ?? "other";
      groups.set(group, [...(groups.get(group) ?? []), permission]);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [permissions]);

  const save = useMutation({
    mutationFn: async () => {
      const payload = { name: form.name.trim(), description: form.description.trim() };
      const role = editing
        ? (await api.put<RoleRecord>(`/roles/${editing.id}`, payload)).data
        : (await api.post<RoleRecord>("/roles", payload)).data;
      await api.put(`/roles/${role.id}/permissions`, { permissionKeys: selected });
      return role;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "roles"] }),
        queryClient.invalidateQueries({ queryKey: ["roles"] }),
      ]);
      toast({ title: tCommon("states.success"), tone: "success" });
      setShow(false);
      setEditing(null);
    },
    onError: (error) => toast({ title: apiError(error), tone: "error" }),
  });

  const remove = useMutation({
    mutationFn: async (role: RoleRecord) => {
      await api.delete(`/roles/${role.id}`);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "roles"] });
      toast({ title: tCommon("states.success"), tone: "success" });
      setPendingDelete(null);
    },
    onError: (error) => toast({ title: apiError(error), tone: "error" }),
  });

  const openCreate = () => {
    setEditing(null);
    setForm({ name: "", description: "" });
    setSelected([]);
    setShow(true);
  };

  const openEdit = (role: RoleRecord) => {
    setEditing(role);
    setForm({ name: role.name, description: role.description ?? "" });
    setSelected(role.rolePerms.map((entry) => entry.permission.key));
    setShow(true);
  };

  const togglePermission = (key: string) => {
    setSelected((current) =>
      current.includes(key) ? current.filter((value) => value !== key) : [...current, key],
    );
  };

  return (
    <div className="mx-auto w-full max-w-[var(--layout-content-max-width)] space-y-5">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={can("roles.create") ? (
          <button type="button" onClick={openCreate} className="btn-primary">
            <Plus size={16} aria-hidden="true" /> {t("addRole")}
          </button>
        ) : undefined}
      />

      <Tabs value={tab} onValueChange={setTab} className="gap-4">
        <TabsList label={t("tabs.roles")} className="w-fit max-w-full">
          <TabsTrigger value="roles">{t("tabs.roles")}</TabsTrigger>
          <TabsTrigger value="page-access">{t("tabs.pageAccess")}</TabsTrigger>
        </TabsList>
        <TabsContent value="roles" className="space-y-5">
          <section className="panel">
        <div className="panel-header">
          <h2 className="section-title flex items-center gap-2">
            <ShieldCheck size={16} aria-hidden /> {t("roles.title")}
          </h2>
          <span className="text-xs text-muted tabular-nums">{roles.length}</span>
        </div>
        <div className="panel-body space-y-3">
          {rolesQuery.isLoading ? <LoadingState label={t("states.loading")} /> : null}
          {rolesQuery.isError ? <ErrorState label={t("states.error")} /> : null}
          {!rolesQuery.isLoading && !rolesQuery.isError ? (
            <DataTable<RoleRecord>
              data={roles}
              columns={
                [
                  {
                    id: "name",
                    header: t("fields.name"),
                    cell: (role) => <span className="font-medium">{role.name}</span>,
                    value: (role) => role.name,
                    sortable: true,
                  },
                  {
                    id: "description",
                    header: t("fields.description"),
                    cell: (role) => <span className="muted">{role.description ?? "—"}</span>,
                    value: (role) => role.description ?? "",
                  },
                  {
                    id: "permissions",
                    header: t("fields.permissions"),
                    cell: (role) => (
                      <span className="tabular-nums">{role.rolePerms.length}</span>
                    ),
                    value: (role) => role.rolePerms.length,
                    sortable: true,
                    align: "right",
                  },
                  ...(can("roles.update") || can("roles.delete")
                    ? ([
                        {
                          id: "actions",
                          header: t("fields.actions"),
                          cell: (role: RoleRecord) => (
                            <div className="flex flex-wrap justify-end gap-2">
                              {can("roles.update") ? (
                                <button
                                  type="button"
                                  className="btn-ghost px-2 py-1 text-xs"
                                  onClick={() => openEdit(role)}
                                  aria-label={`${t("actions.edit")} ${role.name}`}
                                >
                                  <Pencil size={14} aria-hidden /> {t("actions.edit")}
                                </button>
                              ) : null}
                              {can("roles.delete") ? (
                                <button
                                  type="button"
                                  className="btn-danger px-2 py-1 text-xs"
                                  onClick={() => setPendingDelete(role)}
                                  aria-label={`${t("actions.delete")} ${role.name}`}
                                >
                                  <Trash2 size={14} aria-hidden /> {t("actions.delete")}
                                </button>
                              ) : null}
                            </div>
                          ),
                          align: "right" as const,
                        },
                      ] satisfies DataTableColumn<RoleRecord>[])
                    : []),
                ] satisfies DataTableColumn<RoleRecord>[]
              }
              getRowId={(role) => role.id}
              ariaLabel={t("roles.title")}
              emptyLabel={t("states.empty")}
              labels={{
                search: tCommon("actions.search"),
                searchPlaceholder: tPos("searchPlaceholder"),
                all: tPos("all"),
                rowsPerPage: tReports("fields.pageSize"),
                showing: (from, to, total) => `${from}–${to} ${tReports("labels.of")} ${total}`,
                previousPage: tCommon("actions.back"),
                nextPage: tCommon("actions.next"),
              }}
            />
          ) : null}
        </div>
      </section>

      <Dialog open={show} onOpenChange={setShow}>
        <DialogContent closeLabel={t("actions.close")} className="max-h-[var(--layout-modal-max-height-lg)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? t("editRole") : t("addRole")}</DialogTitle>
          </DialogHeader>
          <label className="block">
            <span className="field-label">{t("fields.name")}</span>
            <input
              className="control-input w-full min-w-0 w-full min-w-0"
              value={form.name}
              disabled={Boolean(editing)}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </label>
          <label className="block">
            <span className="field-label">{t("fields.description")}</span>
            <input
              className="control-input w-full min-w-0 w-full min-w-0"
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
            />
          </label>
          <div>
            <span className="field-label">{t("fields.permissions")}</span>
            {permissionsQuery.isLoading ? <LoadingState label={t("states.loading")} /> : null}
            <div className="mt-2 grid max-h-72 gap-3 overflow-y-auto sm:grid-cols-2">
              {groupedPermissions.map(([group, items]) => (
                <fieldset key={group} className="rounded-[var(--radius-md)] border border-line p-3">
                  <legend className="px-1 text-caption font-semibold uppercase text-muted">{group}</legend>
                  <div className="space-y-2">
                    {items.map((permission) => (
                      <label key={permission.id} className="flex items-start gap-2 text-xs">
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={selected.includes(permission.key)}
                          onChange={() => togglePermission(permission.key)}
                        />
                        <span>
                          <span className="block font-medium">{permission.label}</span>
                          <span className="muted block text-caption">{humanize(permission.key)}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>
          </div>
          {save.isError ? <ErrorState label={t("states.saveError")} /> : null}
          <DialogActions
            cancelLabel={t("actions.cancel")}
            confirmLabel={t("actions.save")}
            onCancel={() => setShow(false)}
            onConfirm={() => {
              if (!form.name.trim()) return;
              save.mutate();
            }}
            disabled={save.isPending || !form.name.trim()}
          />
        </DialogContent>
      </Dialog>

      <ConfirmationDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => { if (!open) setPendingDelete(null); }}
        onConfirm={() => (pendingDelete ? remove.mutateAsync(pendingDelete) : undefined)}
        title={t("confirm.delete", { name: pendingDelete?.name ?? "" })}
        description={t("confirm.delete", { name: pendingDelete?.name ?? "" })}
        recordName={pendingDelete?.name ?? "—"}
        recordId={pendingDelete?.id ?? "—"}
        module={t("title")}
        level="critical"
        confirmLabel={t("actions.delete")}
        cancelLabel={t("actions.cancel")}
        closeLabel={t("actions.close")}
        loading={remove.isPending}
      />
        </TabsContent>
        <TabsContent value="page-access">
          <PageAccessMatrix />
        </TabsContent>
      </Tabs>
    </div>
  );
}
