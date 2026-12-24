// Import from the standalone palette/token module (never the barrel) so the
// preset cannot create a circular import for consumers of the package.
import { DESIGN_TOKENS, RESTAURANT_PALETTE } from "./palette";
import { SKYVIEW_TOKENS } from "./tokens";

/**
 * Cross-platform Tailwind vocabulary. Web loads it with Tailwind 4's `@config`
 * directive; NativeWind/mobile loads the same object as a preset.
 *
 * Colours resolve through runtime CSS variables first and use concrete
 * RESTAURANT_PALETTE values as fallbacks.
 */
const token = (name: string, fallback: string) => `var(${name}, ${fallback})`;

const palette = RESTAURANT_PALETTE.light;
const tone = (scale: "teal" | "neutral", step: number) =>
  token(`--${scale}-${step}`, SKYVIEW_TOKENS.color[scale][step as keyof typeof SKYVIEW_TOKENS.color.teal]);

export const tailwindPreset = {
  content: [],
  theme: {
    extend: {
      colors: {
        background: token(DESIGN_TOKENS.color.background, palette.background),
        foreground: token(DESIGN_TOKENS.color.foreground, palette.foreground),
        card: token(DESIGN_TOKENS.color.card, palette.card),
        cardForeground: token(DESIGN_TOKENS.color.cardForeground, palette.cardForeground),
        primary: token(DESIGN_TOKENS.color.primary, palette.primary),
        primaryForeground: token(DESIGN_TOKENS.color.primaryForeground, palette.primaryForeground),
        secondary: token(DESIGN_TOKENS.color.secondary, palette.secondary),
        muted: token(DESIGN_TOKENS.color.muted, palette.muted),
        mutedForeground: token(DESIGN_TOKENS.color.mutedForeground, palette.mutedForeground),
        subtle: token(DESIGN_TOKENS.color.subtle, palette.subtle),
        accent: token(DESIGN_TOKENS.color.accent, palette.accent),
        destructive: token(DESIGN_TOKENS.color.destructive, palette.destructive),
        border: token(DESIGN_TOKENS.color.border, palette.border),
        divider: palette.divider,
        header: palette.header,
        navigation: palette.navigation,
        backdrop: palette.backdrop,
        input: token(DESIGN_TOKENS.color.input, palette.input),
        ring: token(DESIGN_TOKENS.color.ring, palette.ring),
        success: token(DESIGN_TOKENS.color.success, palette.success),
        warning: token(DESIGN_TOKENS.color.warning, palette.warning),
        info: token(DESIGN_TOKENS.color.info, palette.info),
        gold: palette.gold,
        sand: palette.sand,
        terracotta: palette.terracotta,
        line: token("--border", palette.border),
        surface: token("--surface", "rgba(255,255,255,0.45)"),
        "primary-light": token("--primary-light", "rgba(255,255,255,0.7)"),
        danger: token("--danger", SKYVIEW_TOKENS.color.coral),
        "success-bg": token("--success-bg", "rgba(131,162,219,0.18)"),
        "warning-bg": token("--warning-bg", "rgba(226,168,87,0.18)"),
        "danger-bg": token("--danger-bg", "rgba(206,105,105,0.16)"),
        "info-bg": token("--info-bg", "rgba(131,162,219,0.18)"),
        ref: {
          ink: SKYVIEW_TOKENS.color.ink,
          blue: SKYVIEW_TOKENS.color.blue,
          coral: SKYVIEW_TOKENS.color.coral,
          amber: SKYVIEW_TOKENS.color.amber,
          paper: SKYVIEW_TOKENS.color.white,
        },
        live: {
          background: "#F3F4F6",
          canvas: "#E9EBEF",
          surface: "#FFFFFF",
          primary: "#2563EB",
          success: "#16A34A",
          text: "#111827",
          muted: "#6B7280",
          border: "#E5E7EB",
        },
        teal: Object.fromEntries(
          [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((step) => [
            step,
            tone("teal", step),
          ]),
        ),
        ink: Object.fromEntries(
          [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((step) => [
            step,
            tone("neutral", step),
          ]),
        ),
        dark: RESTAURANT_PALETTE.dark,
        brand: RESTAURANT_PALETTE.brand,
      },
      fontFamily: {
        sans: [token(DESIGN_TOKENS.font.sans, SKYVIEW_TOKENS.type.font.sans)],
        tamil: [token(DESIGN_TOKENS.font.tamil, SKYVIEW_TOKENS.type.font.tamil)],
        mono: [SKYVIEW_TOKENS.type.font.mono],
        money: [SKYVIEW_TOKENS.type.font.money],
      },
      fontSize: {
        micro: [SKYVIEW_TOKENS.type.size.micro, { lineHeight: "1rem" }],
        caption: [SKYVIEW_TOKENS.type.size.caption, { lineHeight: "1.125rem" }],
        body: [SKYVIEW_TOKENS.type.size.body, { lineHeight: "1.5" }],
        base: [SKYVIEW_TOKENS.type.size.body, { lineHeight: "1.5" }],
        bodyLg: [SKYVIEW_TOKENS.type.size.bodyLg, { lineHeight: "1.5" }],
        h4: [SKYVIEW_TOKENS.type.size.h4, { lineHeight: "1.35", letterSpacing: SKYVIEW_TOKENS.type.tracking.heading }],
        h3: [SKYVIEW_TOKENS.type.size.h3, { lineHeight: "1.3", letterSpacing: SKYVIEW_TOKENS.type.tracking.heading }],
        h2: [SKYVIEW_TOKENS.type.size.h2, { lineHeight: "1.2", letterSpacing: SKYVIEW_TOKENS.type.tracking.tight }],
        h1: [SKYVIEW_TOKENS.type.size.h1, { lineHeight: "1.15", letterSpacing: SKYVIEW_TOKENS.type.tracking.tight }],
        metric: [SKYVIEW_TOKENS.type.size.metric, { lineHeight: "1", letterSpacing: SKYVIEW_TOKENS.type.tracking.tight }],
        metricLg: [SKYVIEW_TOKENS.type.size.metricLg, { lineHeight: "1", letterSpacing: SKYVIEW_TOKENS.type.tracking.tight }],
      },
      spacing: Object.fromEntries(
        Object.entries(SKYVIEW_TOKENS.space).map(([key, value]) => [key, value]),
      ),
      borderRadius: Object.fromEntries(
        Object.entries(SKYVIEW_TOKENS.radius).map(([key, value]) => [key, value]),
      ),
      boxShadow: Object.fromEntries(
        Object.entries(SKYVIEW_TOKENS.shadow).map(([key, value]) => [key, token(`--shadow-${key}`, value)]),
      ),
      transitionDuration: SKYVIEW_TOKENS.motion.duration,
      transitionTimingFunction: {
        spring: SKYVIEW_TOKENS.motion.ease.spring,
        out: SKYVIEW_TOKENS.motion.ease.out,
      },
      minHeight: {
        touch: "44px",
        hit: "44px",
      },
      minWidth: {
        touch: "44px",
        hit: "44px",
      },
    },
  },
};

export default tailwindPreset;
