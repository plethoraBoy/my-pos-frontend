import * as React from "react";
import { cn } from "./cn";

export type FlowTone = "done" | "active" | "pending" | "default";

export interface FlowStep {
  id: string;
  label: string;
  tone?: FlowTone;
  meta?: string;
}

export function FlowBoard({ steps, className }: { steps: FlowStep[]; className?: string }) {
  return (
    <div className={cn("overflow-x-auto", className)}>
      <div className="flex min-w-max items-start gap-0 px-2 py-4">
        {steps.map((step, index) => {
          const tone = step.tone ?? "default";
          const solid = tone === "done" || tone === "active";
          const color = tone === "done" ? "var(--success)" : tone === "active" || tone === "pending" ? "var(--danger)" : "var(--border)";
          const dashed = tone === "pending";
          return (
            <React.Fragment key={step.id}>
              <div className="flex w-36 shrink-0 flex-col items-center gap-3 text-center">
                <div className="grid size-16 place-items-center rounded-[24px] border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)]">
                  <span className="text-sm font-medium">{index + 1}</span>
                </div>
                <div>
                  <p className="text-sm font-medium text-[var(--foreground)]">{step.label}</p>
                  {step.meta ? <p className="mt-1 text-xs text-[var(--muted)]">{step.meta}</p> : null}
                </div>
              </div>
              {index < steps.length - 1 ? (
                <div className="mt-8 flex min-w-10 flex-1 items-center" aria-hidden>
                  <span className="h-2 w-2 rounded-full" style={{ background: color }} />
                  <span className="h-px flex-1" style={{ borderTop: `2px ${dashed ? "dashed" : "solid"} ${color}`, opacity: solid || dashed ? 1 : 0.5 }} />
                  <span className="h-2 w-2 rounded-full" style={{ background: color }} />
                </div>
              ) : null}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}
