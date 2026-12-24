import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "./cn";

/** Semantic prominence levels for shared cards. */
export const cardVariants = cva(
  "sv-bento-card min-w-0 rounded-[24px] border border-[var(--border)] bg-[var(--card)] shadow-none flex flex-col gap-2 p-[var(--card-padding)]",
  {
    variants: {
      variant: {
        default: "",
        secondary: "bg-[var(--surface)] backdrop-blur-[2px]",
        tertiary: "shadow-none bg-transparent",
        hero:
          "bg-[var(--card)]",
        transparent: "border-transparent bg-transparent shadow-none",
        panel: "rounded-[32px] bg-[var(--surface)] backdrop-blur-[2px]",
      },
    },
    defaultVariants: { variant: "default" },
  }
);

export interface CardProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof cardVariants> {}

export const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ className, variant, ...props }, ref) => (
    <div ref={ref} className={cn(cardVariants({ variant }), className)} {...props} />
  )
);
Card.displayName = "Card";

export const CardHeader = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "ui-card__header flex min-w-0 flex-col gap-2 p-[var(--card-padding)]",
        className
      )}
      {...props}
    />
  )
);
CardHeader.displayName = "CardHeader";

export const CardTitle = React.forwardRef<HTMLHeadingElement, React.HTMLAttributes<HTMLHeadingElement>>(
  ({ className, ...props }, ref) => (
    <h3
      ref={ref}
      className={cn(
        "ui-card__title text-[length:var(--card-title-size)] font-semibold tracking-tight",
        className
      )}
    />
  )
);
CardTitle.displayName = "CardTitle";

export const CardDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p
    ref={ref}
    className={cn(
      "ui-card__description text-[length:var(--card-description-size)] text-muted",
      className
    )}
  />
));
CardDescription.displayName = "CardDescription";

export const CardContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn("ui-card__content min-w-0 p-[var(--card-padding)] pt-0", className)}
      {...props}
    />
  )
);
CardContent.displayName = "CardContent";

export const CardFooter = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "ui-card__footer flex min-w-0 flex-wrap items-center justify-end gap-2 border-t border-line px-[var(--card-padding)] py-3",
        className
      )}
      {...props}
    />
  )
);
CardFooter.displayName = "CardFooter";