import * as React from "react";
import { cn } from "./cn";

export interface DonutSegment { label: string; value: number; color: string; }

export function HalfDonutChart({ segments, totalLabel, className }: { segments: DonutSegment[]; totalLabel?: string; className?: string }) {
  const total = segments.reduce((s, seg) => s + Math.max(0, seg.value), 0) || 1;
  let acc = 0;
  const radius = 42;
  const circumference = Math.PI * radius;
  return (
    <div className={cn("flex flex-col items-center", className)}>
      <div className="relative w-full max-w-[260px]">
        <svg viewBox="0 0 100 56" className="w-full overflow-visible">
          <path d="M 8 50 A 42 42 0 0 1 92 50" fill="none" stroke="rgba(16,20,26,0.08)" strokeWidth="10" pathLength={circumference} />
          {segments.map((seg) => {
            const len = (Math.max(0, seg.value) / total) * circumference;
            const offset = -acc;
            acc += len;
            return <path key={seg.label} d="M 8 50 A 42 42 0 0 1 92 50" fill="none" stroke={seg.color} strokeWidth="10" strokeLinecap="butt" pathLength={circumference} strokeDasharray={`${len} ${circumference - len}`} strokeDashoffset={offset} />;
          })}
        </svg>
        {totalLabel ? (
          <div className="absolute inset-x-0 bottom-0 flex justify-center">
            <div className="grid size-12 place-items-center rounded-full border border-[var(--border)] bg-[var(--card)] text-sm font-medium text-[var(--foreground)]">{totalLabel}</div>
          </div>
        ) : null}
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-2 text-xs text-[var(--muted)]">
        {segments.map((seg) => (
          <span key={seg.label} className="inline-flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: seg.color }} />{seg.label}</span>
        ))}
      </div>
    </div>
  );
}
