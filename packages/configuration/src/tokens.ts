/**
 * Skyview design tokens – single source of truth for web, desktop and mobile.
 * Components must never contain a raw colour, radius or duration.
 *
 * Reference UI direction: calm premium restaurant operations. The ink color is
 * the primary action/text color; blue/coral/amber carry status meaning.
 */

export const SKYVIEW_TOKENS = {
  color: {
    ink: "#10141A",
    white: "#FFFFFF",
    lightBgTop: "#E4E4E4",
    lightBgBottom: "#BAC6E0",
    panel: "rgba(255,255,255,0.45)",
    card: "rgba(255,255,255,0.70)",
    mutedText: "#4B515C",
    blue: "#83A2DB",
    coral: "#CE6969",
    amber: "#E2A857",
    darkBgTop: "#10141A",
    darkBgBottom: "#1A2233",
    darkCard: "#1A1F27",
    darkRaised: "#232A34",
    darkMuted: "#A9B0BC",
    // Compatibility ramps (kept for existing token consumers).
    teal: {
      50: "#F3F6FB",
      100: "#E7EDF8",
      200: "#D3DDEF",
      300: "#B7C9E7",
      400: "#9DB5DF",
      500: "#83A2DB",
      600: "#5F84C8",
      700: "#4567A8",
      800: "#2F4A7A",
      900: "#1D2F4F",
      950: "#101A2B",
    },
    neutral: {
      50: "#F7F7F8",
      100: "#EFEFF1",
      200: "#E4E4E4",
      300: "#D0D3D8",
      400: "#A9B0BC",
      500: "#7A808A",
      600: "#4B515C",
      700: "#343A45",
      800: "#232A34",
      900: "#1A1F27",
      950: "#10141A",
    },
    success: { light: "#83A2DB", dark: "#83A2DB" },
    warning: { light: "#E2A857", dark: "#E2A857" },
    danger: { light: "#CE6969", dark: "#CE6969" },
    info: { light: "#83A2DB", dark: "#83A2DB" },
  },

  /** 4/8px spatial scale. */
  space: {
    0: "0",
    1: "0.25rem",
    2: "0.5rem",
    3: "0.75rem",
    4: "1rem",
    5: "1.25rem",
    6: "1.5rem",
    8: "2rem",
    10: "2.5rem",
    12: "3rem",
    16: "4rem",
  },

  radius: {
    xs: "0.5rem",
    sm: "0.75rem",
    md: "1rem",
    lg: "1.5rem",
    xl: "2rem",
    "2xl": "2rem",
    full: "9999px",
  },

  shadow: {
    xs: "0 1px 0 rgb(16 20 26 / 4%)",
    sm: "0 1px 2px rgb(16 20 26 / 4%)",
    md: "0 8px 24px rgb(16 20 26 / 6%)",
    lg: "0 12px 32px rgb(16 20 26 / 8%)",
    overlay: "0 24px 64px rgb(16 20 26 / 18%)",
  },

  type: {
    font: {
      // Lufga is preferred but no licensed Lufga files were found in repo assets.
      // Urbanist is the self-hosted fallback family token; Tamil stays Noto Sans Tamil.
      sans: '"Lufga", "Urbanist", "Noto Sans Tamil", system-ui, -apple-system, "Segoe UI", sans-serif',
      tamil: '"Noto Sans Tamil", "Lufga", "Urbanist", system-ui, sans-serif',
      mono: '"Geist Mono", ui-monospace, "SFMono-Regular", monospace',
      money: '"Urbanist", "Noto Sans Tamil", system-ui, sans-serif',
    },
    size: {
      micro: "0.6875rem",
      caption: "0.75rem",
      body: "0.875rem",
      bodyLg: "1rem",
      h4: "1.125rem",
      h3: "1.125rem",
      h2: "1.5rem",
      h1: "2rem",
      metric: "2.25rem",
      metricLg: "2.25rem",
    },
    tracking: {
      tight: "-0.01em",
      heading: "-0.01em",
      normal: "0",
      wide: "0",
    },
  },

  motion: {
    duration: { fast: "120ms", base: "180ms", slow: "220ms" },
    ease: {
      spring: "cubic-bezier(0.2, 0.8, 0.2, 1)",
      out: "cubic-bezier(0.16, 1, 0.3, 1)",
      inOut: "cubic-bezier(0.4, 0, 0.2, 1)",
    },
  },

  density: {
    comfortable: {
      controlHeight: "2.75rem",
      minHitArea: "2.75rem",
      cardPadding: "1.25rem",
      gridGap: "1rem",
      pagePadding: "1.5rem",
    },
    compact: {
      controlHeight: "2.25rem",
      minHitArea: "2.75rem",
      cardPadding: "0.875rem",
      gridGap: "0.75rem",
      pagePadding: "1rem",
    },
    touch: {
      controlHeight: "3rem",
      minHitArea: "3rem",
      cardPadding: "1.25rem",
      gridGap: "1rem",
      pagePadding: "1.25rem",
    },
  },

  zIndex: {
    base: "0",
    sticky: "30",
    dropdown: "40",
    sheet: "50",
    toast: "60",
    tooltip: "70",
    dialog: "100",
  },
} as const;

export const SKYVIEW_THEMES = {
  light: {
    background: SKYVIEW_TOKENS.color.lightBgTop,
    backgroundBottom: SKYVIEW_TOKENS.color.lightBgBottom,
    foreground: SKYVIEW_TOKENS.color.ink,
    card: SKYVIEW_TOKENS.color.white,
    surface: SKYVIEW_TOKENS.color.panel,
    border: "rgba(16,20,26,0.12)",
    muted: SKYVIEW_TOKENS.color.mutedText,
    subtle: SKYVIEW_TOKENS.color.mutedText,
    primary: SKYVIEW_TOKENS.color.ink,
    primaryHover: "#232A34",
    primarySubtle: "rgba(255,255,255,0.7)",
    onPrimary: SKYVIEW_TOKENS.color.white,
    success: SKYVIEW_TOKENS.color.blue,
    warning: SKYVIEW_TOKENS.color.amber,
    danger: SKYVIEW_TOKENS.color.coral,
    info: SKYVIEW_TOKENS.color.blue,
  },
  dark: {
    background: SKYVIEW_TOKENS.color.darkBgTop,
    backgroundBottom: SKYVIEW_TOKENS.color.darkBgBottom,
    foreground: SKYVIEW_TOKENS.color.white,
    card: SKYVIEW_TOKENS.color.darkCard,
    surface: SKYVIEW_TOKENS.color.darkRaised,
    border: "rgba(255,255,255,0.14)",
    muted: SKYVIEW_TOKENS.color.darkMuted,
    subtle: SKYVIEW_TOKENS.color.darkMuted,
    primary: SKYVIEW_TOKENS.color.white,
    primaryHover: "#E4E4E4",
    primarySubtle: SKYVIEW_TOKENS.color.darkRaised,
    onPrimary: SKYVIEW_TOKENS.color.ink,
    success: SKYVIEW_TOKENS.color.blue,
    warning: SKYVIEW_TOKENS.color.amber,
    danger: SKYVIEW_TOKENS.color.coral,
    info: SKYVIEW_TOKENS.color.blue,
  },
} as const;

export type DensityMode = keyof typeof SKYVIEW_TOKENS.density;
export const DENSITY_MODES: readonly DensityMode[] = ["comfortable", "compact", "touch"];
