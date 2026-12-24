"use client";

import { useState } from "react";
import axios from "axios";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Pencil, Plus, Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  type DataTableColumn,
  useToast,
} from "@restaurant-pos/ui";
import { ConfirmationDialog } from "@/components/common/ConfirmationDialog";
import { LocalizedDataTable as DataTable } from "@/components/common/LocalizedDataTable";
import {
  DeckEmpty,
  DeckHead,
  DeckMetric,
  DeckPanel,
  DeckStatus,
  DeckTimeline,
} from "@/components/deck";
import api from "@/lib/api";
import { useDateTime, useMoney } from "@/lib/format";
import AttendancePanel from "@/components/staff/AttendancePanel";
import StaffPerformanceReport from "@/components/staff/StaffPerformanceReport";
import { DialogActions } from "@/components/common/DialogActions";
import { ErrorState, LoadingState } from "@/components/common/PageStates";
import { findOpenAttendance } from "@/lib/staff/attendance";
import type { AttendanceRecord, BranchRecord, RoleRecord, StaffUserRecord } from "@/lib/staff/types";
import { useAuthStore } from "@/store/authStore";
import { usePermissions } from "@/hooks/usePermissions";
import { useApiErrorMessage } from "@/hooks/useApiErrorMessage";

function parseMonthlySalary(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return 0;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export default function StaffPage() {
  const t = useTranslations();
  const money = useMoney();
  const dateTime = useDateTime();
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((state) => state.user);
  const currentUserId = currentUser?.id;
  const { can, isSuperAdmin } = usePermissions();
  const { toast } = useToast();
  const apiError = useApiErrorMessage();
  const [show, setShow] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<StaffUserRecord | null>(null);
  const [editing, setEditing] = useState<StaffUserRecord | null>(null);
  const [inspect, setInspect] = useState<StaffUserRecord | null>(null);
  const [roleFilter, setRoleFilter] = useState("all");
  const [passwordError, setPasswordError] = useState("");
  const [salaryError, setSalaryError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [form, setForm] = useState({
    name: "",
    username: "",
    email: "",
    password: "",
    monthlySalary: "",
    roleId: "",
    branchId: "",
  });

  const usersQuery = useQuery({
    queryKey: ["users"],
    queryFn: async () => (await api.get<StaffUserRecord[]>("/users")).data,
  });
  const { data: roles } = useQuery({
    queryKey: ["roles"],
    queryFn: async () => (await api.get<RoleRecord[]>("/users/roles")).data,
  });
  const { data: branches } = useQuery({
    queryKey: ["branches"],
    queryFn: async () => (await api.get<BranchRecord[]>("/branches")).data,
  });
  const { data: attendance } = useQuery({
    queryKey: ["attendance"],
    queryFn: async () => (await api.get<AttendanceRecord[]>("/users/attendance")).data,
  });

  const save = useMutation({
    mutationFn: async () => {
      const credentials = {
        ...form,
        monthlySalary: parseMonthlySalary(form.monthlySalary) ?? 0,
        username: form.username.trim().toLowerCase() || null,
        email: form.email.trim().toLowerCase(),
      };
      const payload = editing
        ? { ...credentials, password: form.password || undefined }
        : credentials;
      return editing
        ? (await api.put<StaffUserRecord>(`/users/${editing.id}`, payload)).data
        : (await api.post<StaffUserRecord>("/users", payload)).data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      toast({ title: t("common.states.success"), tone: "success" });
      setPasswordError("");
      setSalaryError("");
      setSaveError("");
      setShow(false);
      setEditing(null);
    },
    onError: (error) => {
      const message = axios.isAxiosError(error)
        ? (error.response?.data as { message?: unknown } | undefined)?.message
        : undefined;
      const text =
        typeof message === "string" && message.startsWith("validation.")
          ? t(message)
          : apiError(error);
      setSaveError(text);
      toast({ title: text, tone: "error" });
    },
  });

  const remove = useMutation({
    mutationFn: async (user: StaffUserRecord) => {
      await api.delete(`/users/${user.id}`);
    },
    onSuccess: async (_data, user) => {
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      toast({ title: t("common.states.success"), tone: "success" });
      setPendingDelete(null);
      setInspect((current) => (current?.id === user.id ? null : current));
    },
    onError: (error) => toast({ title: apiError(error), tone: "error" }),
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: "",
      username: "",
      email: "",
      password: "",
      monthlySalary: "",
      roleId: "",
      branchId: "",
    });
    setPasswordError("");
    setSalaryError("");
    setSaveError("");
    setShow(true);
  };

  const openEdit = (user: StaffUserRecord) => {
    setEditing(user);
    setForm({
      name: user.name,
      username: user.username ?? "",
      email: user.email,
      password: "",
      monthlySalary:
        user.monthlySalary === null || user.monthlySalary === undefined
          ? ""
          : String(user.monthlySalary),
      roleId: user.roleId ?? user.role?.id ?? "",
      branchId: user.branchId ?? user.branch?.id ?? "",
    });
    setPasswordError("");
    setSalaryError("");
    setSaveError("");
    setShow(true);
  };

  const attendanceRecords = attendance ?? [];
  const users = usersQuery.data ?? [];
  const rosterRows = roleFilter === "all"
    ? users
    : users.filter((user) => (user.role?.id ?? user.roleId) === roleFilter);
  const onShiftCount = users.filter((user) => findOpenAttendance(attendanceRecords, user.id)).length;

  return (
    <div className="deck-wrap">
      <DeckHead
        eyebrow="Roster workspace"
        title={t("staff.title")}
        actions={
          can("staff.create") ? (
            <button type="button" onClick={openCreate} className="btn-primary">
              <Plus size={16} aria-hidden="true" /> {t("staff.addMember")}
            </button>
          ) : null
        }
      />

      <div className="deck-grid mb-3">
        <DeckPanel className="deck-span-12" eyebrow="Shift board" title={t("staff.fields.attendance")}>
          <div className="mb-3 grid gap-2 sm:grid-cols-3">
            <DeckMetric label={t("staff.performance.member")} value={users.length} />
            <DeckMetric label={t("common.labels.role")} value={roles?.length ?? 0} />
            <DeckMetric label={t("staff.attendance.onShift")} value={onShiftCount} />
          </div>
          <AttendancePanel userId={currentUserId} userName={currentUser?.name} records={attendanceRecords} />
        </DeckPanel>
      </div>

      <div className="deck-grid">
        <DeckPanel className="deck-span-3" eyebrow="Roster" title={t("common.labels.role")}>
          <div className="flex flex-col">
            <button
              type="button"
              aria-pressed={roleFilter === "all"}
              onClick={() => setRoleFilter("all")}
              className="flex items-center justify-between gap-2 border-b border-line py-2 text-left text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--deck-accent)]"
            >
              <span>{t("pos.all")}</span>
              <span className="tabular-nums text-muted">{users.length}</span>
            </button>
            {(roles ?? []).map((role) => (
              <button
                key={role.id}
                type="button"
                aria-pressed={roleFilter === role.id}
                onClick={() => setRoleFilter(role.id)}
                className="flex items-center justify-between gap-2 border-b border-line py-2 text-left text-xs font-medium last:border-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--deck-accent)]"
              >
                <span className="min-w-0 truncate">{role.name}</span>
                <span className="tabular-nums text-muted">
                  {users.filter((user) => (user.role?.id ?? user.roleId) === role.id).length}
                </span>
              </button>
            ))}
          </div>
        </DeckPanel>

        <DeckPanel
          className="deck-span-6"
          eyebrow="People"
          title={t("staff.performance.member")}
          actions={<span className="text-xs text-muted tabular-nums">{rosterRows.length}</span>}
          flush
        >
          {usersQuery.isLoading ? <LoadingState label={t("common.states.loading")} /> : null}
          {usersQuery.isError ? <ErrorState label={t("common.states.error")} /> : null}
          {!usersQuery.isLoading && !usersQuery.isError ? (
            <DataTable<StaffUserRecord>
              data={rosterRows}
              columns={
                [
                  {
                    id: "name",
                    header: t("common.labels.name"),
                    cell: (user) => (
                      <button
                        type="button"
                        onClick={() => setInspect(user)}
                        aria-label={`${t("common.actions.viewAll")} ${user.name}`}
                        className="block max-w-full text-left hover:text-[var(--deck-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--deck-accent)]"
                      >
                        <div className="truncate font-medium">{user.name}</div>
                        <div className="muted text-xs">
                          {user.username ? `@${user.username}` : user.email}
                        </div>
                        {user.monthlySalary === null || user.monthlySalary === undefined ? null : (
                          <div className="muted text-xs tabular-nums">
                            {t("common.labels.monthlySalary")}: {money(Number(user.monthlySalary))}
                          </div>
                        )}
                      </button>
                    ),
                    value: (user) => `${user.name} ${user.username ?? ""} ${user.email}`,
                    sortable: true,
                  },
                  {
                    id: "role",
                    header: t("common.labels.role"),
                    cell: (user) => user.role?.name ?? "",
                    value: (user) => user.role?.name ?? "",
                    sortable: true,
                  },
                  {
                    id: "branch",
                    header: t("common.labels.branch"),
                    cell: (user) => user.branch?.name || t("common.labels.allBranches"),
                    value: (user) => user.branch?.name ?? "",
                    sortable: true,
                  },
                  {
                    id: "status",
                    header: t("common.labels.status"),
                    cell: (user) => (
                      <DeckStatus tone={user.active ? "active" : "cancelled"}>
                        {user.active ? t("common.labels.active") : t("common.labels.inactive")}
                      </DeckStatus>
                    ),
                    value: (user) =>
                      user.active ? t("common.labels.active") : t("common.labels.inactive"),
                  },
                  {
                    id: "attendance",
                    header: t("staff.fields.attendance"),
                    cell: (user) => {
                      const onShift = Boolean(findOpenAttendance(attendanceRecords, user.id));
                      return (
                        <DeckStatus tone={onShift ? "ready" : "neutral"}>
                          {onShift
                            ? t("staff.attendance.onShift")
                            : t("staff.attendance.offShift")}
                        </DeckStatus>
                      );
                    },
                    value: (user) =>
                      findOpenAttendance(attendanceRecords, user.id) ? "on" : "off",
                  },
                  ...(can("staff.update") || can("staff.delete")
                    ? ([
                        {
                          id: "actions",
                          header: t("staff.fields.actions"),
                          cell: (user: StaffUserRecord) => (
                            <div className="flex flex-wrap justify-end gap-2">
                              {can("staff.update") ? (
                                <button
                                  type="button"
                                  className="btn-ghost px-2 py-1 text-xs"
                                  onClick={() => openEdit(user)}
                                  aria-label={`${t("common.actions.edit")} ${user.name}`}
                                >
                                  <Pencil size={14} aria-hidden /> {t("common.actions.edit")}
                                </button>
                              ) : null}
                              {can("staff.delete") && user.id !== currentUserId ? (
                                <button
                                  type="button"
                                  className="btn-danger px-2 py-1 text-xs"
                                  onClick={() => setPendingDelete(user)}
                                  aria-label={`${t("common.actions.delete")} ${user.name}`}
                                >
                                  <Trash2 size={14} aria-hidden /> {t("common.actions.delete")}
                                </button>
                              ) : null}
                            </div>
                          ),
                          align: "right" as const,
                        },
                      ] satisfies DataTableColumn<StaffUserRecord>[])
                    : []),
                ] satisfies DataTableColumn<StaffUserRecord>[]
              }
              getRowId={(user) => user.id}
              ariaLabel={t("staff.performance.member")}
              emptyLabel={t("common.states.empty")}
              filters={[
                {
                  id: "role",
                  label: t("common.labels.role"),
                  options: (roles ?? []).map((role) => ({ label: role.name, value: role.id })),
                  getValue: (user) => user.role?.id ?? user.roleId ?? "",
                },
                {
                  id: "status",
                  label: t("common.labels.status"),
                  options: [
                    { label: t("common.labels.active"), value: "active" },
                    { label: t("common.labels.inactive"), value: "inactive" },
                  ],
                  getValue: (user) => (user.active ? "active" : "inactive"),
                },
                {
                  id: "attendance",
                  label: t("staff.fields.attendance"),
                  options: [
                    { label: t("staff.attendance.onShift"), value: "on" },
                    { label: t("staff.attendance.offShift"), value: "off" },
                  ],
                  getValue: (user) => (findOpenAttendance(attendanceRecords, user.id) ? "on" : "off"),
                },
              ]}
              labels={{
                search: t("common.actions.search"),
                searchPlaceholder: t("pos.searchPlaceholder"),
                all: t("pos.all"),
                rowsPerPage: t("reports.fields.pageSize"),
                showing: (from, to, total) => `${from}–${to} ${t("reports.labels.of")} ${total}`,
                previousPage: t("common.actions.back"),
                nextPage: t("common.actions.next"),
              }}
            />
          ) : null}
        </DeckPanel>

        <DeckPanel
          className="deck-span-3"
          eyebrow="Inspector"
          title={inspect?.name ?? t("common.states.empty")}
        >
          {inspect ? (
            <div className="space-y-3 text-xs">
              <dl className="space-y-2">
                <div>
                  <dt className="deck-metric__label">{t("common.labels.role")}</dt>
                  <dd className="break-words font-medium">{inspect.role?.name ?? "—"}</dd>
                </div>
                <div>
                  <dt className="deck-metric__label">{t("common.labels.branch")}</dt>
                  <dd className="break-words font-medium">
                    {inspect.branch?.name || t("common.labels.allBranches")}
                  </dd>
                </div>
                <div>
                  <dt className="deck-metric__label">{t("common.labels.status")}</dt>
                  <dd>
                    <DeckStatus tone={inspect.active ? "active" : "cancelled"}>
                      {inspect.active ? t("common.labels.active") : t("common.labels.inactive")}
                    </DeckStatus>
                  </dd>
                </div>
                {inspect.monthlySalary === null || inspect.monthlySalary === undefined ? null : (
                  <div>
                    <dt className="deck-metric__label">{t("common.labels.monthlySalary")}</dt>
                    <dd className="font-medium tabular-nums">{money(Number(inspect.monthlySalary))}</dd>
                  </div>
                )}
              </dl>
              <div>
                <span className="deck-metric__label">{t("staff.fields.attendance")}</span>
                <DeckTimeline
                  items={attendanceRecords
                    .filter((record) => record.userId === inspect.id)
                    .slice(0, 8)
                    .map((record) => ({
                      id: record.id,
                      time: dateTime(record.clockIn),
                      label: dateTime(record.clockIn),
                      detail: record.clockOut
                        ? `${t("staff.attendance.offShift")}: ${dateTime(record.clockOut)}`
                        : t("staff.attendance.onShift"),
                    }))}
                />
              </div>
            </div>
          ) : (
            <DeckEmpty title={t("common.states.empty")} detail={t("staff.performance.member")} />
          )}
        </DeckPanel>
      </div>

      <DeckPanel className="mt-3" eyebrow="Performance" title={t("staff.performance.member")} flush>
        <StaffPerformanceReport />
      </DeckPanel>

      <Dialog open={show} onOpenChange={setShow}>
        <DialogContent closeLabel={t("common.actions.close")}>
          <DialogHeader>
            <DialogTitle>
              {editing ? `${t("common.actions.edit")} ${editing.name}` : t("staff.addMember")}
            </DialogTitle>
          </DialogHeader>
          <label className="block">
            <span className="field-label">{t("common.labels.name")}</span>
            <input
              className="control-input w-full min-w-0"
              placeholder={t("common.labels.name")}
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </label>
          <label className="block">
            <span className="field-label">{t("common.labels.username")}</span>
            <input
              className="control-input w-full min-w-0"
              placeholder="admin"
              autoComplete="username"
              value={form.username}
              onChange={(event) => {
                setSaveError("");
                setForm({ ...form, username: event.target.value });
              }}
            />
            <span className="field-help">{t("staff.usernameHint")}</span>
          </label>
          <label className="block">
            <span className="field-label">{t("common.labels.email")}</span>
            <input
              className="control-input w-full min-w-0"
              type="email"
              placeholder={t("common.labels.email")}
              value={form.email}
              onChange={(event) => {
                setSaveError("");
                setForm({ ...form, email: event.target.value });
              }}
            />
          </label>
          <label className="block">
            <span className="field-label">{t("common.labels.password")}</span>
            <input
              className="control-input w-full min-w-0"
              type="password"
              placeholder={t("common.labels.password")}
              minLength={8}
              autoComplete="new-password"
              value={form.password}
              onChange={(event) => {
                setPasswordError("");
                setForm({ ...form, password: event.target.value });
              }}
            />
            {passwordError ? (
              <span role="alert" className="field-help text-danger">{passwordError}</span>
            ) : null}
          </label>
          <label className="block">
            <span className="field-label">{t("common.labels.monthlySalary")}</span>
            <input
              id="staff-monthly-salary"
              className="control-input w-full min-w-0 tabular-nums"
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              placeholder="0"
              aria-invalid={Boolean(salaryError)}
              value={form.monthlySalary}
              onChange={(event) => {
                setSalaryError("");
                setForm({ ...form, monthlySalary: event.target.value });
              }}
            />
            <span className="field-help">{t("staff.salaryHint")}</span>
            {salaryError ? (
              <span role="alert" className="field-help text-danger">{salaryError}</span>
            ) : null}
          </label>
          <label className="block">
            <span className="field-label">{t("common.labels.role")}</span>
            <select
              className="control-input w-full min-w-0"
              value={form.roleId}
              onChange={(event) => setForm({ ...form, roleId: event.target.value })}
            >
              <option value="">{t("staff.selectRole")}</option>
              {(roles ?? [])
                .filter((role) => isSuperAdmin || !/super\s*admin/i.test(role.name))
                .map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="block">
            <span className="field-label">{t("common.labels.branch")}</span>
            <select
              className="control-input w-full min-w-0"
              value={form.branchId}
              onChange={(event) => setForm({ ...form, branchId: event.target.value })}
            >
              <option value="">{t("common.labels.allBranches")}</option>
              {(branches ?? []).map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </label>
          {saveError ? (
            <div role="alert" className="field-help text-danger">{saveError}</div>
          ) : null}
          <DialogActions
            cancelLabel={t("common.actions.cancel")}
            confirmLabel={t("common.actions.save")}
            onCancel={() => setShow(false)}
            onConfirm={() => {
              const username = form.username.trim().toLowerCase();
              if (username && !/^[a-z0-9._-]{3,30}$/.test(username)) {
                setPasswordError(t("validation.username.invalid"));
                return;
              }
              if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
                setPasswordError(t("validation.email.invalid"));
                return;
              }
              if (!editing && form.password.length < 8) {
                setPasswordError(t("validation.password.min"));
                return;
              }
              if (editing && form.password && form.password.length < 8) {
                setPasswordError(t("validation.password.min"));
                return;
              }
              if (parseMonthlySalary(form.monthlySalary) === null) {
                setSalaryError(t("validation.salary.invalid"));
                return;
              }
              setPasswordError("");
              setSalaryError("");
              setSaveError("");
              save.mutate();
            }}
            disabled={save.isPending}
          />
        </DialogContent>
      </Dialog>

      <ConfirmationDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => { if (!open) setPendingDelete(null); }}
        onConfirm={() => (pendingDelete ? remove.mutateAsync(pendingDelete) : undefined)}
        title={t("staff.confirm.delete", { name: pendingDelete?.name ?? "" })}
        recordName={pendingDelete?.name ?? "—"}
        recordId={pendingDelete?.id ?? "—"}
        module={t("nav.staff")}
        level="critical"
        confirmLabel={t("common.actions.delete")}
        cancelLabel={t("common.actions.cancel")}
        closeLabel={t("common.actions.close")}
        loading={remove.isPending}
      />
    </div>
  );
}
