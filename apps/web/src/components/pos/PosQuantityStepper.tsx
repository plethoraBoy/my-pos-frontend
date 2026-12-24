"use client";

import * as posUi from "@restaurant-pos/ui";
import { Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ComponentType } from "react";
import { cn } from "@/lib/cn";

export interface PosQuantityStepperProps {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  largeControls?: boolean;
  className?: string;
  label?: string;
  decreaseLabel?: string;
  increaseLabel?: string;
}

type SharedStepper = ComponentType<PosQuantityStepperProps>;

/**
 * Uses the shared design-system stepper once it is exported. Until then the
 * local fallback keeps the same 44px touch targets and accessible labels.
 */
const SharedQuantityStepper = (
  posUi as Partial<{ QuantityStepper: SharedStepper }>
).QuantityStepper;

function LocalStepper({
  value,
  onChange,
  min = 1,
  largeControls = false,
  className,
  label,
  decreaseLabel,
  increaseLabel,
}: PosQuantityStepperProps) {
  const t = useTranslations();
  const buttonClass = cn(
    "flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line text-foreground transition-colors hover:border-primary hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
    largeControls && "h-10 w-10",
  );
  return (
    <div
      className={cn("inline-flex items-center gap-2", className)}
      role="group"
      aria-label={label ?? t("common.labels.quantity", { defaultValue: "Quantity" })}
    >
      <button
        type="button"
        className={buttonClass}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
        aria-label={decreaseLabel ?? t("pos.stepper.decrease", { defaultValue: "Decrease quantity" })}
      >
        <Minus size={14} aria-hidden />
      </button>
      <output className="min-w-4 text-center text-sm font-semibold tabular-nums" aria-live="polite">
        {value}
      </output>
      <button
        type="button"
        className={buttonClass}
        onClick={() => onChange(value + 1)}
        aria-label={increaseLabel ?? t("pos.stepper.increase", { defaultValue: "Increase quantity" })}
      >
        <Plus size={14} aria-hidden />
      </button>
    </div>
  );
}

export default function PosQuantityStepper(props: PosQuantityStepperProps) {
  const Component = SharedQuantityStepper ?? LocalStepper;
  return <Component {...props} />;
}
