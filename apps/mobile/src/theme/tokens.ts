/**
 * MyPOS design tokens. Framework-free on purpose: Tailwind config,
 * runtime CSS variables and components all read from this single source.
 * Colour values mirror the shared MyPOS web palette.
 */

export type ThemeMode = "light" | "dark";

export interface SemanticColors {
  background: string;
  foreground: string;
  surface: string;
  surfaceRaised: string;
  card: string;
  cardForeground: string;
  primary: string;
  primaryForeground: string;
  primaryHover: string;
  primaryLight: string;
  secondary: string;
  muted: string;
  mutedForeground: string;
  border: string;
  input: string;
  ring: string;
  success: string;
  warning: string;
  danger: string;
  info: string;
  overlay: string;
}

/** MyPOS palette: ink surfaces with blue, coral and amber semantic states. */
export const COLOR_TOKENS: Record<ThemeMode, SemanticColors> = {
  light: {
    background: "#E4E4E4",
    foreground: "#10141A",
    surface: "rgba(255,255,255,0.45)",
    surfaceRaised: "#FFFFFF",
    card: "rgba(255,255,255,0.70)",
    cardForeground: "#10141A",
    primary: "#10141A",
    primaryForeground: "#FFFFFF",
    primaryHover: "#232A34",
    primaryLight: "rgba(255,255,255,0.70)",
    secondary: "rgba(255,255,255,0.45)",
    muted: "#EFEFF1",
    mutedForeground: "#4B515C",
    border: "rgba(16,20,26,0.18)",
    input: "rgba(16,20,26,0.22)",
    ring: "#10141A",
    success: "#83A2DB",
    warning: "#E2A857",
    danger: "#CE6969",
    info: "#83A2DB",
    overlay: "rgba(0, 0, 0, 0.6)",
  },
  dark: {
    background: "#10141A",
    foreground: "#FFFFFF",
    surface: "#232A34",
    surfaceRaised: "#232A34",
    card: "#1A1F27",
    cardForeground: "#FFFFFF",
    primary: "#FFFFFF",
    primaryForeground: "#10141A",
    primaryHover: "#E4E4E4",
    primaryLight: "#232A34",
    secondary: "#232A34",
    muted: "#232A34",
    mutedForeground: "#A9B0BC",
    border: "rgba(255,255,255,0.14)",
    input: "rgba(255,255,255,0.22)",
    ring: "#FFFFFF",
    success: "#83A2DB",
    warning: "#E2A857",
    danger: "#CE6969",
    info: "#83A2DB",
    overlay: "rgba(0, 0, 0, 0.6)",
  }
};

/** 4px base unit with 8pt rhythm for work surfaces. */
export const SPACING = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const;

/** Controls, panels and sheets only; no decorative or pill-shaped cards. */
export const RADII = {
  control: 16,
  panel: 32,
  card: 24,
  sheet: 32,
  button: 9999,
} as const;

/** Elevation: borders and tonal surfaces; one shadow for overlays only. */
export const ELEVATION = {
  none: "none",
  sm: "none",
  md: "0 6px 18px rgba(0, 0, 0, 0.24)",
  lg: "0 8px 24px rgba(0, 0, 0, 0.24)",
} as const;

export interface TypeStep {
  fontSize: number;
  lineHeight: number;
  fontWeight: "400" | "500" | "600" | "700" | "800";
  tabular?: boolean;
}

/** One system typeface; numeric steps are tabular. */
export const TYPOGRAPHY = {
  typeface: {
    family: "Urbanist",
    loadedWithExpoFont: false,
    note: "Urbanist is the intended family; platform fallback is used until licensed local files are bundled.",
  },
  scale: {
    eyebrow: { fontSize: 10, lineHeight: 14, fontWeight: "600" },
    micro: { fontSize: 11, lineHeight: 16, fontWeight: "400" },
    data: { fontSize: 12, lineHeight: 18, fontWeight: "500", tabular: true },
    caption: { fontSize: 12, lineHeight: 18, fontWeight: "500" },
    label: { fontSize: 13, lineHeight: 18, fontWeight: "600" },
    body: { fontSize: 13, lineHeight: 20, fontWeight: "400" },
    "card-title": { fontSize: 14, lineHeight: 18, fontWeight: "600" },
    cardTitle: { fontSize: 14, lineHeight: 18, fontWeight: "600" },
    title: { fontSize: 16, lineHeight: 22, fontWeight: "600" },
    "section-title": { fontSize: 18, lineHeight: 24, fontWeight: "500" },
    section: { fontSize: 18, lineHeight: 24, fontWeight: "600" },
    "page-title": { fontSize: 32, lineHeight: 38, fontWeight: "600" },
    display: { fontSize: 32, lineHeight: 38, fontWeight: "600" },
    price: { fontSize: 18, lineHeight: 24, fontWeight: "500", tabular: true },
    "price-lg": { fontSize: 36, lineHeight: 42, fontWeight: "500", tabular: true },
    priceLg: { fontSize: 36, lineHeight: 42, fontWeight: "500", tabular: true },
    metric: { fontSize: 36, lineHeight: 42, fontWeight: "500", tabular: true },
    total: { fontSize: 14, lineHeight: 20, fontWeight: "600", tabular: true },
  } satisfies Record<string, TypeStep>,
} as const;

/** NativeWind media-query breakpoints; phone is the unqualified default. */
export const BREAKPOINTS = {
  phone: 0,
  sm: 640,
  md: 768,
  tablet: 768,
  lg: 1024,
  xl: 1280,
} as const;

/** Every interactive control stays at least 48dp. */
export const TOUCH_TARGET = {
  min: 48,
  keypadKey: 56,
  primaryButton: 52,
  iconButton: 48,
} as const;

/** Onboarding column and tablet cart pane bounds. */
export const LAYOUT = {
  onboardingMaxWidth: 720,
  cartPanelMinWidth: 320,
  cartPanelWidth: "34%",
  cartPanelMaxWidth: 440,
} as const;

/** Motion durations in milliseconds. */
export const MOTION = {
  pressIn: 90,
  pressOut: 160,
  screen: 180,
  sheet: 260,
  toast: 220,
  shimmer: 1200,
} as const;

export const DESIGN_TOKENS = {
  color: COLOR_TOKENS,
  spacing: SPACING,
  radius: RADII,
  elevation: ELEVATION,
  typography: TYPOGRAPHY,
  breakpoints: BREAKPOINTS,
  touchTarget: TOUCH_TARGET,
  layout: LAYOUT,
  motion: MOTION,
} as const;
