"use client";

import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import {
  Badge,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableContent,
  TableHeader,
  TableRow,
} from "@restaurant-pos/ui";
import api from "@/lib/api";
import { queryKeys, queryOptionsFor } from "@/lib/query/keys";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/PageStates";
import { PageSection } from "@/components/layout/PagePrimitives";
import { usePermissions } from "@/hooks/usePermissions";
import {
  normalizeAnalytics,
  normalizeReorderAlert,
  reorderAlertsToRows,
  toPercent,
} from "./analyticsHelpers";
import type { ReorderAlertRecord } from "./types";
import { dateText, toNumber, toText } from "./utils";
import AccessDenied from "./AccessDenied";

function Panel({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <PageSection title={title} description={subtitle} className="analytics-panel min-w-0" surface={false}>
      {children}
    </PageSection>
  );
}

function StatCard({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <article className="rounded-[var(--radius-lg)] border border-line bg-card p-5">
      <p className="text-sm font-medium text-muted">{label}</p>
      <p className="mt-3 text-2xl font-semibold tracking-tight text-foreground tabular-nums">{value}</p>
      {hint ? <p className="mt-2 text-xs text-muted">{hint}</p> : null}
    </article>
  );
}

export default function AnalyticsPanels() {
  const t = useTranslations("business");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const { can } = usePermissions();
  const canView = can("reports.view");

  const analyticsQuery = useQuery({
    queryKey: queryKeys.reports.analytics(),
    queryFn: async () => normalizeAnalytics((await api.get("/reports/analytics")).data, locale),
    enabled: canView,
    ...queryOptionsFor("reports"),
  });
  const alertsQuery = useQuery({
    queryKey: queryKeys.inventory.reorderAlerts(),
    queryFn: async () => (await api.get("/inventory/reorder/alerts")).data as unknown,
    enabled: canView,
    ...queryOptionsFor("inventory"),
  });

  if (!canView) return <AccessDenied />;

  const data = analyticsQuery.data;
  const alerts = Array.isArray(alertsQuery.data)
    ? alertsQuery.data
        .map((row) => normalizeReorderAlert(row, locale))
        .filter((row): row is ReorderAlertRecord => row !== null)
    : [];
  const alertRows = reorderAlertsToRows(alerts, locale);
  const loading = analyticsQuery.isLoading || alertsQuery.isLoading;
  const error = analyticsQuery.isError || alertsQuery.isError;

  return (
    <div className="space-y-5">
      {loading ? <LoadingState label={tCommon("states.loading")} /> : null}
      {error ? <ErrorState label={tCommon("states.error")} /> : null}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label={t("analytics.subtitle")}>
        <StatCard label={t("analytics.clv")} value={data?.clv.length ?? 0} />
        <StatCard label={t("analytics.retention")} value={data?.retention.length ?? 0} />
        <StatCard label={t("analytics.reorder")} value={data?.reorder.length ?? 0} />
        <StatCard
          label={tCommon("wastageImpact")}
          value={toNumber(data?.wastage.totalCost).toFixed(2)}
        />
      </section>

      <Panel title={t("analytics.clv")}>
        {!data?.clv.length ? (
          <EmptyState label={tCommon("states.empty")} />
        ) : (
          <Table>
            <TableContent>
              <TableHeader>
                <TableRow>
                  <TableColumn>{t("common.customer")}</TableColumn>
                  <TableColumn className="text-right">{t("common.visits")}</TableColumn>
                  <TableColumn className="text-right">{t("common.spent")}</TableColumn>
                  <TableColumn className="text-right">{t("analytics.clv")}</TableColumn>
                  <TableColumn>{t("common.lastVisit")}</TableColumn>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.clv.map((row, index) => (
                  <TableRow key={row.customerId ?? `${row.customer ?? "customer"}-${index}`}>
                    <TableCell className="font-medium text-foreground">{toText(row.customer) || row.customerId || "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{toNumber(row.visits)}</TableCell>
                    <TableCell className="text-right tabular-nums">{toNumber(row.spent).toFixed(2)}</TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">{toNumber(row.lifetimeValue).toFixed(2)}</TableCell>
                    <TableCell className="tabular-nums text-muted">{dateText(row.lastVisit) || "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </TableContent>
          </Table>
        )}
      </Panel>

      <Panel title={t("analytics.retention")}>
        {!data?.retention.length ? (
          <EmptyState label={tCommon("states.empty")} />
        ) : (
          <Table>
            <TableContent>
              <TableHeader>
                <TableRow>
                  <TableColumn>{t("common.date")}</TableColumn>
                  <TableColumn className="text-right">{tCommon("rate")}</TableColumn>
                  <TableColumn className="text-right">{t("common.customer")}</TableColumn>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.retention.map((row, index) => (
                  <TableRow key={`${row.period ?? "period"}-${index}`}>
                    <TableCell className="font-medium text-foreground">{toText(row.period) || "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      <Badge tone="info">{toPercent(row.retained).toFixed(1)}%</Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{toNumber(row.customers)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </TableContent>
          </Table>
        )}
      </Panel>

      <Panel title={t("analytics.reorder")}>
        {!data?.reorder.length ? (
          <EmptyState label={tCommon("states.empty")} />
        ) : (
          <Table>
            <TableContent>
              <TableHeader>
                <TableRow>
                  <TableColumn>{t("common.ingredient")}</TableColumn>
                  <TableColumn className="text-right">{t("common.quantity")}</TableColumn>
                  <TableColumn className="text-right">{t("common.reorderPoint")}</TableColumn>
                  <TableColumn className="text-right">{tCommon("suggested")}</TableColumn>
                  <TableColumn className="text-right">{tCommon("daysToStockout")}</TableColumn>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.reorder.map((row, index) => (
                  <TableRow key={row.ingredientId ?? `${row.ingredient ?? "ingredient"}-${index}`}>
                    <TableCell className="font-medium text-foreground">{toText(row.ingredient) || toText(row.ingredientId) || "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{toNumber(row.currentStock).toFixed(2)} {toText(row.unit)}</TableCell>
                    <TableCell className="text-right tabular-nums">{toNumber(row.reorderPoint).toFixed(2)}</TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">{toNumber(row.suggestedQty).toFixed(2)}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted">
                      {row.daysToStockout === undefined || row.daysToStockout === null ? "—" : toNumber(row.daysToStockout)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </TableContent>
          </Table>
        )}
      </Panel>

      <Panel title={tCommon("reorderAlerts")}>
        {!alertRows.length ? (
          <EmptyState label={tCommon("states.empty")} />
        ) : (
          <Table>
            <TableContent>
              <TableHeader>
                <TableRow>
                  <TableColumn>{t("common.ingredient")}</TableColumn>
                  <TableColumn className="text-right">{t("common.quantity")}</TableColumn>
                  <TableColumn className="text-right">{t("common.reorderPoint")}</TableColumn>
                  <TableColumn className="text-right">{tCommon("suggested")}</TableColumn>
                </TableRow>
              </TableHeader>
              <TableBody>
                {alertRows.map((row, index) => (
                  <TableRow key={row.ingredientId ?? `${row.ingredient ?? "ingredient"}-${index}`}>
                    <TableCell className="font-medium text-foreground">{toText(row.ingredient) || toText(row.ingredientId) || "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{toNumber(row.currentStock).toFixed(2)}</TableCell>
                    <TableCell className="text-right tabular-nums">{toNumber(row.reorderPoint).toFixed(2)}</TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">{toNumber(row.suggestedQty).toFixed(2)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </TableContent>
          </Table>
        )}
      </Panel>
    </div>
  );
}
