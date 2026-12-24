import { SKYVIEW_TOKENS, SKYVIEW_THEMES } from "./tokens";

const c = SKYVIEW_TOKENS.color;
const light = SKYVIEW_THEMES.light;
const dark = SKYVIEW_THEMES.dark;

export const DESIGN_TOKENS = {
  color: {
    background: "--background",
    foreground: "--foreground",
    card: "--card",
    cardForeground: "--card-foreground",
    primary: "--primary",
    primaryForeground: "--primary-foreground",
    secondary: "--secondary",
    muted: "--muted",
    mutedForeground: "--muted-foreground",
    subtle: "--subtle",
    accent: "--accent",
    destructive: "--destructive",
    border: "--border",
    input: "--input",
    ring: "--ring",
    success: "--success",
    warning: "--warning",
    info: "--info"
  },
  radius: {
    xs: "--radius-xs",
    sm: "--radius-sm",
    md: "--radius-md",
    lg: "--radius-lg",
    xl: "--radius-xl"
  },
  fontSize: {
    micro: "--font-size-micro",
    caption: "--font-size-caption",
    metric: "--font-size-metric"
  },
  control: {
    height: "--theme-control-height",
    minHitArea: "--theme-control-min-hit-area"
  },
  tracking: {
    label: "--tracking-label",
    labelWide: "--tracking-label-wide",
    code: "--tracking-code"
  },
  shadow: {
    sm: "--shadow-sm",
    md: "--shadow-md",
    lg: "--shadow-lg"
  },
  spacing: {
    page: "--space-page",
    panel: "--space-panel",
    card: "--space-card"
  },
  border: {
    strong: "--border-width-strong"
  },
  layout: {
    contentMaxWidth: "--layout-content-max-width",
    contentWideMaxWidth: "--layout-content-wide-max-width",
    sidebarMobileWidth: "--layout-sidebar-mobile-width",
    sidebarMobileViewportMax: "--layout-sidebar-mobile-viewport-max",
    menuTileMinWidth: "--layout-menu-tile-min-width",
    tableDetailMinWidth: "--layout-table-detail-min-width",
    posCartWidthSm: "--layout-pos-cart-width-sm",
    posCartWidthMd: "--layout-pos-cart-width-md",
    posCartWidthLg: "--layout-pos-cart-width-lg",
    posMenuRailWidthMd: "--layout-pos-menu-rail-width-md",
    posMenuRailWidthLg: "--layout-pos-menu-rail-width-lg",
    posBadgeMinWidthSm: "--layout-pos-badge-min-width-sm",
    posBadgeMinWidthLg: "--layout-pos-badge-min-width-lg",
    toastMaxWidth: "--layout-toast-max-width",
    toastCompactMaxWidth: "--layout-toast-compact-max-width",
    toastViewportWidth: "--layout-toast-viewport-width",
    modalMaxHeightLg: "--layout-modal-max-height-lg",
    modalMaxHeightXl: "--layout-modal-max-height-xl",
    adminDetailWidth: "--layout-admin-detail-width",
    filterActionsWidth: "--layout-filter-actions-width",
    tableSearchMinWidth: "--layout-table-search-min-width",
    tableDetailMediumWidth: "--layout-table-detail-medium-width",
    tableDetailWideWidth: "--layout-table-detail-wide-width",
    workspaceBuilderMaxWidth: "--layout-workspace-builder-max-width",
    workspaceDesignerMaxWidth: "--layout-workspace-designer-max-width",
    authMaxWidth: "--layout-auth-max-width",
    authFormMaxWidth: "--layout-auth-form-max-width",
    navResultsMaxHeight: "--layout-nav-results-max-height",
    searchResultsMaxHeight: "--layout-search-results-max-height",
    studioCategoriesWidth: "--layout-studio-categories-width",
    studioSettingsWidth: "--layout-studio-settings-width",
    sidebarExpandedOffset: "--layout-sidebar-expanded-offset",
    sheetWidth: "--layout-sheet-width"
  },
  zIndex: {
    stickyHeader: "--z-sticky-header",
    sheet: "--z-sheet",
    toast: "--z-toast",
    tooltip: "--z-tooltip",
    dialog: "--z-dialog",
    dialogForeground: "--z-dialog-foreground",
    dropdown: "--z-dropdown"
  },
  font: {
    sans: "--font-sans",
    tamil: "--font-tamil"
  }
} as const;

/** Concrete values behind DESIGN_TOKENS; every value comes from tokens.ts. */
export const RESTAURANT_PALETTE = {
  light: {
    background: light.background,
    foreground: light.foreground,
    card: light.card,
    cardForeground: light.foreground,
    primary: light.primary,
    primaryForeground: light.onPrimary,
    secondary: "rgba(255,255,255,0.45)",
    muted: "rgba(255,255,255,0.45)",
    mutedForeground: light.muted,
    subtle: light.subtle,
    accent: "rgba(255,255,255,0.7)",
    destructive: light.danger,
    border: light.border,
    divider: "rgba(16,20,26,0.08)",
    header: "rgba(255,255,255,0.45)",
    navigation: "rgba(255,255,255,0.45)",
    backdrop: c.ink,
    sidebar: "rgba(255,255,255,0.45)",
    sidebarForeground: light.foreground,
    sidebarMuted: light.muted,
    sidebarActive: c.ink,
    sidebarBorder: "rgba(16,20,26,0.12)",
    sidebarIcon: light.muted,
    sidebarIndicator: c.ink,
    input: "rgba(16,20,26,0.18)",
    ring: c.ink,
    success: light.success,
    warning: light.warning,
    info: light.info,
    gold: light.warning,
    sand: c.lightBgTop,
    terracotta: light.danger
  },
  dark: {
    background: dark.background,
    foreground: dark.foreground,
    card: dark.card,
    cardForeground: dark.foreground,
    primary: dark.primary,
    primaryForeground: dark.onPrimary,
    secondary: dark.surface,
    muted: dark.surface,
    mutedForeground: dark.muted,
    subtle: dark.subtle,
    accent: dark.surface,
    destructive: dark.danger,
    border: dark.border,
    divider: "rgba(255,255,255,0.08)",
    header: dark.card,
    navigation: dark.card,
    backdrop: c.ink,
    sidebar: dark.card,
    sidebarForeground: dark.foreground,
    sidebarMuted: dark.muted,
    sidebarActive: dark.primary,
    sidebarBorder: dark.border,
    sidebarIcon: dark.muted,
    sidebarIndicator: dark.primary,
    input: "rgba(255,255,255,0.18)",
    ring: dark.primary,
    success: dark.success,
    warning: dark.warning,
    info: dark.info,
    gold: dark.warning,
    sand: dark.surface,
    terracotta: dark.danger
  },
  brand: {
    charcoal: c.ink,
    forest: c.darkRaised,
    forestDeep: c.darkBgTop,
    ivory: c.white,
    black: c.ink,
    sand: c.lightBgTop,
    terracotta: c.coral,
    gold: c.amber
  }
} as const;
