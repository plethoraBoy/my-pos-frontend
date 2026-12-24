"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import {
  Button,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  useToast,
} from "@restaurant-pos/ui";
import { Search, X } from "lucide-react";
import FloorPlanCanvas from "@/components/tables/FloorPlanCanvas";
import { FloorLegend, FloorStats, FloorTabs } from "@/components/tables/FloorToolbar";
import { ErrorState, LoadingState } from "@/components/common/PageStates";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { useMoney } from "@/lib/format";
import { getElapsedMinutes } from "@/lib/kitchen/tickets";
import { queryKeys, queryOptionsFor } from "@/lib/query/keys";
import {
  fetchFloors,
  fetchMergeGroups,
  fetchOrderDetail,
  fetchOrdersByTables,
  mergeTables,
  unmergeTables,
  updateTablePosition,
} from "@/lib/tables/api";
import type { GridPoint } from "@/lib/tables/layout";
import {
  countFloorTones,
  floorToneForState,
  liveStateForTable,
  tableBillTotals,
  type LiveTableState,
} from "@/lib/tables/live";
import type { MergeGroup, OrderSummary } from "@/lib/tables/types";
import { useAuthStore } from "@/store/authStore";

const CLOSED_STATUSES = new Set(["COMPLETED", "CANCELLED", "REFUNDED"]);

