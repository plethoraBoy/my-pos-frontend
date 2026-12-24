"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { normalizeRoleName } from "@restaurant-pos/shared";
import { ArrowUpRight, Package, TrendingDown, TrendingUp } from "lucide-react";
import { Badge, Button, EmptyState, type DataTableColumn } from "@restaurant-pos/ui";
import { LocalizedDataTable as DataTable } from "@/components/common/LocalizedDataTable";
import { AreaChart, Area, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import CustomSections from "@/components/dashboard/CustomSections";
import { PageHeader } from "@/components/layout/PagePrimitives";
import api from "@/lib/api";
import { queryKeys, queryOptionsFor } from "@/lib/query/keys";
import {
  getStationKey,
  getStatusKey,
  isActiveTicket,
  parseKitchenTickets,
  sortTicketsForKitchen,
} from "@/lib/kitchen/tickets";
import { Link } from "@/i18n/navigation";
import { navigationSections, type NavKey } from "@/config/navigation";
import { usePermissions } from "@/hooks/usePermissions";
import { useMoney, useTime } from "@/lib/format";
import { buildReportQuery, defaultReportRange, previousReportRange } from "@/lib/reports/filters";
import { compareSalesReports, formatComparisonDelta } from "@/lib/reports/summary";
import type {
  BranchOption,
  CategoryOption,
  DashboardReport,
  ReportFilterState,
  SalesReport,
  StaffReportRow,
} from "@/lib/reports/types";
import type { Floor } from "@/lib/tables/types";
import { useAuthStore } from "@/store/authStore";

export default function DashboardPage() {
  const t = useTranslations();
  const locale = useLocale();
  const money = useMoney();
  const formatTime = useTime();
  const user = useAuthStore((state) => state.user);
  const { can, isSuperAdmin } = usePermissions();
  const userBranchId = user?.branchId;
  const normalizedRole = normalizeRoleName(user?.role ?? "");
  const branchLocked =
    Boolean(userBranchId) && !isSuperAdmin && normalizedRole !== "RESTAURANT_OWNER";
  const localizedName = (value: { name?: string | null; nameTa?: string | null } | null | undefined) =>
    locale.startsWith("ta") && value?.nameTa ? value.nameTa : (value?.name ?? "");
  const [filters, setFilters] = useState<ReportFilterState>(() => ({
    ...defaultReportRange(1),
    branchId: userBranchId ?? "",
    categoryId: "",
  }));

  // Branch-bound accounts cannot override their server-enforced scope. Derive
  // the effective filter in render rather than mirroring it into state in an
  // effect, so late auth hydration and role changes stay consistent.
  const effectiveBranchId = branchLocked ? userBranchId ?? "" : filters.branchId;
  const effectiveFilters = useMemo<ReportFilterState>(
    () => ({ ...filters, branchId: effectiveBranchId }),
    [filters, effectiveBranchId],
  );

  const filterParams = useMemo(() => buildReportQuery(effectiveFilters), [effectiveFilters]);
  const previousFilters = useMemo<ReportFilterState>(
    () => ({ ...effectiveFilters, ...previousReportRange(effectiveFilters.from, effectiveFilters.to) }),
    [effectiveFilters]
  );
  const previousParams = useMemo(() => buildReportQuery(previousFilters), [previousFilters]);

  const branches = useQuery({
    queryKey: ["branches"],
    queryFn: async () => (await api.get<BranchOption[]>("/branches")).data,
  });
  const categories = useQuery({
    queryKey: queryKeys.menu.categories(),
    queryFn: async () => (await api.get<CategoryOption[]>("/categories")).data,
    ...queryOptionsFor("menu"),
  });
  const branchOptions = useMemo<BranchOption[]>(() => {
    const list = branches.data ?? [];
    if (!userBranchId || list.some((branch) => branch.id === userBranchId)) return list;
    return [{ id: userBranchId, name: user?.branchName ?? userBranchId }, ...list];
  }, [branches.data, user?.branchName, userBranchId]);

  const dashboard = useQuery({
    queryKey: queryKeys.reports.dashboard(filterParams),
    queryFn: async () => (await api.get<DashboardReport>("/reports/dashboard", { params: filterParams })).data,
    ...queryOptionsFor("reports"),
  });
  const sales = useQuery({
    queryKey: queryKeys.reports.sales(filterParams),
    queryFn: async () => (await api.get<SalesReport>("/reports/sales", { params: filterParams })).data,
    ...queryOptionsFor("reports"),
  });
  const previousSales = useQuery({
    queryKey: queryKeys.reports.sales(previousParams),
    queryFn: async () => (await api.get<SalesReport>("/reports/sales", { params: previousParams })).data,
    ...queryOptionsFor("reports"),
  });

  // Kitchen Order Tickets (KOT) are created per station when an order is placed.
  const kitchenTickets = useQuery({
    queryKey: queryKeys.kitchen.dashboard(effectiveBranchId),
    queryFn: async () =>
      parseKitchenTickets(
        (
          await api.get("/kitchen/tickets", {
            params: { branchId: effectiveBranchId || undefined },
          })
        ).data,
      ),
    refetchInterval: 15_000,
  });
  const activeTickets = useMemo(
    () => sortTicketsForKitchen((kitchenTickets.data ?? []).filter(isActiveTicket)),
    [kitchenTickets.data],
  );

  const comparison = compareSalesReports(sales.data, previousSales.data);
  const comparisonItems = [
    { label: t("reports.comparison.sales"), metric: comparison.sales, asMoney: true },
    { label: t("reports.comparison.orders"), metric: comparison.orders, asMoney: false },
    { label: t("reports.comparison.averageOrder"), metric: comparison.averageOrder, asMoney: true },
  ];

  const moduleCards = useMemo(() => {
    const byId = new Map(
      navigationSections.flatMap((section) => section.items).map((entry) => [entry.id, entry]),
    );
    const definitions: Array<{
      id: string;
      navId: NavKey;
      count?: string | number;
      note?: string;
    }> = [
      { id: "pos", navId: "posTerminal", count: dashboard.data?.totalOrders ?? "-" },
      { id: "orders", navId: "orderManagement", count: dashboard.data?.totalOrders ?? "-", note: t("dashboard.cards.orders") },
      { id: "kitchen", navId: "kitchenDisplaySystem", count: activeTickets.length, note: t("dashboard.cards.pending") },
      { id: "tables", navId: "tableManagement" },
      { id: "menu", navId: "menuEngineering" },
      { id: "inventory", navId: "inventoryDashboard" },
      { id: "customers", navId: "customerCrm" },
      { id: "reports", navId: "salesReports", count: money(dashboard.data?.totalSales ?? 0), note: t("dashboard.cards.grossSales") },
      { id: "branches", navId: "branchOverview", count: branches.data?.length ?? "-" },
      { id: "settings", navId: "applicationSettings" },
    ];

    return definitions
      .map((definition) => {
        const entry = byId.get(definition.navId);
        if (!entry?.to || !can(entry.permission)) return null;
        return {
          id: definition.id,
          href: entry.to,
          label: t(entry.labelKey),
          icon: entry.icon,
          count: definition.count,
          note: definition.note,
        };
      })
      .filter((card): card is NonNullable<typeof card> => card !== null);
  }, [activeTickets.length, branches.data?.length, can, dashboard.data, money, t]);

  const revenueSeries = useMemo(
    () =>
      Object.entries(sales.data?.byDay ?? {})
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([day, value]) => ({ day: day.slice(5), value: Number(value) })),
    [sales.data],
  );

  const channelSeries = useMemo(() => {
    const breakdown = sales.data?.paymentBreakdown;
    const entries: Array<[string, number]> = Array.isArray(breakdown)
      ? breakdown.map((row: { method?: string; total?: number | string }) => [
          String(row.method ?? "UNKNOWN"),
          Number(row.total ?? 0),
        ])
      : Object.entries(breakdown ?? {}).map(([key, value]) => [key, Number(value)]);
    return entries
      .map(([key, value]) => ({ key, value }))
      .sort((a, b) => b.value - a.value);
  }, [sales.data]);

  const tableFloors = useQuery({
    queryKey: ["shell", "dashboard-floors", effectiveBranchId],
    queryFn: async () => (await api.get<Floor[]>("/floors", { params: { branchId: effectiveBranchId || undefined } })).data,
    staleTime: 30_000,
  });
  const tableStats = useMemo(() => {
    const tables = (tableFloors.data ?? []).flatMap((floor) => floor.tables ?? []);
    return {
      total: tables.length,
      occupied: tables.filter((table) => table.status === "OCCUPIED" || table.status === "MERGED").length,
      reserved: tables.filter((table) => table.status === "RESERVED").length,
      cleaning: tables.filter((table) => table.status === "CLEANING").length,
    };
  }, [tableFloors.data]);

  const staffOnShift = useQuery({
    queryKey: ["shell", "dashboard-staff", effectiveBranchId],
    queryFn: async () => (await api.get<StaffReportRow[]>("/reports/staff")).data,
    staleTime: 60_000,
  });

  const datePresets = [
    { id: "today", label: t("dashboard.ranges.today"), days: 1 },
    { id: "7d", label: t("dashboard.ranges.7d"), days: 7 },
    { id: "30d", label: t("dashboard.ranges.30d"), days: 30 },
    { id: "90d", label: t("dashboard.ranges.90d"), days: 90 },
  ];
  const activePreset = datePresets.find(
    (preset) => defaultReportRange(preset.days).from === filters.from && defaultReportRange(preset.days).to === filters.to,
  )?.id;

  const heroDelta = comparison.sales.delta;
  const sparkValues = revenueSeries.map((point) => point.value);

  return (
    <div className="mx-auto w-full max-w-[var(--layout-content-max-width)] space-y-6">
      <PageHeader
        eyebrow={t("dashboard.eyebrow", { defaultValue: "Overview" })}
        title={t("dashboard.title")}
        subtitle={t("dashboard.subtitle")}
        actions={(
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("common.actions.filter")}>
          <div className="inline-flex flex-wrap items-center gap-1 rounded-[16px] border border-[var(--border)] bg-[rgba(255,255,255,0.45)] dark:bg-[var(--surface)] p-1" role="group" aria-label={t("reports.fields.dateRange")}>
            {datePresets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`min-h-9 rounded-full px-3 text-xs font-semibold transition-colors ${
                  activePreset === preset.id
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted hover:text-foreground"
                }`}
                aria-pressed={activePreset === preset.id}
                onClick={() => setFilters({ ...filters, ...defaultReportRange(preset.days) })}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <label className="min-w-[10rem]">
            <span className="sr-only">{t("reports.fields.branch")}</span>
            <select
              className="control-input min-h-11"
              value={effectiveBranchId}
              disabled={branchLocked}
              onChange={(event) => {
                if (branchLocked) return;
                setFilters({ ...filters, branchId: event.target.value });
              }}
            >
              <option value="">{t("common.labels.allBranches")}</option>
              {branchOptions.map((branch) => (
                <option key={branch.id} value={branch.id}>{branch.name}</option>
              ))}
            </select>
          </label>
          <label className="min-w-[10rem]">
            <span className="sr-only">{t("reports.fields.category")}</span>
            <select
              className="control-input min-h-11"
              value={filters.categoryId}
              onChange={(event) => setFilters({ ...filters, categoryId: event.target.value })}
            >
              <option value="">{t("reports.fields.allCategories")}</option>
              {(categories.data ?? []).map((category) => (
                <option key={category.id} value={category.id}>{localizedName(category)}</option>
              ))}
            </select>
          </label>
          <span className="px-1 text-xs text-muted tabular-nums">{filters.from} – {filters.to}</span>
        </div>
        )}
      />

      {dashboard.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-hidden="true">
          {Array.from({ length: 8 }).map((_, index) => (
            <div key={index} className="h-32 rounded-[var(--radius-lg)] border border-line bg-surface animate-pulse motion-reduce:animate-none" />
          ))}
        </div>
      ) : null}

      {dashboard.isError ? (
        <EmptyState
          tone="danger"
          title={t("common.states.error")}
          description={t("dashboard.errorDescription", { defaultValue: "Sales figures could not be loaded for this range." })}
          action={<Button onClick={() => dashboard.refetch()}>{t("common.actions.retry")}</Button>}
        />
      ) : null}

      {dashboard.data ? (
        <>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label={t("dashboard.title")}>
            <article className="rounded-[24px] border border-[var(--border)] bg-[var(--card)] p-5 sm:col-span-2 xl:col-span-2">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-muted">{t("dashboard.cards.grossSales")}</p>
                  <p className="mt-2 text-[36px] font-medium tracking-[-0.01em] text-foreground tabular-nums">{money(dashboard.data.totalSales)}</p>
                </div>
                <DeltaChip delta={heroDelta} />
              </div>
              <div className="mt-4">
                <Sparkline values={sparkValues} />
              </div>
              <p className="mt-3 text-xs text-muted">{t("reports.comparison.previous")}: <span className="tabular-nums text-foreground">{money(comparison.sales.previous)}</span></p>
            </article>

            {[
              { label: t("dashboard.cards.orders"), value: dashboard.data.totalOrders },
              { label: t("dashboard.cards.averageOrder"), value: money(dashboard.data.avgOrderValue) },
              { label: t("dashboard.cards.pending"), value: dashboard.data.pending },
              { label: t("dashboard.cards.completed"), value: dashboard.data.completed },
            ].map((card) => (
              <article key={card.label} className="rounded-[24px] border border-[var(--border)] bg-[var(--card)] p-5">
                <p className="text-sm font-medium text-muted">{card.label}</p>
                <p className="mt-3 text-[28px] font-medium tracking-[-0.01em] text-foreground tabular-nums">{card.value}</p>
              </article>
            ))}
          </section>

          <div className="grid gap-4 xl:grid-cols-3">
            <section className="rounded-[24px] border border-[var(--border)] bg-[var(--card)] p-5 xl:col-span-2" aria-label={t("dashboard.sections.revenue", { defaultValue: "Revenue over time" })}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-[18px] font-medium tracking-[-0.01em] text-foreground">{t("dashboard.sections.revenue", { defaultValue: "Revenue over time" })}</h2>
                  <p className="mt-1 text-sm text-muted">{t("dashboard.revenueNote", { defaultValue: "Daily sales for the selected range" })}</p>
                </div>
                <Badge tone={heroDelta !== null && heroDelta < 0 ? "danger" : "success"}>{formatComparisonDelta(heroDelta ?? 0)}</Badge>
              </div>
              <div className="mt-5 h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={revenueSeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="svRevenue" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.18} />
                        <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="day" tick={{ fontSize: 11, fill: "var(--muted)" }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: "var(--muted)" }} tickLine={false} axisLine={false} width={52} />
                    <Tooltip
                      contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: "var(--radius-md)", color: "var(--foreground)" }}
                      formatter={(value) => [money(Number(value)), t("dashboard.cards.grossSales")]}
                    />
                    <Area type="monotone" dataKey="value" stroke="var(--primary)" strokeWidth={2} fill="url(#svRevenue)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                {comparisonItems.map((item) => (
                  <div key={item.label} className="rounded-[16px] border border-[var(--border)] bg-[rgba(255,255,255,0.45)] dark:bg-[var(--surface)] px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium text-muted">{item.label}</p>
                      <DeltaChip delta={item.metric.delta} />
                    </div>
                    <p className="mt-2 text-lg font-semibold text-foreground tabular-nums">
                      {item.asMoney ? money(item.metric.current) : item.metric.current}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-[24px] border border-[var(--border)] bg-[var(--card)] p-5" aria-label={t("dashboard.sections.channels", { defaultValue: "Orders by channel" })}>
              <h2 className="text-[18px] font-medium tracking-[-0.01em] text-foreground">{t("dashboard.sections.channels", { defaultValue: "Orders by channel" })}</h2>
              <p className="mt-1 text-sm text-muted">{t("reports.sections.paymentBreakdown")}</p>
              {channelSeries.length ? (
                <ul className="mt-5 space-y-4">
                  {channelSeries.slice(0, 5).map((channel) => {
                    const total = channelSeries.reduce((sum, entry) => sum + entry.value, 0) || 1;
                    const pct = Math.max(2, (channel.value / total) * 100);
                    return (
                      <li key={channel.key}>
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="truncate text-foreground">{t.has(`reports.channels.${channel.key}`) ? t(`reports.channels.${channel.key}`) : channel.key}</span>
                          <span className="font-medium tabular-nums text-foreground">{money(channel.value)}</span>
                        </div>
                        <div className="mt-2 h-2 overflow-hidden rounded-full bg-[rgba(16,20,26,0.08)] dark:bg-white/10">
                          <div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${pct}%` }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="mt-5"><EmptyState compact title={t("dashboard.empty")} /></div>
              )}
            </section>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <section className="rounded-[24px] border border-[var(--border)] bg-[var(--card)] p-5" aria-label={t("dashboard.sections.topProducts")}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[18px] font-medium tracking-[-0.01em] text-foreground">{t("dashboard.sections.topProducts")}</h2>
                <Button asChild variant="ghost" size="sm" className="-mr-2">
                  <Link href="/menu">{t("common.actions.viewAll")}<ArrowUpRight size={14} aria-hidden /></Link>
                </Button>
              </div>
              {(dashboard.data.bestSellers ?? []).length ? (
                <ol className="mt-4 space-y-3">
                  {(dashboard.data.bestSellers ?? []).slice(0, 5).map((item, index) => (
                    <li key={`${item.name}-${index}`} className="flex items-center gap-3 text-sm">
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface text-xs font-semibold text-muted">{index + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-foreground">{item.name}</span>
                      <span className="shrink-0 tabular-nums text-muted">{item.qty}×</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <div className="mt-4"><EmptyState compact title={t("dashboard.empty")} /></div>
              )}
            </section>

            <section className="rounded-[24px] border border-[var(--border)] bg-[var(--card)] p-5" aria-label={t("dashboard.sections.tables", { defaultValue: "Table occupancy" })}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[18px] font-medium tracking-[-0.01em] text-foreground">{t("dashboard.sections.tables", { defaultValue: "Table occupancy" })}</h2>
                <Button asChild variant="ghost" size="sm" className="-mr-2">
                  <Link href="/tables">{t("common.actions.viewAll")}<ArrowUpRight size={14} aria-hidden /></Link>
                </Button>
              </div>
              <div className="mt-4 grid grid-cols-8 gap-2" role="img" aria-label={`${tableStats.occupied} of ${tableStats.total} tables occupied`}>
                {(tableFloors.data ?? []).flatMap((floor) => floor.tables ?? []).slice(0, 24).map((table) => (
                  <span
                    key={table.id}
                    className={`aspect-square rounded-[var(--radius-sm)] border border-line ${
                      table.status === "OCCUPIED" || table.status === "MERGED"
                        ? "bg-[rgba(131,162,219,0.35)]"
                        : table.status === "RESERVED"
                          ? "bg-warning-bg"
                          : table.status === "CLEANING"
                            ? "bg-info-bg"
                            : "bg-surface"
                    }`}
                    title={`${table.number} · ${table.status}`}
                  />
                ))}
              </div>
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted">
                <span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-full bg-[rgba(131,162,219,0.55)]" />{tableStats.occupied} {t("tables.statuses.OCCUPIED", { defaultValue: "occupied" })}</span>
                <span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-full bg-warning-bg border border-warning/20" />{tableStats.reserved} {t("tables.statuses.RESERVED", { defaultValue: "reserved" })}</span>
                <span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-full bg-info-bg border border-info/20" />{tableStats.cleaning} {t("tables.statuses.CLEANING", { defaultValue: "cleaning" })}</span>
              </div>
            </section>

            <section className="rounded-[24px] border border-[var(--border)] bg-[var(--card)] p-5" aria-label={t("kitchen.title")}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[18px] font-medium tracking-[-0.01em] text-foreground">{t("kitchen.title")}</h2>
                <Badge tone={activeTickets.length ? "warning" : "success"}>{activeTickets.length}</Badge>
              </div>
              {activeTickets.length ? (
                <ul className="mt-4 space-y-3">
                  {activeTickets.slice(0, 5).map((ticket) => (
                    <li key={ticket.id} className="flex items-center gap-3 text-sm">
                      <span className={`size-2 shrink-0 rounded-full ${getStatusKey(ticket) === "ready" ? "bg-success" : "bg-warning"}`} aria-hidden />
                      <span className="min-w-0 flex-1 truncate font-medium text-foreground">#{ticket.order?.orderNumber ?? ticket.orderId}</span>
                      <span className="shrink-0 text-muted">{t(`kitchen.stations.${getStationKey(ticket.station)}`)}</span>
                      <span className="shrink-0 tabular-nums text-muted">{formatTime(ticket.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mt-4">
                  <EmptyState
                    compact
                    title={t("kitchen.empty")}
                    description={t("dashboard.emptyDescription", { defaultValue: "New tickets appear here as soon as an order is placed." })}
                  />
                </div>
              )}
            </section>

            <section className="rounded-[24px] border border-[var(--border)] bg-[var(--card)] p-5" aria-label={t("dashboard.sections.lowStock")}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[18px] font-medium tracking-[-0.01em] text-foreground">{t("dashboard.sections.lowStock")}</h2>
                <Package size={16} className="text-muted" aria-hidden />
              </div>
              {(dashboard.data.lowStock ?? []).length ? (
                <ul className="mt-4 space-y-3">
                  {(dashboard.data.lowStock ?? []).slice(0, 5).map((item, index) => (
                    <li key={item.id ?? index} className="flex items-center gap-3 text-sm">
                      <span className="min-w-0 flex-1 truncate text-foreground">{locale.startsWith("ta") && item.ingredient?.nameTa ? item.ingredient.nameTa : item.ingredient?.name ?? ""}</span>
                      <Badge tone="danger" className="tabular-nums">{String(item.quantity)} {item.ingredient?.unit ?? ""}</Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mt-4"><EmptyState compact title={t("dashboard.none")} /></div>
              )}
            </section>

            <section className="rounded-[24px] border border-[var(--border)] bg-[var(--card)] p-5" aria-label={t("dashboard.sections.staff", { defaultValue: "Staff on shift" })}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[18px] font-medium tracking-[-0.01em] text-foreground">{t("dashboard.sections.staff", { defaultValue: "Staff on shift" })}</h2>
                <Badge tone="info">{staffOnShift.data?.filter((member) => member.active).length ?? "-"}</Badge>
              </div>
              {staffOnShift.data?.some((member) => member.active) ? (
                <ul className="mt-4 space-y-3">
                  {staffOnShift.data.filter((member) => member.active).slice(0, 5).map((member, index) => (
                    <li key={member.id ?? index} className="flex items-center gap-3 text-sm">
                      <span className="size-2 shrink-0 rounded-full bg-success" aria-hidden />
                      <span className="min-w-0 flex-1 truncate text-foreground">{member.name}</span>
                      <span className="shrink-0 text-muted">{member.role?.name ?? ""}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mt-4"><EmptyState compact title={t("dashboard.none")} /></div>
              )}
            </section>

            <section className="rounded-[24px] border border-[var(--border)] bg-[var(--card)] p-5 md:col-span-2 xl:col-span-1" aria-label={t("dashboard.allModules", { defaultValue: "All modules" })}>
              <div>
                <h2 className="text-[18px] font-medium tracking-[-0.01em] text-foreground">{t("dashboard.allModules", { defaultValue: "All modules" })}</h2>
                <p className="mt-1 text-sm text-muted">{t("dashboard.allModulesNote", { defaultValue: "Every screen you can open" })}</p>
              </div>
              {moduleCards.length ? (
                <ul className="mt-4 grid list-none gap-2 p-0 sm:grid-cols-2 xl:grid-cols-1">
                  {moduleCards.map((card) => {
                    const Icon = card.icon;
                    return (
                      <li key={card.id} className="min-w-0">
                        <Link
                          href={card.href}
                          data-testid={`module-card-${card.id}`}
                          className="flex min-h-11 items-center gap-3 rounded-full border border-[var(--border)] px-3 py-2 text-foreground no-underline transition-colors hover:border-[rgba(16,20,26,0.24)] hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]/30"
                        >
                          <span className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-sm)] bg-[rgba(16,20,26,0.06)] text-[var(--foreground)] dark:bg-white/10">
                            <Icon size={16} aria-hidden />
                          </span>
                          <span className="min-w-0 flex-1 truncate text-sm font-medium">{card.label}</span>
                          {card.count !== undefined ? (
                            <span className="shrink-0 text-right">
                              <span className="block text-sm font-semibold tabular-nums">{card.count}</span>
                              {card.note ? <span className="block text-[11px] text-muted">{card.note}</span> : null}
                            </span>
                          ) : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="mt-4"><EmptyState compact title={t("dashboard.none")} /></div>
              )}
            </section>
          </div>

          <section className="rounded-[24px] border border-[var(--border)] bg-[var(--card)] p-5" aria-label={t("dashboard.sections.transactions")}>
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-[18px] font-medium tracking-[-0.01em] text-foreground">{t("dashboard.sections.transactions")}</h2>
                <p className="mt-1 text-sm text-muted">{t("dashboard.subtitle")}</p>
              </div>
            </div>
            <DataTable<DashboardReport["recent"][number]>
              data={dashboard.data.recent ?? []}
              columns={
                [
                  {
                    id: "orderNumber",
                    header: t("dashboard.table.orderNumber"),
                    cell: (order) => <span className="font-medium text-foreground">{order.orderNumber}</span>,
                    value: (order) => order.orderNumber,
                    sortable: true,
                  },
                  {
                    id: "table",
                    header: t("dashboard.table.table"),
                    cell: (order) => order.table?.number ?? t("dashboard.none"),
                    value: (order) => order.table?.number ?? "",
                    sortable: true,
                  },
                  {
                    id: "total",
                    header: t("dashboard.table.total"),
                    cell: (order) => <span className="font-medium tabular-nums">{money(Number(order.total))}</span>,
                    value: (order) => Number(order.total),
                    sortable: true,
                    align: "right",
                  },
                  {
                    id: "status",
                    header: t("dashboard.table.status"),
                    cell: (order) => <Badge>{t(`orders.statuses.${order.status}`)}</Badge>,
                    value: (order) => order.status,
                  },
                  {
                    id: "time",
                    header: t("dashboard.table.time"),
                    cell: (order) => <span className="text-muted tabular-nums">{formatTime(order.createdAt)}</span>,
                    value: (order) => order.createdAt,
                    sortable: true,
                  },
                ] satisfies DataTableColumn<DashboardReport["recent"][number]>[]
              }
              getRowId={(order) => order.id}
              ariaLabel={t("dashboard.sections.transactions")}
              emptyLabel={t("dashboard.empty")}
              labels={{
                search: t("common.actions.search"),
                searchPlaceholder: t("pos.searchPlaceholder"),
                all: t("pos.all"),
                rowsPerPage: t("reports.fields.pageSize"),
                showing: (from, to, total) => t("dashboard.range", { from, to, total }),
                previousPage: t("common.actions.back"),
                nextPage: t("common.actions.next"),
              }}
            />
          </section>
        </>
      ) : null}

      <CustomSections />
    </div>
  );
}

function DeltaChip({ delta }: { delta: number | null }) {
  const t = useTranslations();
  if (delta === null) {
    return <span className="inline-flex items-center rounded-full bg-surface px-2 py-1 text-[11px] font-medium text-muted">{t("reports.labels.noComparison")}</span>;
  }
  const down = delta < 0;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold tabular-nums ${down ? "bg-danger-bg text-danger" : "bg-success-bg text-success"}`}>
      {down ? <TrendingDown size={12} aria-hidden /> : <TrendingUp size={12} aria-hidden />}
      {formatComparisonDelta(delta)}
    </span>
  );
}

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <div className="h-12" aria-hidden />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const points = values
    .map((value, index) => `${(index / (values.length - 1)) * 100},${28 - ((value - min) / range) * 24}`)
    .join(" ");
  return (
    <svg className="h-12 w-full" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden>
      <polyline points={points} fill="none" stroke="var(--primary)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
