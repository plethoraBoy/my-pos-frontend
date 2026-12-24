import * as React from "react";
import { Check, Plus } from "lucide-react";
import { cn } from "./cn";

export type StepStatus = "done" | "active" | "pending";

export function StepRow({ title, subtitle, status, avatar }: { title: string; subtitle?: string; status: StepStatus; avatar?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-[16px] px-2 py-2">
      <div className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-[rgba(16,20,26,0.08)] text-[var(--foreground)] dark:bg-white/10">
        {avatar ?? <span className="text-sm font-medium">{title.slice(0,1).toUpperCase()}</span>}
      </div>
      <div className="min-w-0 flex-1">
        <p className={cn("truncate text-sm", status === "active" ? "font-semibold text-[var(--foreground)]" : status === "pending" ? "text-[var(--muted)]" : "font-medium text-[var(--foreground)]")}>{title}</p>
        {subtitle ? <p className="truncate text-xs text-[var(--muted)]">{subtitle}</p> : null}
      </div>
      <div className="shrink-0">
        {status === "done" ? (
          <span className="inline-flex items-center gap-1 text-[var(--foreground)]"><Check size={14} aria-hidden /><Check size={14} aria-hidden className="-ml-2" /></span>
        ) : status === "active" ? (
          <span className="text-sm font-semibold tracking-[0.2em] text-[var(--foreground)]">...</span>
        ) : (
          <span className="grid size-8 place-items-center rounded-full border border-[var(--border)] text-[var(--muted)]"><Plus size={14} aria-hidden /></span>
        )}
      </div>
    </div>
  );
}
