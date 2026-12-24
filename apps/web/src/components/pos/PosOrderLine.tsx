"use client";

import { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Tabs, TabsList, TabsTrigger } from "@restaurant-pos/ui";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { FloorRecord } from "@/hooks/usePosData";

import { useMoney } from "@/lib/format";
import api from "@/lib/api";
import { queryKeys, queryOptionsFor } from "@/lib/query/keys";
import type { NumericValue } from "@/lib/tables/types";

interface OrderLineRecord {
  id: string;
  orderNumber: string;
  status: string;
  type: string;
  total: NumericValue;
  itemCount?: number;
  items?: unknown[];
  createdAt: string;
  tableId: string | null;
}

type Filter = "all" | "dineIn" | "waitList" | "takeAway" | "served";

const FILTERS: Filter[] = ["all", "dineIn", "waitList", "takeAway", "served"];

function matches(order: OrderLineRecord, filter: Filter): boolean {
  if (filter === "all") return true;
  const status = order.status.toUpperCase();
  const type = order.type.toUpperCase();
  if (filter === "dineIn") return type === "DINE_IN";
  if (filter === "takeAway") return type === "TAKEAWAY";
  if (filter === "waitList") return status === "PENDING" || status === "ACCEPTED";
  return status === "SERVED" || status === "COMPLETED";
}

function itemCountFor(order: OrderLineRecord): number {
  return order.itemCount ?? order.items?.length ?? 0;
}

/** Pastel order-card tones reuse the semantic status surfaces so the cards
 *  keep meaning in both themes and follow the active theme tokens. */
function toneFor(order: OrderLineRecord): string {
  const status = order.status.toUpperCase();
  if (status === "READY") return "bg-[var(--info-bg)] text-[var(--info)]";
  if (status === "PENDING" || status === "ACCEPTED") return "bg-[var(--warning-bg)] text-[var(--warning)]";
  return "bg-[var(--success-bg)] text-[var(--success)]";
}

export default function PosOrderLine({ floors }: { floors: FloorRecord[] }) {
  const t = useTranslations();
  const money = useMoney();
  const [filter, setFilter] = useState<Filter>("all");
  const stripRef = useRef<HTMLDivElement>(null);

  const orders = useQuery<{ items: OrderLineRecord[] }>({
    queryKey: queryKeys.orders.list({}),
    queryFn: async () => (await api.get<{ items: OrderLineRecord[] }>("/orders")).data,
    ...queryOptionsFor("orders"),
  });

  const tableNumber = useMemo(() => {
    const map = new Map<string, string>();
    for (const floor of floors) {
      for (const table of floor.tables ?? []) map.set(table.id, table.number);
    }
    return map;
  }, [floors]);

  const visible = (orders.data?.items ?? []).filter((order) => matches(order, filter)).slice(0, 12);

  return (
    <section className="mb-6 space-y-3" aria-label={t("pos.orderLine.title")}>
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <h2 className="text-sm font-semibold text-foreground">{t("pos.orderLine.title")}</h2>
          <Tabs value={filter} onValueChange={(value) => setFilter(value as Filter)}>
            <TabsList
              label={t("pos.orderLine.title")}
              className="w-fit max-w-full [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {FILTERS.map((item) => (
                <TabsTrigger key={item} value={item} className="h-7 px-2.5 text-[11px]">
                  {t(`pos.orderLine.${item}`)}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
        <Link href="/orders" className="shrink-0 text-caption text-primary hover:underline">
          {t("tables.live.viewOrders")}
        </Link>
      </div>
      <div className="relative -mx-1 px-1">
        <div
          ref={stripRef}
          className="flex snap-x gap-4 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {visible.length === 0 ? (
            <p className="py-2 text-caption text-muted">{t("common.states.empty")}</p>
          ) : (
            visible.map((order) => (
              <Link
                key={order.id}
                href={`/orders#${encodeURIComponent(order.status)}`}
                className={`flex min-w-[10rem] shrink-0 snap-start flex-col gap-1 rounded-[var(--radius-md)] border border-line/60 p-4 outline-none transition-colors hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-primary ${toneFor(order)}`}
              >
                <span className="flex items-center justify-between gap-2 text-xs font-semibold">
                  <span className="truncate">{order.orderNumber}</span>
                  {order.tableId ? <span className="text-[11px] opacity-70">{tableNumber.get(order.tableId) ?? ""}</span> : null}
                </span>
                <span className="flex items-center justify-between gap-2 text-[11px] opacity-80">
                  <span>{t("pos.orderLine.items", { quantity: itemCountFor(order) })}</span>
                  <span className="tabular-nums">{money(Number(order.total || 0))}</span>
                </span>
              </Link>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
