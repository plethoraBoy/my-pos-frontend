"use client";

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { ChevronDown, LoaderCircle } from "lucide-react";
import { cn } from "./cn";

/**
 * Canonical button styles for web and desktop. Every action in the shared kit
 * resolves through this one definition so height, padding, icon spacing and
 * interaction states stay in sync. Theme-builder overrides remain token driven.
 */
export const buttonVariants = cva(
  "ui-button relative inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium leading-none outline-none transition-[background-color,border-color,color,transform] duration-150 focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)] disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-[pending=true]:pointer-events-none data-[pending=true]:opacity-[var(--button-loading-opacity,0.7)]",
  {
    variants: {
      variant: {
        primary:
          "border border-transparent bg-primary text-primary-foreground shadow-none hover:bg-[var(--primary-hover)] active:translate-y-px",
        secondary:
          "border border-[var(--border)] bg-[var(--card)] text-foreground hover:bg-[var(--surface)] active:translate-y-px",
        tertiary: "text-muted hover:bg-[var(--surface)] active:bg-[var(--surface)]",
        outline:
          "border border-[var(--border)] bg-transparent text-foreground hover:bg-[var(--surface)] active:bg-[var(--surface)]",
        ghost: "bg-transparent text-foreground hover:bg-[var(--surface)] active:bg-[var(--surface)]",
        danger:
          "border border-transparent bg-[var(--danger)] text-[var(--on-status,#10141A)] hover:brightness-95 active:translate-y-px",
        "danger-soft":
          "bg-[var(--danger-bg)] text-[var(--foreground)] hover:brightness-95",
        destructive:
          "border border-transparent bg-[var(--danger)] text-[var(--on-status,#10141A)] hover:brightness-95 active:translate-y-px",
        "icon-only":
          "border border-[var(--border)] bg-[var(--card)] text-foreground hover:bg-[var(--surface)]",
        split:
          "border border-transparent bg-primary text-primary-foreground hover:bg-[var(--primary-hover)]",
        success:
          "border border-transparent bg-[var(--success)] text-[var(--on-status,#10141A)] hover:brightness-95",
        warning:
          "border border-transparent bg-[var(--warning)] text-[var(--on-status,#10141A)] hover:brightness-95",
        "success-soft":
          "bg-[var(--success-bg)] text-foreground",
        "warning-soft":
          "bg-[var(--warning-bg)] text-foreground",
        loading:
          "border border-transparent bg-primary text-primary-foreground",
      },
      size: {
        sm: "h-9 min-w-9 px-3 text-xs",
        md: "h-11 min-h-11 px-5",
        lg: "h-12 min-h-12 px-6",
        icon: "size-11 min-h-11 min-w-11 p-0",
        "icon-sm": "size-9 min-h-9 min-w-9 p-0",
        "icon-lg": "size-12 min-h-12 min-w-12 p-0",
      },
      fullWidth: {
        true: "w-full",
      },
      pending: {
        true: "",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  }
);

export type ButtonVariant = NonNullable<VariantProps<typeof buttonVariants>["variant"]>;
export type ButtonSize = NonNullable<VariantProps<typeof buttonVariants>["size"]>;

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** Shows a spinner and blocks interaction while work is in flight. */
  isPending?: boolean;
  /** Alias for `isPending`. */
  loading?: boolean;
  /** Alias for `isPending`. */
  isLoading?: boolean;
  /** Square button for a single icon; keeps the label accessible. */
  isIconOnly?: boolean;
  /** Alias for `isIconOnly`. */
  iconOnly?: boolean;
  fullWidth?: boolean;
  /** Adds a separate dropdown/action segment beside the main action. */
  split?: boolean;
  /** Accessible name for the split segment. */
  splitLabel?: string;
  /** Required handler for the split segment; without it no segment is rendered. */
  onSplitClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      fullWidth,
      asChild = false,
      isPending = false,
      loading = false,
      isLoading = false,
      isIconOnly = false,
      iconOnly: iconOnlyProp = false,
      split = false,
      splitLabel,
      onSplitClick,
      disabled,
      children,
      "aria-label": ariaLabel,
      ...props
    },
    ref
  ) => {
    const pending = isPending || loading || isLoading || variant === "loading";
    const explicitIconVariant = variant === "icon-only";
    const showSplit = split || variant === "split";
    const resolvedVariant: ButtonVariant =
      pending || explicitIconVariant || variant === "split" ? "primary" : (variant ?? "primary");
    const iconOnly =
      isIconOnly ||
      iconOnlyProp ||
      explicitIconVariant ||
      size === "icon" ||
      size === "icon-sm" ||
      size === "icon-lg";
    const resolvedSize = iconOnly && !size ? "icon" : size;

    if (
      typeof process !== "undefined" &&
      process.env.NODE_ENV !== "production" &&
      iconOnly &&
      !ariaLabel &&
      !props["aria-labelledby"] &&
      !props.title
    ) {
      console.warn(
        "Button: icon-only buttons require an accessible name. Pass aria-label or aria-labelledby."
      );
    }

    const mainClassName = cn(
      buttonVariants({
        variant: resolvedVariant,
        size: resolvedSize,
        fullWidth,
        pending,
      }),
      showSplit && onSplitClick && "rounded-e-none border-e-0",
      className
    );

    const [ripples, setRipples] = React.useState<Array<{ id: number; x: number; y: number; size: number }>>([]);
    const rippleId = React.useRef(0);
    const handleRipple = React.useCallback((event: React.PointerEvent<HTMLElement>) => {
      if (pending || disabled) return;
      if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
      const target = event.currentTarget;
      const rect = target.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height) * 2;
      const x = event.clientX - rect.left - size / 2;
      const y = event.clientY - rect.top - size / 2;
      const id = rippleId.current++;
      setRipples((prev) => [...prev, { id, x, y, size }]);
      window.setTimeout(() => setRipples((prev) => prev.filter((r) => r.id !== id)), 600);
    }, [disabled, pending]);

    const { onPointerDown: propsOnPointerDown, ...restProps } = props as typeof props & { onPointerDown?: React.PointerEventHandler<HTMLElement> };

    const sharedProps = {
      "aria-busy": pending || undefined,
      "aria-disabled": disabled || pending || undefined,
      "aria-label": ariaLabel,
      "data-pending": pending || undefined,
      "data-loading": pending || undefined,
      "data-icon-only": iconOnly || undefined,
      "data-variant": variant ?? "primary",
      "data-size": size ?? (iconOnly ? "icon" : "md"),
      onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
        handleRipple(e);
        propsOnPointerDown?.(e);
      },
    } as const;

    const rippleEl = ripples.length > 0 ? (
      <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
        {ripples.map((r) => (
          <span
            key={r.id}
            className="absolute rounded-full bg-current opacity-20"
            style={{
              left: r.x,
              top: r.y,
              width: r.size,
              height: r.size,
              animation: "ui-button-ripple 600ms ease-out forwards",
            }}
          />
        ))}
      </span>
    ) : null;

    const mainButton = asChild && !showSplit ? (
      <Slot ref={ref} className={mainClassName} {...sharedProps} {...(restProps as Record<string, unknown>)}>
        {children}
      </Slot>
    ) : (
      <button
        ref={ref}
        className={mainClassName}
        disabled={disabled || pending}
        {...sharedProps}
        {...(restProps as Record<string, unknown>)}
      >
        {pending ? (
          <>
            <LoaderCircle size={16} className="animate-spin" aria-hidden />
            {iconOnly ? null : children}
          </>
        ) : (
          children
        )}
        {rippleEl}
      </button>
    );

    if (showSplit && onSplitClick) {
      const splitClassName = cn(
        buttonVariants({ variant: resolvedVariant, size: resolvedSize }),
        "rounded-s-none border-s-0 px-0"
      );
      const fallbackSplitLabel =
        typeof children === "string" ? `${children} options` : "More options";

      return (
        <span
          role="group"
          data-split="true"
          className={cn("ui-button-split inline-flex max-w-full items-stretch", fullWidth && "w-full")}
        >
          {mainButton}
          <button
            type="button"
            className={splitClassName}
            aria-label={splitLabel ?? fallbackSplitLabel}
            disabled={disabled || pending}
            data-variant={variant ?? "primary"}
            data-size={size ?? (iconOnly ? "icon" : "md")}
            onClick={onSplitClick}
          >
            <ChevronDown size={14} aria-hidden />
          </button>
        </span>
      );
    }

    return mainButton;
  }
);
Button.displayName = "Button";

export interface ButtonGroupProps extends React.HTMLAttributes<HTMLDivElement> {
  orientation?: "horizontal" | "vertical";
}

/** Groups related actions with shared edges. */
export function ButtonGroup({
  orientation = "horizontal",
  className,
  children,
  ...props
}: ButtonGroupProps) {
  return (
    <div
      role="group"
      data-orientation={orientation}
      className={cn("ui-button-group", className)}
      {...props}
    >
      {children}
    </div>
  );
}
ButtonGroup.displayName = "ButtonGroup";