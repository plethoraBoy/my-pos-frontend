import * as React from "react";
import { cn } from "@/lib/cn";

type Span = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

type BentoCardProps = {
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  footer?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  contentClassName?: string;
  colSpan?: Span;
  rowSpan?: 1 | 2 | 3;
  loading?: boolean;
  error?: React.ReactNode;
  empty?: React.ReactNode;
  isEmpty?: boolean;
  interactive?: boolean;
  tone?: "default" | "primary" | "success" | "warning" | "danger";
};

const colSpanClass: Record<Span, string> = {
  1: "sv-span-1", 2: "sv-span-2", 3: "sv-span-3", 4: "sv-span-4", 5: "sv-span-5", 6: "sv-span-6",
  7: "sv-span-7", 8: "sv-span-8", 9: "sv-span-9", 10: "sv-span-10", 11: "sv-span-11", 12: "sv-span-12",
};
const rowSpanClass: Record<1 | 2 | 3, string> = { 1: "sv-row-1", 2: "sv-row-2", 3: "sv-row-3" };
const toneClass: Record<NonNullable<BentoCardProps["tone"]>, string> = {
  default: "",
  primary: "border-primary/20 bg-[color-mix(in_srgb,var(--primary)_4%,var(--card))]",
  success: "border-success/20 bg-[color-mix(in_srgb,var(--success)_4%,var(--card))]",
  warning: "border-warning/20 bg-[color-mix(in_srgb,var(--warning)_5%,var(--card))]",
  danger: "border-danger/20 bg-[color-mix(in_srgb,var(--danger)_4%,var(--card))]",
};

export function BentoGrid({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("sv-bento", className)} {...props}>
      {children}
    </div>
  );
}

export function BentoCard({
  title,
  description,
  action,
  footer,
  children,
  className,
  contentClassName,
  colSpan,
  rowSpan = 1,
  loading,
  error,
  empty,
  isEmpty,
  interactive,
  tone = "default",
}: BentoCardProps) {
  return (
    <section
      className={cn(
        "sv-bento-card",
        colSpan ? colSpanClass[colSpan] : null,
        rowSpanClass[rowSpan],
        interactive && "sv-bento-card--interactive",
        toneClass[tone],
        className,
      )}
    >
      {(title || description || action) ? (
        <div className="sv-card-head">
          <div className="min-w-0">
            {title ? <h3 className="sv-card-title">{title}</h3> : null}
            {description ? <p className="sv-card-note">{description}</p> : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      ) : null}

      <div className={cn("min-w-0 flex-1", contentClassName)}>
        {loading ? <BentoSkeleton /> : error ? <BentoState tone="danger" message={error} /> : isEmpty ? <BentoState message={empty ?? "No data"} /> : children}
      </div>

      {footer ? <div className="mt-auto border-t border-line pt-3 text-xs text-muted">{footer}</div> : null}
    </section>
  );
}

function BentoSkeleton() {
  return (
    <div className="space-y-3" aria-hidden="true">
      <div className="sv-skeleton h-4 w-1/3" />
      <div className="sv-skeleton h-8 w-2/3" />
      <div className="sv-skeleton h-20 w-full" />
    </div>
  );
}

function BentoState({ message, tone = "muted" }: { message: React.ReactNode; tone?: "muted" | "danger" }) {
  return (
    <div className={cn("flex min-h-24 items-center justify-center rounded-[var(--radius-md)] border border-dashed border-line px-4 py-6 text-center text-sm", tone === "danger" ? "text-danger" : "text-muted")}>
      {message}
    </div>
  );
}

export function BentoMetricCard({
  label,
  value,
  delta,
  icon,
  hint,
  className,
  ...props
}: Omit<BentoCardProps, "title" | "children"> & {
  label: React.ReactNode;
  value: React.ReactNode;
  delta?: React.ReactNode;
  icon?: React.ReactNode;
  hint?: React.ReactNode;
}) {
  return (
    <BentoCard className={className} {...props}>
      <div className="flex items-start justify-between gap-3">
        <p className="sv-card-label">{label}</p>
        {icon ? <span className="sv-card-icon">{icon}</span> : null}
      </div>
      <p className="sv-metric sv-metric--sm mt-3">{value}</p>
      {(delta || hint) ? <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">{delta}{hint}</div> : null}
    </BentoCard>
  );
}

export function BentoChartCard(props: BentoCardProps) {
  return <BentoCard {...props} contentClassName={cn("min-h-[220px]", props.contentClassName)} />;
}
export function BentoTableCard(props: BentoCardProps) {
  return <BentoCard {...props} contentClassName={cn("overflow-auto", props.contentClassName)} />;
}
export function BentoStatusCard(props: BentoCardProps) {
  return <BentoCard {...props} />;
}
export function BentoActionCard(props: BentoCardProps) {
  return <BentoCard interactive {...props} />;
}
export function BentoListCard(props: BentoCardProps) {
  return <BentoCard {...props} />;
}
export function BentoProfileCard(props: BentoCardProps) {
  return <BentoCard {...props} />;
}
export function BentoNotificationCard(props: BentoCardProps) {
  return <BentoCard {...props} />;
}
export function BentoAnalyticsCard(props: BentoCardProps) {
  return <BentoCard {...props} />;
}
export function BentoOrderCard(props: BentoCardProps) {
  return <BentoCard {...props} />;
}
export function BentoProductCard(props: BentoCardProps) {
  return <BentoCard interactive {...props} />;
}
