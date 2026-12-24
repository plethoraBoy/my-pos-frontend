"use client";

import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, Badge, Button, type DataTableColumn } from "@restaurant-pos/ui";
import { LocalizedDataTable as DataTable } from "@/components/common/LocalizedDataTable";
import { useTranslations } from "next-intl";
import api from "@/lib/api";
import { useDateTime, useTime } from "@/lib/format";
import { findOpenAttendance, shiftDurationParts } from "@/lib/staff/attendance";
import type { AttendanceRecord } from "@/lib/staff/types";

interface Props {
  userId: string | undefined;
  userName?: string;
  records: AttendanceRecord[];
}

export default function AttendancePanel({ userId, userName, records }: Props) {
  const t = useTranslations();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const formatDateTime = useDateTime();
  const formatTime = useTime();
  const queryClient = useQueryClient();
  const openShift = userId ? findOpenAttendance(records, userId) : undefined;
  const mine = records.filter((record) => record.userId === userId).slice(0, 5);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["attendance"] });

  const clockIn = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error("Missing current user");
      return (await api.post<AttendanceRecord>("/users/attendance/clock-in", { userId })).data;
    },
    onSuccess: invalidate,
  });

  const clockOut = useMutation({
    mutationFn: async (attendanceId: string) =>
      (await api.post<AttendanceRecord>(`/users/attendance/${attendanceId}/clock-out`)).data,
    onSuccess: invalidate,
  });

  const pending = clockIn.isPending || clockOut.isPending;

  return (
    <section className="overflow-hidden rounded-lg border border-line bg-card">
      <div className="grid lg:grid-cols-[minmax(13rem,0.72fr)_minmax(0,1.28fr)]">
        <aside className="flex min-h-64 flex-col justify-between bg-[var(--deck-ink)] p-5 text-white">
          <div>
            <p className="text-[11px] font-semibold text-white/65">SHIFT CHECK-IN</p>
            <p className="mt-7 text-4xl font-semibold tracking-tight tabular-nums">
              {formatTime(now)}
            </p>
            <p className="mt-1 text-xs text-white/70">{formatDateTime(now)}</p>
          </div>
          <div className="mt-8 border-t border-white/15 pt-4">
            <p className="text-[11px] text-white/65">SIGNED-IN EMPLOYEE</p>
            <p className="mt-1 truncate text-base font-semibold">{userName ?? t("staff.attendance.notSignedIn")}</p>
            <p className="mt-1 text-xs text-white/65">
              {openShift ? t("staff.attendance.onShift") : "Ready to start a shift"}
            </p>
          </div>
        </aside>

        <div className="min-w-0 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">My attendance</h2>
              <p className="mt-1 text-xs text-muted">Clock in or out using your signed-in staff account.</p>
            </div>
            {openShift ? (
              <Badge tone="success">{t("staff.attendance.onShift")}</Badge>
            ) : (
              <span className="rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-medium text-muted">Off shift</span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="min-w-0">
              {openShift ? (
                <>
                  <p className="text-sm font-medium text-foreground">
                    {t("staff.attendance.clockedIn", { time: formatTime(openShift.clockIn) })}
                  </p>
                  <p className="mt-1 text-xs text-muted">Your current shift is in progress.</p>
                </>
              ) : (
                <>
                  <p className="text-sm font-medium text-foreground">You are not clocked in.</p>
                  <p className="mt-1 text-xs text-muted">Start your shift when you are ready.</p>
                </>
              )}
            </div>
            {userId && openShift ? (
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => clockOut.mutate(openShift.id)}
              >
                {t("staff.fields.clockOut")}
              </Button>
            ) : userId ? (
              <Button type="button" disabled={pending} onClick={() => clockIn.mutate()}>
                {t("staff.fields.clockIn")}
              </Button>
            ) : null}
          </div>

          {(clockIn.isError || clockOut.isError) && (
            <Alert role="alert" tone="danger" title={t("staff.attendance.error")} className="mb-3 px-3 py-2" />
          )}

          {mine.length > 0 ? (
            <div className="border-t border-line pt-3">
              <p className="mb-2 text-xs font-semibold text-muted">RECENT SHIFTS</p>
              <DataTable<AttendanceRecord>
                data={mine}
                columns={
                  [
                    {
                      id: "date",
                      header: t("common.labels.date"),
                      cell: (record) => (
                        <span className="tabular-nums">{formatDateTime(record.clockIn)}</span>
                      ),
                      value: (record) => record.clockIn,
                      sortable: true,
                    },
                    {
                      id: "shift",
                      header: t("staff.fields.shift"),
                      cell: (record) => (
                        <span className="tabular-nums">
                          {t(
                            "staff.attendance.duration",
                            shiftDurationParts(record.clockIn, record.clockOut)
                          )}
                        </span>
                      ),
                      align: "right",
                    },
                  ] satisfies DataTableColumn<AttendanceRecord>[]
                }
                getRowId={(record) => record.id}
                ariaLabel={t("staff.sections.attendance")}
                emptyLabel={t("common.states.empty")}
                search={false}
              />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
