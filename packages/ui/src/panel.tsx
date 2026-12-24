import * as React from "react";
import { cn } from "./cn";

export interface PanelProps extends React.HTMLAttributes<HTMLElement> {
  title?: string;
  eyebrow?: string;
  actions?: React.ReactNode;
  children?: React.ReactNode;
}

export function Panel({ title, eyebrow, actions, children, className, ...props }: PanelProps) {
  return (
    <section className={cn("rounded-[32px] border border-[var(--border)] bg-[var(--surface)] p-5 backdrop-blur-[2px]", className)} {...props}>
      {(title || eyebrow || actions) ? (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {eyebrow ? <p className="mb-1 text-[12px] font-medium text-[var(--muted)]">{eyebrow}</p> : null}
            {title ? <h2 className="text-[18px] font-medium tracking-[-0.01em] text-[var(--foreground)]">{title}</h2> : null}
          </div>
          {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}
