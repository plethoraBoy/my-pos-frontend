"use client";

import { formatMinor, type PosMenuItemView } from "@restaurant-pos/pos-core";
import { Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { memo } from "react";
import { cn } from "@/lib/cn";

export interface PosMenuItemTileProps {
  item: PosMenuItemView;
  name: string;
  locale: string;
  count: number;
  largeControls: boolean;
  onActivate: (item: PosMenuItemView) => void;
  onDecrement?: (item: PosMenuItemView) => void;
}

/**
 * A single menu tile. Memoized because large menus re-render on every cart
 * change; only the selected tile's `count` prop usually differs.
 */
const PosMenuItemTile = memo(function PosMenuItemTile({
  item,
  name,
  locale,
  count,
  largeControls,
  onActivate,
  onDecrement,
}: PosMenuItemTileProps) {
  const t = useTranslations();
  const addLabel = t("pos.item.add", { defaultValue: "Add item" });
  return (
    <div
      className={cn(
        "pos-tile flex min-w-0 flex-col justify-between gap-4 rounded-[var(--radius-md)] border border-line bg-card p-4",
        !item.available && "opacity-60",
      )}
    >
      <button
        type="button"
        disabled={!item.available}
        onClick={() => onActivate(item)}
        data-pos-action="quick-add"
        aria-label={`${name}, ${formatMinor(item.priceMinor, locale)}, ${addLabel}`}
        className="flex min-w-0 flex-col gap-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed"
      >
        <span className="flex items-center gap-2">
          <span
            className={cn(
              "grid size-3 shrink-0 place-items-center rounded-[2px] border",
              item.isVeg ? "border-success text-success" : "border-danger text-danger",
            )}
            aria-label={
              item.isVeg
                ? t("pos.item.veg", { defaultValue: "Vegetarian" })
                : t("pos.item.nonVeg", { defaultValue: "Non-vegetarian" })
            }
          >
            <span className="size-1 rounded-full bg-current" />
          </span>
          <span
            title={name}
            className={cn(
              "line-clamp-2 min-w-0 font-semibold leading-tight text-foreground",
              largeControls ? "text-sm" : "text-xs",
            )}
          >
            {name}
          </span>
          {item.isBestseller && (
            <span className="status-badge status-warning shrink-0 px-1 py-0 text-micro">
              {t("pos.best", { defaultValue: "Bestseller" })}
            </span>
          )}
          {!item.available && (
            <span className="status-badge status-danger shrink-0 px-1 py-0 text-micro">
              {t("pos.item.unavailable", { defaultValue: "Unavailable" })}
            </span>
          )}
        </span>
        <strong className={cn("tabular-nums text-foreground", largeControls ? "text-base" : "text-sm")}>
          {formatMinor(item.priceMinor, locale)}
        </strong>
      </button>

      <div className="flex items-center justify-end gap-2">
        <span className="flex items-center gap-2">
          <button
            type="button"
            aria-label={`${name} - 1`}
            disabled={count === 0}
            onClick={() => onDecrement?.(item)}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-line text-foreground transition-colors hover:border-primary disabled:opacity-30"
          >
            <Minus size={14} aria-hidden />
          </button>
          <span className="min-w-4 text-center text-xs font-semibold tabular-nums">{count}</span>
          <button
            type="button"
            aria-label={`${name} + 1`}
            onClick={() => onActivate(item)}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-line text-foreground transition-colors hover:border-primary hover:bg-surface"
          >
            <Plus size={14} aria-hidden />
          </button>
        </span>
      </div>
    </div>
  );
});

export default PosMenuItemTile;