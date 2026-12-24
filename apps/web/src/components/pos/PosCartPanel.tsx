"use client";

import {
  formatMinor,
  minorToRupeeInput,
  parseRupeesToMinor,
  type OrderTotals,
} from "@restaurant-pos/pos-core";
import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useMemo, useState } from "react";
import { ConfirmationDialog } from "@/components/common/ConfirmationDialog";

import { cn } from "@/lib/cn";
import type { FloorRecord } from "@/hooks/usePosData";
import { selectCart, useCartSelector, type ChargeAmountKey } from "@/store/cartStore";
import PosCartLine from "./PosCartLine";
import type { PrintableTicket } from "@/lib/pos/kot";

export interface PosCartPanelProps {
  locale: string;
  floors: FloorRecord[];
  totals: OrderTotals | null;
  placing: boolean;
  onPlaceOrder: () => void;
  onHold: () => void;
  onClear: () => void;
  largeControls?: boolean;
  activeDraftLabel?: string;
  orderNumber?: string;
  lastTicket?: PrintableTicket;
  onPrintKot?: () => void | Promise<void>;
  className?: string;
}

export default function PosCartPanel({
  locale,
  floors,
  totals,
  placing,
  onPlaceOrder,
  onHold,
  onClear,
  largeControls = false,
  activeDraftLabel,
  orderNumber,
  lastTicket,
  onPrintKot,
  className,
}: PosCartPanelProps) {
  const t = useTranslations();
  const cart = useCartSelector(selectCart);
  const [confirmClear, setConfirmClear] = useState(false);

  const itemCount = useMemo(
    () => cart.lines.reduce((sum, line) => sum + line.quantity, 0),
    [cart.lines],
  );
  const selectedTable = useMemo(
    () => floors.flatMap((floor) => floor.tables ?? []).find((table) => table.id === cart.tableId),
    [floors, cart.tableId],
  );
  const subtotalMinor = totals?.subtotalMinor ?? 0;
  const totalMinor = totals?.totalMinor ?? 0;
  const discountInvalid = cart.charges.orderDiscountMinor > subtotalMinor;
  const canPrintKot = cart.lines.length > 0 || (lastTicket?.lines.length ?? 0) > 0;

  const changeQuantity = useCallback(
    (key: string, next: number) => cart.changeQuantity(key, next),
    [cart],
  );
  const removeLine = useCallback((key: string) => cart.removeLine(key), [cart]);
  const setLineDiscount = useCallback(
    (key: string, discountMinor: number) => {
      const line = cart.lines.find((entry) => entry.key === key);
      if (!line) return;
      // cartStore has no dedicated discount action; replacing the line keeps
      // the existing persisted shape and the existing order contract intact.
      cart.removeLine(key);
      cart.addLine({ ...line, discountMinor: Math.max(0, Math.floor(discountMinor)) });
    },
    [cart],
  );

  const chargeFields: Array<{ key: ChargeAmountKey; label: string }> = [
    { key: "orderDiscountMinor", label: t("pos.cart.discount") },
    { key: "serviceChargeMinor", label: t("pos.cart.serviceCharge") },
    { key: "deliveryChargeMinor", label: t("pos.cart.deliveryCharge") },
  ];

  const clearDescription = t("pos.cart.clearConfirm", {
    defaultValue: "This also deletes the linked held draft, if one is active.",
  });

  const orderLabel = orderNumber
    ? t("pos.cart.orderNumber", { number: orderNumber, defaultValue: "Order #{number}" })
    : selectedTable
      ? t("pos.cart.tableNumber", { number: selectedTable.number, defaultValue: "Table #{number}" })
      : t(`pos.orderTypes.${cart.orderType.toLowerCase().replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())}`, {
          defaultValue: cart.orderType.replace(/_/g, " "),
        });

  return (
    <>
      <aside aria-label={t("pos.cart.title")} className={cn("card flex min-h-0 min-w-0 flex-col", className)}>
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-line p-4">
          <div className="min-w-0 flex flex-col gap-1">
            <h2 className="truncate text-sm font-semibold text-foreground">{orderLabel}</h2>
            <p className="text-caption text-muted">
              {itemCount > 0
                ? t("pos.cart.itemsCount", { count: itemCount, defaultValue: "{count} items" })
                : t("pos.cart.newOrder", { defaultValue: "New order" })}
            </p>
          </div>
          <button
            type="button"
            disabled={cart.lines.length === 0 && !cart.notes}
            onClick={() => setConfirmClear(true)}
            aria-label={t("pos.cart.clear")}
            className="btn-ghost grid size-9 shrink-0 place-items-center p-0 text-muted hover:text-danger disabled:opacity-40"
          >
            <Trash2 size={16} aria-hidden />
          </button>
        </header>

        <div
          className="flex min-h-[6rem] flex-1 flex-col gap-3 overflow-y-auto bg-background p-4"
          role="region"
          aria-label={t("pos.cart.orderedItems", { defaultValue: "Ordered items" })}
          tabIndex={0}
        >
          {cart.lines.length === 0 ? (
            <div className="flex min-h-28 flex-col items-center justify-center gap-2 rounded-[var(--radius-md)] border border-dashed border-line bg-card p-5 text-center text-muted">
              <p className="text-sm font-medium">{t("pos.cart.empty")}</p>
            </div>
          ) : (
            cart.lines.map((line) => (
              <PosCartLine
                key={line.key}
                line={line}
                locale={locale}
                largeControls={largeControls}
                onQuantity={changeQuantity}
                onRemove={removeLine}
                onDiscount={setLineDiscount}
              />
            ))
          )}
        </div>

        <div className="shrink-0 border-t border-line bg-card">
          <div className="space-y-2 p-3">
            <details className="group rounded-[var(--radius-md)] border border-line">
              <summary className="cursor-pointer px-3 py-2 text-caption font-medium text-muted select-none">
                {t("pos.cart.details", { defaultValue: "Notes and charges" })}
              </summary>
              <div className="space-y-3 border-t border-line p-3">
                <label className="block">
                  <span className="field-label">{t("pos.cart.notes")}</span>
                  <textarea
                    className="control-input h-auto min-h-[2.5rem] resize-none py-2 text-sm"
                    value={cart.notes}
                    maxLength={1000}
                    onChange={(event) => cart.setNotes(event.target.value)}
                    placeholder={t("pos.cart.specialInstructions")}
                    aria-label={t("pos.cart.notes")}
                    rows={2}
                  />
                </label>

                <div className="grid grid-cols-3 gap-2">
                  {chargeFields.map(({ key, label }) => (
                    <label key={key} className="space-y-1">
                      <span className="truncate text-[11px] font-medium text-muted">{label}</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        value={minorToRupeeInput(cart.charges[key])}
                        onChange={(event) => cart.setCharge(key, parseRupeesToMinor(event.target.value))}
                        aria-label={label}
                        aria-invalid={key === "orderDiscountMinor" && discountInvalid}
                        aria-describedby={key === "orderDiscountMinor" && discountInvalid ? "pos-discount-error" : undefined}
                        className="control-input h-9 w-full px-2 text-right text-xs font-semibold tabular-nums"
                      />
                    </label>
                  ))}
                </div>
                {discountInvalid && (
                  <p id="pos-discount-error" className="text-caption font-medium text-danger" role="alert">
                    {t("pos.cart.discountExceedsSubtotal", {
                      max: minorToRupeeInput(subtotalMinor),
                      defaultValue: "Discount cannot exceed the subtotal ({max}).",
                    })}
                  </p>
                )}
              </div>
            </details>

            <div className="space-y-1 rounded-[var(--radius-md)] bg-surface px-3 py-2.5">
              <div className="flex w-full items-center justify-between gap-2 text-xs text-muted">
                <span>{t("pos.cart.subtotal")}</span>
                <span className="font-medium tabular-nums text-foreground">{formatMinor(subtotalMinor, locale)}</span>
              </div>
              {(totals?.discountMinor ?? 0) > 0 && (
                <div className="flex w-full items-center justify-between gap-2 text-xs text-success">
                  <span>{t("pos.cart.discount")}</span>
                  <span className="font-medium tabular-nums">−{formatMinor(totals?.discountMinor ?? 0, locale)}</span>
                </div>
              )}
              {(totals?.taxMinor ?? 0) > 0 && (
                <div className="flex w-full items-center justify-between gap-2 text-xs text-muted">
                  <span>{t("pos.cart.tax")}</span>
                  <span className="font-medium tabular-nums text-foreground">{formatMinor(totals?.taxMinor ?? 0, locale)}</span>
                </div>
              )}
              {(totals?.serviceChargeMinor ?? 0) > 0 && (
                <div className="flex w-full items-center justify-between gap-2 text-xs text-muted">
                  <span>{t("pos.cart.serviceCharge")}</span>
                  <span className="font-medium tabular-nums text-foreground">{formatMinor(totals?.serviceChargeMinor ?? 0, locale)}</span>
                </div>
              )}
              {(totals?.deliveryChargeMinor ?? 0) > 0 && (
                <div className="flex w-full items-center justify-between gap-2 text-xs text-muted">
                  <span>{t("pos.cart.deliveryCharge")}</span>
                  <span className="font-medium tabular-nums text-foreground">{formatMinor(totals?.deliveryChargeMinor ?? 0, locale)}</span>
                </div>
              )}
              <div className="mt-1 flex w-full items-end justify-between gap-2 border-t border-line pt-2">
                <span className="text-sm font-semibold text-foreground">{t("pos.cart.totalPayable", { defaultValue: "Total" })}</span>
                <strong className="text-lg font-semibold tabular-nums text-foreground" aria-live="polite">
                  {formatMinor(totalMinor, locale)}
                </strong>
              </div>
            </div>
          </div>

          <div className="grid w-full grid-cols-2 gap-3 border-t border-line p-4">
            <button
              type="button"
              data-pos-pay="true"
              disabled={cart.lines.length === 0 || placing || discountInvalid}
              onClick={onPlaceOrder}
              className={cn(
                "btn-primary col-span-2 min-h-11 w-full justify-between px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                largeControls && "min-h-12",
              )}
            >
              <span>{placing ? t("common.states.loading") : t("pos.cart.placeOrder")}</span>
              {!placing && <span className="tabular-nums">{formatMinor(totalMinor, locale)}</span>}
            </button>
            <button
              type="button"
              className="btn-secondary col-span-1 min-h-10 w-full px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              disabled={cart.lines.length === 0 || placing}
              onClick={onHold}
              aria-label={t("pos.cart.save", { defaultValue: "Save order" })}
            >
              {t("pos.cart.save", { defaultValue: "Save order" })}
            </button>
            <button
              type="button"
              className="btn-secondary col-span-1 min-h-10 w-full px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              disabled={!canPrintKot || placing}
              onClick={() => void onPrintKot?.()}
              aria-label={t("pos.cart.printKot", { defaultValue: "Print KOT" })}
            >
              {t("pos.cart.printKot", { defaultValue: "Print KOT" })}
            </button>
          </div>
        </div>
      </aside>

      <ConfirmationDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        onConfirm={() => {
          onClear();
          setConfirmClear(false);
        }}
        title={`${t("pos.cart.clear")}?`}
        description={clearDescription}
        recordName={activeDraftLabel ?? t("pos.cart.title")}
        recordId={activeDraftLabel ? "active-draft" : "current-cart"}
        module={t("pos.cart.title")}
        level="warning"
        confirmLabel={t("pos.cart.clear")}
        cancelLabel={t("common.actions.cancel")}
        closeLabel={t("common.actions.close")}
      />
    </>
  );
}
