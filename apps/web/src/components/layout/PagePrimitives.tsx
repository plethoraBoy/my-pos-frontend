import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

export function PageFrame({
  children,
  fullBleed = false,
  className,
}: {
  children: ReactNode;
  fullBleed?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn("app-page-frame", fullBleed && "app-page-frame--full-bleed", className)}
      data-full-bleed={fullBleed ? "true" : undefined}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  eyebrow,
  actions,
  meta,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  meta?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("page-header app-page-header", className)}>
      <div className="min-w-0">
        {eyebrow ? <p className="sv-eyebrow app-page-eyebrow">{eyebrow}</p> : null}
        <h1 className="page-title app-page-title">{title}</h1>
        {subtitle ? <p className="page-subtitle app-page-subtitle">{subtitle}</p> : null}
        {meta ? <div className="app-page-meta deck-command__meta">{meta}</div> : null}
      </div>
      {actions ? <div className="app-page-actions">{actions}</div> : null}
    </header>
  );
}

export function SectionHeading({
  title,
  description,
  eyebrow,
  actions,
  level = 2,
  className,
}: {
  title?: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  level?: 2 | 3;
  className?: string;
}) {
  const Heading = level === 3 ? "h3" : "h2";
  const hasTitle = title !== undefined && title !== null && title !== false;

  return (
    <header className={cn("app-section-heading", className)}>
      <div className="min-w-0">
        {eyebrow ? <p className="app-section-eyebrow">{eyebrow}</p> : null}
        {hasTitle ? (
          <Heading className={cn("app-section-title", level === 3 && "app-section-title--subsection")}>
            {title}
          </Heading>
        ) : null}
        {description ? <p className="app-section-description">{description}</p> : null}
      </div>
      {actions ? <div className="app-section-actions">{actions}</div> : null}
    </header>
  );
}

type PageSectionProps = Omit<HTMLAttributes<HTMLElement>, "title"> & {
  title?: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  surfaceClassName?: string;
  surface?: boolean;
};

export function PageSection({
  title,
  description,
  eyebrow,
  actions,
  children,
  surface = true,
  className,
  surfaceClassName,
  ...sectionProps
}: PageSectionProps) {
  const hasHeading = [title, description, eyebrow, actions].some(
    (value) => value !== undefined && value !== null && value !== false,
  );

  return (
    <section className={cn("app-section", className)} {...sectionProps}>
      {hasHeading ? (
        <SectionHeading title={title} description={description} eyebrow={eyebrow} actions={actions} />
      ) : null}
      {surface ? (
        <div className={cn("app-section__surface", surfaceClassName)}>{children}</div>
      ) : children}
    </section>
  );
}
