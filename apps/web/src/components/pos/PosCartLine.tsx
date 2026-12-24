"use client";

import {
  formatMinor,
  lineTotalMinor,
  localizedItemName,
  minorToRupeeInput,
  parseRupeesToMinor,
  type PosCartLine as CartLine,
} from "@restaurant-pos/pos-core";
import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { memo, useState } from "react";
import { cn } from "@/lib/cn";
import PosQuantityStepper from "./PosQuantityStepper";

export interface PosCartLineProps {
  line: CartLine;
  locale: string;
  largeControls: boolean;
  onQuantity: (key: string, next: number) => void;
  onRemove: (key: string) => void;
  onDiscount: (key: string, discountMinor: number) => void;
}

/** One cart row; memoized so editing one line does not repaint the whole cart. */
const PosCartLine = memo(function PosCartLine({
  line,
  locale,
  largeControls,
  onQuantity,
  onRemove,
  onDiscount,
}: PosCartLineProps) {
  const t = useTranslations();
  const [discountDraft, setDiscountDraft] = useState<string | null>(null);
  const name = localizedItemName(line, locale);
  const grossMinor = lineTotalMinor(line);
  const discountMinor = line.discountMinor ?? 0;
  const discountValue = discountDraft ?? minorToRupeeInput(discountMinor);
  const discountTooLarge = parseRupeesToMinor(discountValue) > grossMinor;

  return (
    <article className="flex min-w-0 flex-col gap-3 border-b border-line p-4 transition-colors last:border-b-0">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 title={name} className="truncate text-sm font-medium text-foreground">
            {name}
          </h3>
          {(line.variantName || line.addonNames.length > 0 || line.notes) && (
            <p className="mt-1 truncate text-caption text-muted">
              {[line.variantName, ...line.addonNames, line.notes].filter(Boolean).join(" · ")}
            </p>
          )}
        </div>
        <button
          type="button"
          className="btn-ghost grid size-8 shrink-0 place-items-center p-0 text-muted hover:text-danger"
          onClick={() => onRemove(line.key)}
          aria-label={t("pos.cart.removeLine", { name, defaultValue: "Remove {name}" })}
        >
          <Trash2 size={14} aria-hidden />
        </button>
      </div>

      <div className="mt-2 flex items-center justify-between gap-3">
        <PosQuantityStepper
          value={line.quantity}
          min={1}
          largeControls={largeControls}
          label={t("common.labels.quantity", { defaultValue: "Quantity" })}
          decreaseLabel={t("pos.stepper.decrease", { defaultValue: "Decrease quantity" })}
          increaseLabel={t("pos.stepper.increase", { defaultValue: "Increase quantity" })}
          onChange={(next) => onQuantity(line.key, next - line.quantity)}
        />
        <div className="text-right">
          <div className="text-sm font-semibold tabular-nums text-foreground" aria-live="polite">
            {formatMinor(grossMinor - discountMinor, locale)}
          </div>
          {discountMinor > 0 && (
            <div className="text-[11px] tabular-nums text-success">-{formatMinor(discountMinor, locale)}</div>
          )}
        </div>
      </div>

      <label className="mt-2 flex w-full flex-col gap-1 text-caption text-muted">
        <span>{t("pos.cart.lineDiscount", { defaultValue: "Discount" })}</span>
        <input
          type="number"
          min="0"
          max={minorToRupeeInput(grossMinor)}
          step="0.01"
          inputMode="decimal"
          value={discountValue}
          onChange={(event) => {
            const value = event.target.value;
            setDiscountDraft(value);
            const minor = parseRupeesToMinor(value);
            if (minor <= grossMinor) onDiscount(line.key, minor);
          }}
          onBlur={() => setDiscountDraft(null)}
          aria-invalid={discountTooLarge}
          aria-label={t("pos.cart.lineDiscountFor", { name, defaultValue: "Discount for {name}" })}
          className={cn(
            "mt-2 h-9 w-full rounded-[var(--radius-sm)] border border-line bg-surface p-2 text-right text-xs tabular-nums text-foreground outline-none focus:border-primary",
            discountTooLarge && "border-danger text-danger",
          )}
        />
      </label>
      {discountTooLarge && (
        <p className="mt-1 text-caption text-danger" role="alert">
          {t("pos.cart.discountTooLarge", { max: minorToRupeeInput(grossMinor), defaultValue: "Discount cannot exceed {max}" })}
        </p>
      )}
    </article>
  );
});

export default PosCartLine;
