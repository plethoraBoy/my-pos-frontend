"use client";

import { ORDER_TYPES, type OrderType } from "@restaurant-pos/types";
import {
  Dropdown,
  DropdownContent,
  DropdownItem,
  DropdownTrigger,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@restaurant-pos/ui";
import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { cn } from "@/lib/cn";
import type { FloorRecord } from "@/hooks/usePosData";
import { selectCart, useCartSelector } from "@/store/cartStore";

const ORDER_TYPE_KEYS: Record<OrderType, string> = {
  DINE_IN: "dineIn",
  TAKEAWAY: "takeaway",
  PICKUP: "pickup",
  DELIVERY: "delivery",
  COUNTER: "counter",
  ONLINE: "online",
};

export interface PosOrderSetupCardProps {
  floors: FloorRecord[];
  largeControls?: boolean;
  activeDraftLabel?: string;
  className?: string;
}

/**
 * A single-line order setup bar. It sits above the menu column rather than in
 * its own tall column, so the whole terminal height stays usable for the menu
 * and Current order.
 */
export default function PosOrderSetupCard({
  floors,
  largeControls = false,
  activeDraftLabel,
  className,
}: PosOrderSetupCardProps) {
  const t = useTranslations();
  const cart = useCartSelector(selectCart);

  const tables = useMemo(() => floors.flatMap((floor) => floor.tables ?? []), [floors]);

  const selectedTable = tables.find((table) => table.id === cart.tableId);
  const selectTableLabel = t("pos.cart.selectTable");
  const tableOptionLabel = (table: (typeof tables)[number]) =>
    t("pos.tableOption", {
      number: table.number,
      capacity: table.capacity,
      status: t(`tables.status.${table.status}`, { defaultValue: table.status }),
    });
  const controlHeight = largeControls ? "h-12 text-sm" : "h-9 text-xs";

  const dineInNeedsTable = cart.orderType === "DINE_IN" && !cart.tableId;

  return (
    <section
      aria-label={t("pos.setup.title", { defaultValue: "Order setup" })}
      data-pos-setup
      className={cn("card flex min-h-0 flex-col", className)}
    >
      <div className="flex min-h-0 flex-1 flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-2 sm:p-3">
        <div className="flex shrink-0 items-center gap-2 text-xs font-semibold text-muted">
          <span className="hidden sm:inline">{t("pos.setup.title", { defaultValue: "Order setup" })}</span>
        </div>

        <Tabs
          value={cart.orderType}
          onValueChange={(value) => cart.setOrderType(value as OrderType)}
          variant="secondary"
          align="start"
          className="min-w-0 max-w-full flex-1"
        >
          <TabsList
            label={t("pos.cart.orderType", { defaultValue: "Order type" })}
            className="max-w-full flex-nowrap overflow-x-auto pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {ORDER_TYPES.map((type) => (
              <TabsTrigger
                key={type}
                value={type}
                className={cn("shrink-0 justify-center px-3", controlHeight)}
              >
                {t(`pos.orderTypes.${ORDER_TYPE_KEYS[type]}`)}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        {cart.orderType === "DINE_IN" && (
          <div className="flex flex-col gap-1">
            <Dropdown
              selectionMode="single"
              selectedKeys={new Set(cart.tableId ? [cart.tableId] : [""])}
              onSelectionChange={(keys) => cart.setTableId([...keys][0] || undefined)}
            >
              <DropdownTrigger
                className={cn(
                  controlHeight,
                  "flex min-w-[9rem] max-w-[14rem] items-center justify-between gap-2 rounded-[var(--radius-md)] border bg-card px-2.5 text-left",
                  dineInNeedsTable ? "border-danger/60 text-danger" : "border-line",
                )}
                aria-invalid={dineInNeedsTable}
              >
                <span className="min-w-0 truncate">
                  {selectedTable ? tableOptionLabel(selectedTable) : selectTableLabel}
                </span>
                <ChevronDown size={14} aria-hidden className="shrink-0 text-muted" />
              </DropdownTrigger>
              <DropdownContent label={t("common.labels.table")}>
                <DropdownItem id="" onSelect={() => cart.setTableId(undefined)}>
                  {selectTableLabel}
                </DropdownItem>
                {tables.map((table) => (
                  <DropdownItem key={table.id} id={table.id} onSelect={() => cart.setTableId(table.id)}>
                    {tableOptionLabel(table)}
                  </DropdownItem>
                ))}
              </DropdownContent>
            </Dropdown>
            {dineInNeedsTable && (
              <span className="text-[11px] font-medium text-danger" role="status">
                {t("pos.validation.tableRequired", { defaultValue: "Select a table for dine-in orders" })}
              </span>
            )}
          </div>
        )}

        {activeDraftLabel && (
          <span className="status-badge status-info max-w-[12rem] truncate px-2 py-1 text-caption font-semibold">
            {activeDraftLabel}
          </span>
        )}
      </div>
    </section>
  );
}
