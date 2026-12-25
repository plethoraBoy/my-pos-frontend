import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { EmptyState } from "./EmptyState";
import { LoadingDots, PressableScale } from "./primitives";

export interface AppHeaderProps {
  title: string;
  subtitle?: string | null;
  actions?: ReactNode;
  /** Clamped top inset supplied by useClampedSafeAreaInsets(). */
  topInset?: number;
}

/** Compact MyPOS command/status band: product identity, route, connection and actions. */
export function AppHeader({ title, subtitle, actions, topInset = 0 }: AppHeaderProps) {
  return (
    <View
      accessibilityRole="header"
      className="shrink-0 border-b border-border bg-surface"
      style={{ paddingTop: topInset }}
    >
      <View className="h-12 w-full max-w-content flex-row items-center gap-3 self-center px-3 md:px-4">
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className="text-eyebrow font-semibold uppercase text-primary" numberOfLines={1}>
            MyPOS · Restaurant operations
          </Text>
          <View className="min-w-0 flex-row items-baseline gap-2">
            <Text className="shrink-0 text-label font-semibold text-foreground" numberOfLines={1}>
              {title}
            </Text>
            {subtitle ? (
              <Text className="min-w-0 flex-1 text-micro text-muted-foreground" numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>
        {actions ? <View className="shrink-0 flex-row items-center gap-2">{actions}</View> : null}
      </View>
    </View>
  );
}

export interface FooterNavItem<T extends string> {
  key: T;
  label: string;
  icon: ReactNode;
}

export interface AppFooterNavProps<T extends string> {
  items: readonly FooterNavItem<T>[];
  value: T | undefined;
  onChange: (value: T) => void;
  bottomInset?: number;
  label?: string;
}

/** Labelled MyPOS footer: selected item gets an accent rule, icon and label. */
export function AppFooterNav<T extends string>({
  items,
  value,
  onChange,
  bottomInset = 0,
  label = "Main navigation",
}: AppFooterNavProps<T>) {
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={label}
      className="shrink-0 border-t border-border bg-surface"
      style={{ paddingBottom: Math.max(bottomInset, 8) }}
    >
      <View className="h-14 w-full max-w-content flex-row self-center">
        {items.map((item) => {
          const selected = item.key === value;
          return (
            <PressableScale
              key={item.key}
              onPress={() => onChange(item.key)}
              haptic="selection"
              accessibilityRole="tab"
              accessibilityLabel={item.label}
              accessibilityState={{ selected }}
              className="min-h-14 flex-1 border-border px-1"
              contentClassName="relative h-14 items-center justify-center gap-1"
            >
              {selected ? (
                <View className="absolute top-0 h-0.5 w-8 bg-primary" accessibilityElementsHidden />
              ) : null}
              {item.icon}
              <Text
                className={`w-full text-center text-micro font-semibold ${selected ? "text-primary" : "text-muted-foreground"}`}
                numberOfLines={1}
              >
                {item.label}
              </Text>
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
}

export function AppCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <View className={`rounded-3xl border border-border bg-surface p-4 ${className}`}>
      {children}
    </View>
  );
}

export function LoadingState({ label = "Loading" }: { label?: string }) {
  return (
    <View
      className="flex-1 items-center justify-center bg-background"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
    >
      <LoadingDots colorClass="bg-primary" />
    </View>
  );
}

export function ErrorState({
  title = "Something went wrong",
  description,
  actionLabel,
  onAction,
}: {
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View className="flex-1 bg-background px-3 md:px-4">
      <EmptyState
        title={title}
        description={description}
        actionLabel={actionLabel}
        onAction={onAction}
        tone="danger"
      />
    </View>
  );
}
