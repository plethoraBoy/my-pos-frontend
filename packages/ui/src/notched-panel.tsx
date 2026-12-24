import * as React from "react";
import { cn } from "./cn";

export interface NotchedPanelProps extends React.HTMLAttributes<HTMLElement> {
  title?: string;
  actions?: React.ReactNode;
  notch?: React.ReactNode;
}

export function NotchedPanel({ title, actions, notch, className, children, ...props }: NotchedPanelProps) {
  return (
    <section className={cn("relative rounded-[32px] border border-[var(--border)] bg-[var(--surface)] p-5 pt-8", className)} {...props}>
      {notch ? (
        <div className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-2 shadow-none">
          {notch}
        </div>
      ) : null}
      {(title || actions) ? (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          {title ? <h2 className="text-[18px] font-medium tracking-[-0.01em] text-[var(--foreground)]">{title}</h2> : <span />}
          {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}