export default function LiveTableView() {
  const t = useTranslations();
  const money = useMoney();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const branchId = useAuthStore((state) => state.user?.branchId);
  const [detailTableId, setDetailTableId] = useState<string | null>(null);
  const [floorId, setFloorId] = useState<string>();
  const [search, setSearch] = useState("");
  const [mergeMode, setMergeMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [wide, setWide] = useState<boolean | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [deselectedOrderIds, setDeselectedOrderIds] = useState<Set<string>>(() => new Set());
  const [quantityOverrides, setQuantityOverrides] = useState<Record<string, number>>({});

  useEffect(() => {
    // Switching tables clears the bill edits that belonged to the previous one.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDeselectedOrderIds(new Set());
    setQuantityOverrides({});
  }, [detailTableId]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const query = window.matchMedia("(min-width: 1280px)");
    const sync = () => setWide(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  const floorsQuery = useQuery({
    queryKey: queryKeys.tables.floors(branchId),
    queryFn: () => fetchFloors(branchId),
    ...queryOptionsFor("tables"),
  });
  const floors = useMemo(() => floorsQuery.data ?? [], [floorsQuery.data]);
  const activeFloor = floors.find((floor) => floor.id === floorId) ?? floors[0];
  const groupsQuery = useQuery<MergeGroup[]>({
    queryKey: queryKeys.tables.mergeGroups(activeFloor?.id),
    queryFn: () => fetchMergeGroups(activeFloor?.id),
    enabled: Boolean(activeFloor),
    ...queryOptionsFor("tables"),
  });
  const groups = useMemo(() => groupsQuery.data ?? [], [groupsQuery.data]);
  const allTables = useMemo(() => {
    const seen = new Set<string>();
    return floors.flatMap((floor) => floor.tables).filter((table) => (seen.has(table.id) ? false : (seen.add(table.id), true)));
  }, [floors]);
  const tableIds = useMemo(() => allTables.map((table) => table.id), [allTables]);
  const ordersQuery = useQuery({
    queryKey: queryKeys.tables.byTables(tableIds),
    queryFn: () => fetchOrdersByTables(tableIds),
    enabled: tableIds.length > 0,
    ...queryOptionsFor("tables"),
  });
  const orders = useMemo(() => ordersQuery.data ?? [], [ordersQuery.data]);

  const ordersByTable = useMemo(() => {
    const map = new Map<string, OrderSummary[]>();
    const seen = new Set<string>();
    for (const order of orders) {
      if (!order.tableId || seen.has(order.id)) continue;
      seen.add(order.id);
      const list = map.get(order.tableId) ?? [];
      list.push(order);
      map.set(order.tableId, list);
    }
    return map;
  }, [orders]);

  const visibleTables = useMemo(() => {
    const query = search.trim().toLowerCase();
    const seen = new Set<string>();
    return (activeFloor?.tables ?? [])
      .filter((table) => table.number.toLowerCase().includes(query))
      .filter((table) => (seen.has(table.id) ? false : (seen.add(table.id), true)))
      .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }));
  }, [activeFloor, search]);

  const toneFor = (table: (typeof allTables)[number]) =>
    floorToneForState(liveStateForTable(table, ordersByTable.get(table.id) ?? []));
  const counts = useMemo(
    () => countFloorTones(visibleTables, (table) => floorToneForState(liveStateForTable(table, ordersByTable.get(table.id) ?? []))),
    [visibleTables, ordersByTable],
  );

  const detailTable = allTables.find((table) => table.id === detailTableId);
  const detailOrders = useMemo(
    () => (detailTableId ? (ordersByTable.get(detailTableId) ?? []) : []),
    [detailTableId, ordersByTable],
  );
  const detailOpenOrders = useMemo(() => {
    const seen = new Set<string>();
    return detailOrders.filter((order) => {
      if (CLOSED_STATUSES.has(order.status.toUpperCase()) || seen.has(order.id)) return false;
      seen.add(order.id);
      return true;
    });
  }, [detailOrders]);

  const orderDetailQueries = useQueries({
    queries: detailOpenOrders.map((order) => ({
      queryKey: queryKeys.orders.detail(order.id),
      queryFn: () => fetchOrderDetail(order),
      ...queryOptionsFor("orders"),
    })),
  });
  const orderItemsById = useMemo(() => {
    const map = new Map<string, Awaited<ReturnType<typeof fetchOrderDetail>>["items"]>();
    detailOpenOrders.forEach((order, index) => {
      const items = orderDetailQueries[index]?.data?.items ?? [];
      const seen = new Set<string>();
      map.set(order.id, items.filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true))));
    });
    return map;
  }, [detailOpenOrders, orderDetailQueries]);

  // Stable identity: the bill memo below depends on it, and a fresh closure each
  // render would either defeat memoisation or read a stale override map.
  const quantityFor = useCallback(
    (orderId: string, itemId: string, original: number) =>
      quantityOverrides[`${orderId}:${itemId}`] ?? Math.max(1, original),
    [quantityOverrides],
  );

  const billOrders = useMemo(() => {
    const round = (value: number) => Math.round(value * 100) / 100;
    return detailOpenOrders
      .filter((order) => !deselectedOrderIds.has(order.id))
      .map((order) => {
        const items = orderItemsById.get(order.id) ?? [];
        const originalTotal = items.reduce((sum, item) => sum + Number(item.total || 0), 0);
        const adjustedTotal = items.reduce(
          (sum, item) => sum + (Number(item.total || 0) / Math.max(1, item.quantity)) * quantityFor(order.id, item.id, item.quantity),
          0,
        );
        const ratio = originalTotal > 0 ? adjustedTotal / originalTotal : 1;
        const scale = (value: number | string | undefined) => round(Number(value || 0) * ratio);
        return {
          ...order,
          subtotal: scale(order.subtotal),
          discount: scale(order.discount),
          tax: scale(order.tax),
          serviceCharge: scale(order.serviceCharge),
          total: scale(order.total),
          itemCount: items.length
            ? items.reduce((sum, item) => sum + quantityFor(order.id, item.id, item.quantity), 0)
            : order.itemCount,
        };
      });
  }, [detailOpenOrders, deselectedOrderIds, orderItemsById, quantityFor]);

  const mergedBillItems = useMemo(() => {
    const map = new Map<string, { key: string; name: string; variantName?: string; qty: number; amount: number }>();
    for (const order of detailOpenOrders) {
      if (deselectedOrderIds.has(order.id)) continue;
      for (const item of orderItemsById.get(order.id) ?? []) {
        const qty = quantityFor(order.id, item.id, item.quantity);
        const amount = (Number(item.total || 0) / Math.max(1, item.quantity)) * qty;
        const name = item.menuItem?.name ?? "—";
        const key = `${name}::${item.variantName ?? ""}`;
        const prev = map.get(key);
        if (prev) {
          prev.qty += qty;
          prev.amount += amount;
        } else {
          map.set(key, { key, name, variantName: item.variantName ?? undefined, qty, amount });
        }
      }
    }
    return Array.from(map.values());
  }, [detailOpenOrders, deselectedOrderIds, orderItemsById, quantityFor]);

  const detailBill = tableBillTotals(billOrders);
  const detailTotal = detailBill.total;
  const detailSettled = detailOpenOrders.length === 0 && detailOrders.length > 0;
  const detailState = detailTable
    ? liveStateForTable(detailTable, ordersByTable.get(detailTable.id) ?? [])
    : "available";

  const openTable = (tableId: string) => router.push(`/pos?table=${encodeURIComponent(tableId)}`);

  const statusLabel = (state: LiveTableState, tableOrders: OrderSummary[]): string => {
    if (state === "running") {
      const startedAt = tableOrders
        .filter((order) => !CLOSED_STATUSES.has(order.status.toUpperCase()))
        .reduce((oldest, order) => Math.min(oldest, Date.parse(order.createdAt) || Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER);
      const minutes = Number.isFinite(startedAt) ? getElapsedMinutes(now, startedAt) : 0;
      return t("kitchen.minutes", { count: minutes });
    }
    if (state === "available") return t("tables.live.available");
    if (state === "ready") return t("orders.statuses.READY");
    if (state === "paid") return t("orders.statuses.SERVED");
    if (state === "reserved") return t("tables.live.reserved");
    return t("tables.live.cleaning");
  };

  const invalidateFloor = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.tables.floors(branchId) });
  const invalidateGroups = () =>
    Promise.all([
      invalidateFloor(),
      queryClient.invalidateQueries({ queryKey: queryKeys.tables.mergeGroups(activeFloor?.id) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.orders.all() }),
    ]);

  const moveMutation = useMutation({
    mutationFn: ({ id, point }: { id: string; point: GridPoint }) => updateTablePosition(id, point),
    onSuccess: invalidateFloor,
    onError: () => toast({ title: t("common.states.error"), tone: "error" }),
  });
  const mergeMutation = useMutation({
    mutationFn: () => mergeTables({ tableIds: selectedIds, primaryTableId: selectedIds[0] }),
    onSuccess: () => {
      setSelectedIds([]);
      setMergeMode(false);
      void invalidateGroups();
    },
    onError: () => toast({ title: t("common.states.error"), tone: "error" }),
  });
  const unmergeMutation = useMutation({
    mutationFn: (groupId: string) => unmergeTables(groupId),
    onSuccess: invalidateGroups,
    onError: () => toast({ title: t("common.states.error"), tone: "error" }),
  });

  const toggleSelect = (tableId: string) =>
    setSelectedIds((current) =>
      current.includes(tableId) ? current.filter((id) => id !== tableId) : [...current, tableId],
    );

  const mergedIds = new Set(groups.flatMap((group) => group.tableIds));
  const availableGroups = groups.filter((group) => group.tableIds.length > 1);

  const detailOpenOrder = detailOrders.find((o) => !CLOSED_STATUSES.has(o.status.toUpperCase()));
  const detailOpenedAt = detailOpenOrder ? new Date(detailOpenOrder.createdAt) : null;
  const detailElapsedMin = detailOpenedAt ? getElapsedMinutes(now, detailOpenedAt.getTime()) : null;

  const detailPanel = detailTable ? (
    <>
      <div className="flex items-start justify-between gap-3 border-b border-line pb-3">
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-muted">{activeFloor?.name}</p>
          <h2 className="mt-0.5 text-lg font-semibold text-foreground">
            {t("tables.table", { number: detailTable.number })}
          </h2>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-caption text-muted">
            <span><span className="font-medium text-foreground">{detailTable.capacity}</span> {t("tables.live.guests", { defaultValue: "Guests" })}</span>
            {detailOpenedAt && <span><span className="font-medium text-foreground">{detailOpenedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span> {t("tables.live.opened", { defaultValue: "Opened" })}</span>}
            {detailElapsedMin !== null && <span><span className="font-medium text-foreground">{detailElapsedMin}m</span> {t("tables.live.elapsed", { defaultValue: "Elapsed" })}</span>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <span
            className={cn(
              "status-badge",
              detailState === "running" ? "status-info"
                : detailState === "reserved" ? "status-warning"
                : detailState === "cleaning" ? ""
                : "status-success",
            )}
          >
            {statusLabel(detailState, detailOrders)}
          </span>
          <button
            type="button"
            onClick={() => setDetailTableId(null)}
            aria-label={t("common.actions.close")}
            className="grid size-8 place-items-center rounded-[var(--radius-md)] text-muted hover:bg-surface hover:text-foreground"
          >
            <X size={16} aria-hidden />
          </button>
        </div>
      </div>

      <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-0.5">
        {detailOpenOrders.length === 0 ? (
          <div className="flex min-h-40 flex-col items-center justify-center rounded-[var(--radius-md)] border border-dashed border-line p-6 text-center">
            <p className="text-sm font-medium text-foreground">
              {detailSettled
                ? t("tables.live.billSettled", { defaultValue: "Bill settled" })
                : t("tables.live.noOrders", { defaultValue: "No active orders" })}
            </p>
            <p className="mt-1 text-caption text-muted">
              {detailSettled
                ? t("tables.live.billSettledHint", { defaultValue: "All orders for this table are paid. Add an order to open a new bill." })
                : t("tables.live.noOrdersHint", { defaultValue: "Add items from the POS to start an order for this table." })}
            </p>
          </div>
        ) : (
          <div className="rounded-[var(--radius-md)] border border-line bg-card">
            <div className="flex flex-wrap gap-1.5 border-b border-line px-3 py-2">
              {detailOpenOrders.map((order) => (
                <label key={order.id} className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-line px-2 py-1 text-[11px] text-muted">
                  <input
                    type="checkbox"
                    checked={!deselectedOrderIds.has(order.id)}
                    onChange={() =>
                      setDeselectedOrderIds((current) => {
                        const next = new Set(current);
                        if (next.has(order.id)) next.delete(order.id);
                        else next.add(order.id);
                        return next;
                      })
                    }
                    aria-label={t("tables.live.selectOrder", { defaultValue: "Select {number}", number: order.orderNumber })}
                    className="size-3.5 shrink-0 accent-[var(--primary)]"
                  />
                  <span className="max-w-[8rem] truncate font-medium text-foreground">{order.orderNumber}</span>
                </label>
              ))}
            </div>
            {mergedBillItems.length > 0 ? (
              <ul className="divide-y divide-line/60 px-3 py-1">
                {mergedBillItems.map((item) => (
                  <li key={item.key} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0">
                      <span className="font-medium">{item.name}</span>
                      {item.variantName ? <span className="block text-caption text-muted">{item.variantName}</span> : null}
                      <span className="block text-[11px] text-muted">x{item.qty}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-foreground">{money(item.amount)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-3 py-2 text-caption text-muted">{t("common.states.empty")}</p>
            )}
          </div>
        )}
      </div>

      <div className="mt-3 space-y-2 border-t border-line pt-3">
        {detailOpenOrders.length > 0 && (
          <dl className="space-y-1 text-sm">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted">{t("pos.cart.subtotal")}</dt>
              <dd className="tabular-nums text-foreground">{money(detailBill.subtotal)}</dd>
            </div>
            {detailBill.discount > 0 && (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted">{t("pos.cart.discount")}</dt>
                <dd className="tabular-nums text-foreground">-{money(detailBill.discount)}</dd>
              </div>
            )}
            {detailBill.serviceCharge > 0 && (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted">{t("pos.cart.serviceCharge")}</dt>
                <dd className="tabular-nums text-foreground">{money(detailBill.serviceCharge)}</dd>
              </div>
            )}
            {detailBill.tax > 0 && (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted">{t("pos.cart.tax")}</dt>
                <dd className="tabular-nums text-foreground">{money(detailBill.tax)}</dd>
              </div>
            )}
          </dl>
        )}
        <div className="flex items-center justify-between border-t border-line pt-2 text-sm">
          <span className="font-medium text-foreground">{t("common.labels.total")}</span>
          <strong className="text-base tabular-nums text-foreground">{money(detailTotal)}</strong>
        </div>
        {detailSettled ? (
          <p className="text-caption text-muted">{t("tables.live.billSettled", { defaultValue: "Bill settled" })}</p>
        ) : detailOpenOrder && detailElapsedMin !== null ? (
          <p className="text-caption text-muted">
            {t("tables.live.billNotSettled", { defaultValue: "Bill not settled · {minutes}m open", minutes: detailElapsedMin })}
          </p>
        ) : null}
        <Button type="button" variant="outline" className="h-10 w-full" onClick={() => openTable(detailTable.id)}>
          {t("tables.live.addOrder")}
        </Button>
        {detailOpenOrders.length > 0 && detailTotal > 0 && (
          <Button type="button" className="h-11 w-full justify-between px-4" asChild>
            <Link href={detailOpenOrder ? `/orders?search=${encodeURIComponent(detailOpenOrder.orderNumber)}` : "/orders"}>
              <span>{t("tables.live.charge", { defaultValue: "Charge" })}</span>
              <span className="tabular-nums">{money(detailTotal)}</span>
            </Link>
          </Button>
        )}
      </div>
    </>
  ) : (
    <div className="flex h-full min-h-48 flex-col items-center justify-center text-center">
      <p className="text-sm font-medium text-foreground">
        {t("tables.live.selectHint", { defaultValue: "Select a table" })}
      </p>
      <p className="mt-1 max-w-[16rem] text-caption text-muted">
        {t("tables.live.selectHintDetail", { defaultValue: "Choose a table on the floor plan to see orders and billing." })}
      </p>
    </div>
  );

  if (floorsQuery.isLoading) return <LoadingState label={t("common.states.loading")} />;
  if (floorsQuery.isError) return <ErrorState label={t("common.states.error")} />;

  return (
    <div className="space-y-4">
      <div className="page-header">
        <div className="min-w-0">
          <h1 className="page-title">{t("tables.live.title")}</h1>
          <p className="page-subtitle">{t("tables.subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void queryClient.invalidateQueries({ queryKey: queryKeys.tables.all() });
            }}
          >
            {t("tables.live.refresh")}
          </Button>
          <Button type="button" asChild size="sm">
            <Link href="/tables">{t("tables.actions.editor")}</Link>
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded-[var(--radius-lg)] border border-line bg-card px-3 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <FloorTabs
            floors={floors}
            value={activeFloor?.id}
            onChange={(id) => {
              setFloorId(id);
              setDetailTableId(null);
              setSelectedIds([]);
            }}
          />
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div className="flex h-9 w-44 items-center gap-2 rounded-full border border-line bg-surface px-3 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30">
              <Search size={14} aria-hidden className="shrink-0 text-muted" />
              <input
                id="live-search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t("tables.live.searchTable")}
                aria-label={t("tables.live.searchTable")}
                className="h-full min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-muted"
              />
            </div>
            {mergeMode ? (
              <>
                <span className="text-caption text-muted">
                  {t("tables.selection.count", { count: selectedIds.length })}
                </span>
                <Button
                  type="button"
                  size="sm"
                  disabled={selectedIds.length < 2 || mergeMutation.isPending}
                  onClick={() => mergeMutation.mutate()}
                >
                  {t("tables.live.mergeSelected")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setMergeMode(false);
                    setSelectedIds([]);
                  }}
                >
                  {t("tables.live.cancelSelection")}
                </Button>
              </>
            ) : (
              <Button type="button" size="sm" variant="outline" onClick={() => setMergeMode(true)}>
                {t("tables.actions.merge")}
              </Button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <FloorLegend counts={counts} />
          <FloorStats tables={visibleTables.length} seats={visibleTables.reduce((sum, table) => sum + table.capacity, 0)} />
        </div>
      </div>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
        <aside className="panel hidden min-h-[32rem] flex-col overflow-hidden xl:order-2 xl:sticky xl:top-4 xl:flex">
          <div className="flex h-full flex-col p-4">{detailPanel}</div>
        </aside>

        <section className="panel min-w-0 overflow-hidden xl:order-1">
          <div className="panel-body">
            <FloorPlanCanvas
              tables={visibleTables}
              selectedIds={mergeMode ? selectedIds : detailTableId ? [detailTableId] : []}
              mergedIds={mergedIds}
              mergeMode={mergeMode}
              toneFor={toneFor}
              statusFor={(table) =>
                statusLabel(liveStateForTable(table, ordersByTable.get(table.id) ?? []), ordersByTable.get(table.id) ?? [])
              }
              totalFor={(table) => {
                const total = tableBillTotals(
                  (ordersByTable.get(table.id) ?? []).filter((order) => !CLOSED_STATUSES.has(order.status.toUpperCase())),
                ).total;
                return total > 0 ? money(total) : null;
              }}
              onActivate={setDetailTableId}
              onToggleSelect={toggleSelect}
              onMove={(id, point) => moveMutation.mutate({ id, point })}
              label={t("tables.live.title")}
              emptyLabel={t("common.states.empty")}
            />
            {availableGroups.length > 0 ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {availableGroups.map((group) => (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => unmergeMutation.mutate(group.id)}
                    className="btn-secondary h-9 px-3 text-xs"
                  >
                    {t("tables.merge.unmerge", {
                      number: group.tableIds
                        .map((id) => allTables.find((table) => table.id === id)?.number ?? id)
                        .join(", "),
                    })}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </section>
      </div>

      <Sheet open={!!detailTable && wide === false} onOpenChange={(open) => !open && setDetailTableId(null)}>
        <SheetContent closeLabel={t("common.actions.close")}>
          <SheetHeader>
            <SheetTitle>
              {detailTable ? t("tables.table", { number: detailTable.number }) : ""}
            </SheetTitle>
          </SheetHeader>
          <div className="flex flex-col p-4">{detailPanel}</div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
