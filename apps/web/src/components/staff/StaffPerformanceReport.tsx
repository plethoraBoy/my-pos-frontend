"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { type DataTableColumn } from "@restaurant-pos/ui";
import { LocalizedDataTable as DataTable } from "@/components/common/LocalizedDataTable";
import api from "@/lib/api";
import { queryKeys, queryOptionsFor } from "@/lib/query/keys";
import { splitDurationMinutes } from "@/lib/staff/attendance";
import { summarizeStaffPerformance, type StaffMemberSummary } from "@/lib/staff/performance";
import type { AttendanceRecord, StaffUserRecord } from "@/lib/staff/types";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/PageStates";
import { SectionHeading } from "@/components/layout/PagePrimitives";
import { useAuthStore } from "@/store/authStore";

export default function StaffPerformanceReport() {
  const t = useTranslations();
  const branchId = useAuthStore((state) => state.user?.branchId);

  const staffQuery = useQuery({
    queryKey: queryKeys.reports.staff({ branchId }),
    queryFn: async () =>
      (await api.get<StaffUserRecord[]>("/reports/staff", { params: { branchId } })).data,
    ...queryOptionsFor("reports"),
  });

  const attendanceQuery = useQuery({
    queryKey: ["attendance"],
    queryFn: async () => (await api.get<AttendanceRecord[]>("/users/attendance")).data,
  });

  if (staffQuery.isLoading || attendanceQuery.isLoading) {
    return <LoadingState label={t("common.states.loading")} />;
  }

  if (staffQuery.isError || attendanceQuery.isError) {
    return <ErrorState label={t("common.states.error")} />;
  }

  const summary = summarizeStaffPerformance(staffQuery.data ?? [], attendanceQuery.data ?? []);

  return (
    <section className="space-y-3">
      <SectionHeading title={t("staff.sections.performance")} />

      {summary.total === 0 && <EmptyState label={t("common.states.empty")} />}

      {summary.total > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <div className="stat-card">
              <div className="eyebrow">{t("staff.performance.totalStaff")}</div>
              <div className="metric-value">{summary.total}</div>
            </div>
            <div className="stat-card">
              <div className="eyebrow">{t("staff.performance.activeStaff")}</div>
              <div className="metric-value">{summary.active}</div>
            </div>
            <div className="stat-card">
              <div className="eyebrow">{t("staff.performance.roles")}</div>
              <div className="mt-2 text-sm text-foreground">
                {summary.roles.map((role) => `${role.role}: ${role.count}`).join(", ")}
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-body">
              <DataTable<StaffMemberSummary>
                data={summary.members}
                columns={
                  [
                    {
                      id: "member",
                      header: t("staff.performance.member"),
                      cell: (member) => <span className="font-medium">{member.name}</span>,
                      value: (member) => member.name,
                      sortable: true,
                    },
                    {
                      id: "role",
                      header: t("common.labels.role"),
                      cell: (member) => member.role,
                      value: (member) => member.role,
                      sortable: true,
                    },
                    {
                      id: "shifts",
                      header: t("staff.performance.shifts"),
                      cell: (member) => (
                        <span className="tabular-nums">{member.sessions}</span>
                      ),
                      value: (member) => member.sessions,
                      sortable: true,
                      align: "right",
                    },
                    {
                      id: "hours",
                      header: t("staff.performance.hoursLogged"),
                      cell: (member) => (
                        <span className="tabular-nums">
                          {t("staff.attendance.duration", splitDurationMinutes(member.minutes))}
                        </span>
                      ),
                      value: (member) => member.minutes,
                      sortable: true,
                      align: "right",
                    },
                  ] satisfies DataTableColumn<StaffMemberSummary>[]
                }
                getRowId={(member) => member.id}
                ariaLabel={t("staff.sections.performance")}
                emptyLabel={t("common.states.empty")}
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
            </div>
          </div>
        </>
      )}
    </section>
  );
}
