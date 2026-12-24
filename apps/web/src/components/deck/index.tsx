"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { PageHeader, PageSection } from "@/components/layout/PagePrimitives";
import { Tabs, TabsList, TabsTrigger } from "@restaurant-pos/ui";

type StatusTone = "ready" | "pending" | "preparing" | "completed" | "cancelled" | "paid" | "failed" | "active" | "neutral";

export function DeckHead({
  eyebrow,
  title,
  description,
  actions,
  meta,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <PageHeader
      eyebrow={eyebrow}
      title={title}
      subtitle={description}
      meta={meta}
      actions={actions ? <div className="deck-actions">{actions}</div> : undefined}
      className="deck-head"
    />
  );
}

export function DeckPanel({
  title,
  eyebrow,
  actions,
  children,
  flush = false,
  className,
  bodyClassName,
}: {
  title?: string;
  eyebrow?: string;
  actions?: ReactNode;
  children: ReactNode;
  flush?: boolean;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <PageSection
      title={title}
      eyebrow={eyebrow}
      actions={actions}
      className={cn("deck-section", className)}
      surfaceClassName="deck-panel"
    >
      <div className={cn("deck-panel__body", flush && "deck-panel__body--flush", bodyClassName)}>
        {children}
      </div>
    </PageSection>
  );
}

export function DeckMetric({
  label,
  value,
  note,
  className,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("deck-metric", className)}>
      <span className="deck-metric__label">{label}</span>
      <span className="deck-metric__value">{value}</span>
      {note ? <span className="deck-metric__note">{note}</span> : null}
    </div>
  );
}

export function DeckStatus({ tone = "neutral", children }: { tone?: StatusTone; children: ReactNode }) {
  return <span className={cn("deck-status", tone !== "neutral" && `deck-status--${tone}`)}>{children}</span>;
}

export function DeckSegmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <Tabs
      value={value}
      onValueChange={(next) => onChange(next as T)}
      className="deck-tabs"
    >
      <TabsList label={label} className="deck-segmented">
        {options.map((option) => (
          <TabsTrigger key={option.value} value={option.value}>
            {option.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

export function DeckEmpty({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="deck-empty">
      <strong>{title}</strong>
      {detail ? <span>{detail}</span> : null}
    </div>
  );
}

export function DeckTimeline({
  items,
}: {
  items: ReadonlyArray<{ id: string; time: string; label: string; detail?: string }>;
}) {
  if (items.length === 0) return <DeckEmpty title="No activity yet" />;
  return (
    <div className="deck-timeline">
      {items.map((item) => (
        <div className="deck-timeline__item" key={item.id}>
          <span className="deck-timeline__time">{item.time}</span>
          <span className="deck-timeline__dot" aria-hidden />
          <span className="min-w-0">
            <span className="block font-medium">{item.label}</span>
            {item.detail ? <span className="block text-muted">{item.detail}</span> : null}
          </span>
        </div>
      ))}
    </div>
  );
}
