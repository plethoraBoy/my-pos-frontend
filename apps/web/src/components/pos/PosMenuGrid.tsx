"use client";

import { localizedItemName, type PosMenuItemView } from "@restaurant-pos/pos-core";
import { Skeleton, Tabs, TabsList, TabsTrigger } from "@restaurant-pos/ui";
import { AlertCircle, LoaderCircle, Search, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import type { CategoryRecord } from "@/hooks/usePosData";
import PosMenuItemTile from "./PosMenuItemTile";

/** Chunk size keeps the DOM small on large catalogues without a virtualizer. */
const PAGE_SIZE = 64;



export interface PosMenuGridProps {
  items: PosMenuItemView[];
  categories: CategoryRecord[];
  categoryId?: string;
  onCategoryChange: (id?: string) => void;
  search: string;
  onSearchChange: (value: string) => void;
  loading: boolean;
  error?: boolean;
  onRetry?: () => void;
  /** Server-side lookup is intentionally absent; the terminal matches locally. */
  onBarcode?: (code: string) => void;
  barcodeMessage?: string | null;
  categoryCounts?: { all: number; byCategory: Record<string, number> };
  onSelect: (item: PosMenuItemView) => void;
  /** Immediate add for items that need no choices; falls back to onSelect. */
  onQuickAdd?: (item: PosMenuItemView) => void;
  onDecrement?: (item: PosMenuItemView) => void;
  cartCounts: Record<string, number>;
  largeControls?: boolean;
  className?: string;
}

export default function PosMenuGrid({
  items,
  categories,
  categoryId,
  onCategoryChange,
  search,
  onSearchChange,
  loading,
  error = false,
  onRetry,
  onBarcode,
  barcodeMessage,
  categoryCounts,
  onSelect,
  onQuickAdd,
  onDecrement,
  cartCounts,
  largeControls = false,
  className,
}: PosMenuGridProps) {
  const t = useTranslations();
  const locale = useLocale();
  // Deriving the page from a filter key avoids a setState-in-effect cascade.
  const filterKey = `${categoryId}|${search}`;
  const [pageState, setPageState] = useState({ key: filterKey, count: PAGE_SIZE });
  const visibleCount = pageState.key === filterKey ? pageState.count : PAGE_SIZE;

  // The desktop keyboard-wedge scanner reports codes over the validated bridge.
  useEffect(() => {
    const scanner = (
      window as Window & {
        posDesktop?: { scanner?: { onScan(listener: (event: { code?: string }) => void): () => void } };
      }
    ).posDesktop?.scanner;
    if (!scanner?.onScan) return;
    return scanner.onScan((event) => {
      const code = typeof event?.code === "string" ? event.code.trim() : "";
      if (code) onBarcode?.(code);
    });
  }, [onBarcode]);

  const visibleItems = useMemo(() => items.slice(0, visibleCount), [items, visibleCount]);
  const hiddenCount = Math.max(0, items.length - visibleItems.length);
  const activate = useCallback(
    (item: PosMenuItemView) => (onQuickAdd ?? onSelect)(item),
    [onQuickAdd, onSelect],
  );

  const countLabel = (id: string | undefined) => {
    const count = !id ? (categoryCounts?.all ?? items.length) : (categoryCounts?.byCategory[id] ?? 0);
    // An empty catalogue must read "All", never "All0".
    return count > 0 ? String(count) : null;
  };

  const tileGrid = largeControls
    ? "grid-cols-2 md:grid-cols-3 xl:grid-cols-4"
    : "grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5";

  return (
    <section
      aria-label={t("pos.title", { defaultValue: "Point of sale" })}
      className={cn("flex min-h-0 min-w-0 flex-col gap-4", className)}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-base font-semibold text-foreground">
          {t("pos.menu.title", { defaultValue: "Menu" })}
        </h2>
        <div className="flex min-w-0 flex-1 items-center gap-4 sm:max-w-xl sm:justify-end">
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-[var(--radius-md)] border border-line bg-card px-3 transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
            <Search size={15} aria-hidden className="shrink-0 text-muted" />
            <input
              data-pos-search
              type="search"
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder={t("pos.searchPlaceholder", { defaultValue: "Search items..." })}
              aria-label={t("pos.searchPlaceholder", { defaultValue: "Search items..." })}
              className={cn(
                "min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted",
                largeControls ? "h-11" : "h-10",
              )}
            />
            {search && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label={t("common.actions.clear", { defaultValue: "Clear search" })}
                className="btn-ghost -mr-1 grid size-7 shrink-0 place-items-center rounded-[var(--radius-sm)] p-0"
              >
                <X size={14} aria-hidden />
              </button>
            )}
          </label>
        </div>
      </div>

      {barcodeMessage && (
        <p className="text-caption font-medium text-danger" role="status" aria-live="polite">
          {barcodeMessage}
        </p>
      )}

      <Tabs
        value={categoryId ?? ""}
        onValueChange={(value) => onCategoryChange(value || undefined)}
        variant="secondary"
        align="start"
        className="min-h-0"
      >
        <TabsList
          label={t("pos.categories", { defaultValue: "Categories" })}
          className="mb-2 min-h-0 w-full gap-4 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <TabsTrigger
            value=""
            className={cn(
              "shrink-0 justify-center rounded-full px-4 py-2",
              largeControls ? "h-11 text-sm" : "h-9 text-xs",
            )}
          >
            {t("pos.all", { defaultValue: "All" })}
            {countLabel(undefined) ? (
              <span className="ml-1.5 text-[11px] tabular-nums opacity-70" aria-hidden>
                {countLabel(undefined)}
              </span>
            ) : null}
          </TabsTrigger>
          {categories.map((category) => {
            const count = categoryCounts?.byCategory[category.id] ?? 0;
            return (
              <TabsTrigger
                key={category.id}
                value={category.id}
                data-empty={count === 0 ? "true" : undefined}
                title={count === 0 ? t("common.states.noResults", { defaultValue: "No items" }) : undefined}
                className={cn(
                  "shrink-0 justify-center rounded-full px-4 py-2",
                  largeControls ? "h-11 text-sm" : "h-9 text-xs",
                )}
              >
                <span className="truncate">
                  {locale.startsWith("ta") && category.nameTa ? category.nameTa : category.name}
                </span>
                <span className={cn("ml-1.5 text-[11px] tabular-nums", count === 0 ? "opacity-50" : "opacity-70")} aria-hidden>
                  {count}
                </span>
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>

      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        {error ? (
          <div
            className="flex min-h-64 flex-col items-center justify-center gap-2 rounded-[var(--radius-lg)] border border-danger bg-danger-bg p-6 text-center text-danger"
            role="alert"
          >
            <AlertCircle size={18} aria-hidden />
            <p className="text-sm font-semibold">
              {t("common.states.error", { defaultValue: "Could not load the menu" })}
            </p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="btn-secondary h-11 px-4 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                {t("common.actions.retry", { defaultValue: "Retry" })}
              </button>
            )}
          </div>
        ) : loading ? (
          <div className={cn("grid gap-6", tileGrid)} role="status" aria-label={t("common.states.loading", { defaultValue: "Loading menu" })}>
            {Array.from({ length: 8 }, (_, index) => (
              <div key={index} className="space-y-2 rounded-[var(--radius-lg)] border border-line bg-card p-2" aria-hidden>
                <Skeleton className="mx-auto size-20 rounded-full" />
                <Skeleton className="h-3 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            ))}
            <LoaderCircle className="sr-only" aria-hidden />
          </div>
        ) : items.length === 0 ? (
          <div className="flex min-h-64 flex-col items-center justify-center gap-2 rounded-[var(--radius-lg)] border border-dashed border-line bg-card p-6 text-center text-muted">
            <p className="text-sm font-semibold">
              {t("common.states.noResults", { defaultValue: "No items match this filter" })}
            </p>
          </div>
        ) : (
          <>
            <div className={cn("grid gap-6", tileGrid)}>
              {visibleItems.map((item) => (
                <PosMenuItemTile
                  key={item.id}
                  item={item}
                  name={localizedItemName(item, locale)}
                  locale={locale}
                  count={cartCounts[item.id] ?? 0}
                  onDecrement={onDecrement}
                  largeControls={largeControls}
                  onActivate={activate}
                />
              ))}
            </div>
            {hiddenCount > 0 && (
              <div className="flex justify-center py-3">
                <button
                  type="button"
                  onClick={() => setPageState({ key: filterKey, count: visibleCount + PAGE_SIZE })}
                  className="btn-secondary h-11 min-w-44 px-4 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  aria-label={t("pos.menu.loadMore", { defaultValue: "Load more items" })}
                >
                  {t("pos.menu.loadMore", { defaultValue: "Load more" })} · {hiddenCount}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
