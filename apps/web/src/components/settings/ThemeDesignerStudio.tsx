"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  AppWindow,
  Bell,
  Boxes,
  Compass,
  Copy,
  Heart,
  Layers,
  LayoutDashboard,
  Monitor,
  MousePointerClick,
  Palette,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Smartphone,
  Table2,
  Tablet,
  TextCursorInput,
  Type,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { ENTERPRISE_NAV_ITEMS, ENTERPRISE_SECTIONS } from "@restaurant-pos/shared";
import {
  Accordion,
  AccordionItem,
  Alert,
  Avatar,
  AvatarGroup,
  Badge,
  Breadcrumbs,
  Button,
  ButtonGroup,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Checkbox,
  CloseButton,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Dropdown,
  DropdownContent,
  DropdownItem,
  DropdownTrigger,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Numpad,
  Pagination,
  Progress,
  ProgressBar,
  Radio,
  RadioGroup,
  Select,
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  SkeletonCard,
  SkeletonTable,
  SkeletonText,
  Spinner,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableContent,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  VerticalTabs,
  VerticalTabsContent,
  VerticalTabsList,
  VerticalTabsTrigger,
  Tag,
  TagGroup,
  TextArea,
  ToggleButton,
  Tooltip,
  useToast,
  type ToastTone,
} from "@restaurant-pos/ui";
import {
  builderLabel,
  builderOptionLabel,
  PALETTE_SWATCHES,
} from "@/components/settings/themeBuilderLabels";
import { PageSection } from "@/components/layout/PagePrimitives";
import {
  COMPONENTS,
  COMPONENT_IDS,
  COMPONENT_CATEGORIES,
  PROPERTY_SECTIONS,
  getComponentDefinition,
  type ComponentCategoryId,
  type ComponentId,
  type ComponentPropertyDefinition,
  type StudioMode,
} from "@/lib/theme/componentRegistry";
import {
  getComponentPropertyValue,
  getThemeBuilderValue,
  getThemePreviewAttributes,
  getThemePreviewVariables,
  hasComponentOverride,
  setThemeBuilderValue,
  useThemeBuilderStore,
  type RadiusScale,
  type ThemeAppearance,
  type ThemeBuilderConfig,
  type ThemeColorKey,
  type ThemeMode,
} from "@/store/themeBuilderStore";

/* -------------------------------------------------------------------------- */
/* Studio vocabulary                                                          */
/* -------------------------------------------------------------------------- */

type DesignCategoryId =
  | "general"
  | "colors"
  | "typography"
  | "layout"
  | "buttons"
  | "inputs"
  | "cards"
  | "tables"
  | "navigation"
  | "overlays"
  | "components";

const CATEGORY_ICONS: Record<ComponentCategoryId, typeof SlidersHorizontal> = {
  actions: MousePointerClick,
  forms: TextCursorInput,
  data: Table2,
  feedback: Bell,
  overlays: AppWindow,
  navigation: Compass,
};

const SCOPE_KINDS = ["global", "module", "page", "component"] as const;
type ScopeKind = (typeof SCOPE_KINDS)[number];
const SCOPE_OPTIONS = SCOPE_KINDS.map((value) => ({ value, label: value }));
const DEFAULT_PAGE_KEY = ENTERPRISE_NAV_ITEMS.find((item) => item.key === "posTerminal")?.key
  ?? ENTERPRISE_NAV_ITEMS[0]?.key
  ?? "";
const DEFAULT_MODULE_ID = ENTERPRISE_SECTIONS[0]?.id ?? "overview";
const DEFAULT_COMPONENT_ID: ComponentId = "button";

const DESIGN_CATEGORIES: Array<{ id: DesignCategoryId; icon: typeof SlidersHorizontal }> = [
  { id: "general", icon: SlidersHorizontal },
  { id: "colors", icon: Palette },
  { id: "typography", icon: Type },
  { id: "layout", icon: LayoutDashboard },
  { id: "buttons", icon: MousePointerClick },
  { id: "inputs", icon: TextCursorInput },
  { id: "cards", icon: AppWindow },
  { id: "tables", icon: Table2 },
  { id: "navigation", icon: Compass },
  { id: "overlays", icon: Layers },
  { id: "components", icon: Boxes },
];

const DEVICES = [
  { id: "desktop", icon: Monitor, width: "100%" },
  { id: "tablet", icon: Tablet, width: 768 },
  { id: "mobile", icon: Smartphone, width: 390 },
] as const;

type DeviceKey = (typeof DEVICES)[number]["id"];
type PreviewStateSetter = (componentId: ComponentId, state: string) => void;

type FieldKind = "text" | "color" | "number" | "select" | "boolean";
interface GlobalField {
  key: string;
  label: string;
  kind: FieldKind;
  path?: string;
  colorKey?: ThemeColorKey;
  action?: "appearance" | "radiusScale";
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: Array<{ value: string; label: string }>;
}

const FONT_OPTIONS = [
  { value: "inter", label: "Inter" },
  { value: "system", label: "System" },
  { value: "tamil", label: "Tamil" },
  { value: "serif", label: "Serif" },
  { value: "mono", label: "Monospace" },
];
const APPEARANCE_OPTIONS = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];
const DENSITY_OPTIONS = [
  { value: "compact", label: "Compact" },
  { value: "comfortable", label: "Comfortable" },
  { value: "spacious", label: "Spacious" },
];
const RADIUS_OPTIONS = ["none", "xs", "sm", "md", "lg", "xl", "custom"].map((value) => ({
  value,
  label: value.charAt(0).toUpperCase() + value.slice(1),
}));

/** Global controls now live in the Designer (one place for the whole theme). */
const GLOBAL_FIELDS: Record<Exclude<DesignCategoryId, "components">, GlobalField[]> = {
  general: [
    { key: "themeName", label: "Theme name", kind: "text", path: "themeName" },
    { key: "appearance", label: "Mode", kind: "select", action: "appearance", options: APPEARANCE_OPTIONS },
    { key: "density", label: "Density", kind: "select", path: "density", options: DENSITY_OPTIONS },
    { key: "showShadows", label: "Card shadows", kind: "boolean", path: "showShadows" },
    { key: "cardOpacity", label: "Card opacity", kind: "number", path: "cardOpacity", min: 20, max: 100, unit: "%" },
    { key: "controlHeight", label: "Control height", kind: "number", path: "controlHeight", min: 28, max: 56, unit: "px" },
  ],
  colors: [
    { key: "background", label: "Application background", kind: "color", colorKey: "background" },
    { key: "foreground", label: "Primary text", kind: "color", colorKey: "foreground" },
    { key: "card", label: "Card surface", kind: "color", colorKey: "card" },
    { key: "surface", label: "Muted surface", kind: "color", colorKey: "surface" },
    { key: "primary", label: "Primary color", kind: "color", colorKey: "primary" },
    { key: "secondary", label: "Secondary color", kind: "color", colorKey: "secondary" },
    { key: "accent", label: "Accent color", kind: "color", colorKey: "accent" },
    { key: "muted", label: "Muted text", kind: "color", colorKey: "muted" },
    { key: "border", label: "Border", kind: "color", colorKey: "border" },
    { key: "divider", label: "Divider", kind: "color", colorKey: "divider" },
    { key: "link", label: "Link", kind: "color", colorKey: "link" },
  ],
  typography: [
    { key: "bodyFont", label: "Body font", kind: "select", path: "typography.bodyFont", options: FONT_OPTIONS },
    { key: "headingFont", label: "Heading font", kind: "select", path: "typography.headingFont", options: FONT_OPTIONS },
    { key: "baseSize", label: "Base font size", kind: "number", path: "typography.baseSize", min: 12, max: 20, unit: "px" },
    { key: "bodySize", label: "Body text size", kind: "number", path: "typography.bodySize", min: 12, max: 20, unit: "px" },
    { key: "smallSize", label: "Small text size", kind: "number", path: "typography.smallSize", min: 10, max: 16, unit: "px" },
    { key: "h1", label: "H1 size", kind: "number", path: "typography.h1", min: 24, max: 64, unit: "px" },
    { key: "h2", label: "H2 size", kind: "number", path: "typography.h2", min: 20, max: 52, unit: "px" },
    { key: "h3", label: "H3 size", kind: "number", path: "typography.h3", min: 16, max: 40, unit: "px" },
    { key: "weight", label: "Body font weight", kind: "number", path: "typography.weight", min: 300, max: 800, step: 100 },
    { key: "headingWeight", label: "Heading font weight", kind: "number", path: "typography.headingWeight", min: 400, max: 900, step: 100 },
    { key: "lineHeight", label: "Line height", kind: "number", path: "typography.lineHeight", min: 1, max: 2.2, step: 0.1 },
    { key: "letterSpacing", label: "Letter spacing", kind: "number", path: "typography.letterSpacing", min: -2, max: 4, step: 0.5, unit: "px" },
    { key: "textTransform", label: "Text transform", kind: "select", path: "typography.textTransform", options: [
      { value: "none", label: "None" }, { value: "uppercase", label: "Uppercase" }, { value: "capitalize", label: "Capitalize" },
    ] },
  ],
  layout: [
    { key: "themeRadiusScale", label: "Global radius scale", kind: "select", action: "radiusScale", options: RADIUS_OPTIONS },
    { key: "pagePadding", label: "Page padding", kind: "number", path: "layout.pagePadding", min: 8, max: 48, unit: "px" },
    { key: "pagePaddingLg", label: "Large page padding", kind: "number", path: "layout.pagePaddingLg", min: 12, max: 64, unit: "px" },
    { key: "sectionGap", label: "Section spacing", kind: "number", path: "layout.sectionGap", min: 8, max: 48, unit: "px" },
    { key: "gridGap", label: "Grid gap", kind: "number", path: "layout.gridGap", min: 4, max: 40, unit: "px" },
    { key: "componentGap", label: "Component gap", kind: "number", path: "layout.componentGap", min: 4, max: 32, unit: "px" },
    { key: "contentMaxWidth", label: "Content max width", kind: "number", path: "layout.contentMaxWidth", min: 960, max: 2400, step: 40, unit: "px" },
    { key: "transitionSpeed", label: "Transition duration", kind: "number", path: "layout.transitionSpeed", min: 0, max: 600, step: 25, unit: "ms" },
    { key: "focusOffset", label: "Focus offset", kind: "number", path: "designTokens.focusOffset", min: 0, max: 8, unit: "px" },
    { key: "borderStyle", label: "Border style", kind: "select", path: "designTokens.borderStyle", options: [
      { value: "solid", label: "Solid" }, { value: "dashed", label: "Dashed" }, { value: "none", label: "None" },
    ] },
  ],
  buttons: [
    { key: "buttonRadius", label: "Button corner radius", kind: "number", path: "buttonRadius", min: 0, max: 28, unit: "px" },
    { key: "buttonsHeight", label: "Button height", kind: "number", path: "buttons.height", min: 28, max: 56, unit: "px" },
    { key: "buttonsPaddingX", label: "Button padding", kind: "number", path: "buttons.paddingX", min: 4, max: 32, unit: "px" },
    { key: "buttonsFontSize", label: "Button font size", kind: "number", path: "buttons.fontSize", min: 10, max: 20, unit: "px" },
    { key: "buttonsFontWeight", label: "Button font weight", kind: "number", path: "buttons.fontWeight", min: 400, max: 800, step: 100 },
    { key: "buttonsIconGap", label: "Icon spacing", kind: "number", path: "buttons.iconGap", min: 0, max: 24, unit: "px" },
    { key: "buttonsShadow", label: "Button shadow", kind: "boolean", path: "buttons.shadow" },
    { key: "buttonsUppercase", label: "Uppercase labels", kind: "boolean", path: "buttons.uppercase" },
  ],
  inputs: [
    { key: "inputsRadius", label: "Input corner radius", kind: "number", path: "inputs.radius", min: 0, max: 24, unit: "px" },
    { key: "inputsHeight", label: "Input height", kind: "number", path: "inputs.height", min: 28, max: 56, unit: "px" },
    { key: "inputsPaddingX", label: "Input padding", kind: "number", path: "inputs.paddingX", min: 4, max: 28, unit: "px" },
    { key: "inputsLabelSize", label: "Label size", kind: "number", path: "inputs.labelSize", min: 10, max: 18, unit: "px" },
    { key: "inputsFocusRingWidth", label: "Focus ring width", kind: "number", path: "inputs.focusRingWidth", min: 0, max: 6, unit: "px" },
    { key: "inputsDisabledOpacity", label: "Disabled opacity", kind: "number", path: "inputs.disabledOpacity", min: 0.2, max: 1, step: 0.1 },
    { key: "inputsTextareaMinHeight", label: "Textarea minimum height", kind: "number", path: "inputs.textareaMinHeight", min: 48, max: 320, unit: "px" },
  ],
  cards: [
    { key: "cardRadius", label: "Card corner radius", kind: "number", path: "cardRadius", min: 0, max: 28, unit: "px" },
    { key: "cardsBorderWidth", label: "Card border width", kind: "number", path: "cards.borderWidth", min: 0, max: 4, unit: "px" },
    { key: "cardsTitleSize", label: "Card title size", kind: "number", path: "cards.titleSize", min: 12, max: 28, unit: "px" },
    { key: "cardsDescriptionSize", label: "Card description size", kind: "number", path: "cards.descriptionSize", min: 10, max: 20, unit: "px" },
    { key: "cardsElevation", label: "Card elevation", kind: "number", path: "cards.elevation", min: 0, max: 4 },
    { key: "cardsHeaderStyle", label: "Card header style", kind: "select", path: "cards.headerStyle", options: [
      { value: "plain", label: "Plain" }, { value: "bordered", label: "Bordered" }, { value: "tinted", label: "Tinted" },
    ] },
    { key: "cardsHoverEffect", label: "Card hover effect", kind: "select", path: "cards.hoverEffect", options: [
      { value: "none", label: "None" }, { value: "tint", label: "Tint" }, { value: "border", label: "Border" }, { value: "lift", label: "Elevate" },
    ] },
  ],
  tables: [
    { key: "tablesRadius", label: "Table corner radius", kind: "number", path: "tables.radius", min: 0, max: 24, unit: "px" },
    { key: "tablesHeaderSize", label: "Header font size", kind: "number", path: "tables.headerSize", min: 9, max: 18, unit: "px" },
    { key: "tablesCellPadding", label: "Cell padding", kind: "number", path: "tables.cellPadding", min: 4, max: 28, unit: "px" },
    { key: "tablesBorderWidth", label: "Border width", kind: "number", path: "tables.borderWidth", min: 0, max: 4, unit: "px" },
    { key: "tablesPaginationRadius", label: "Pagination radius", kind: "number", path: "tables.paginationRadius", min: 0, max: 24, unit: "px" },
    { key: "tablesShadow", label: "Table shadow", kind: "boolean", path: "tables.shadow" },
  ],
  navigation: [
    { key: "sidebarPosition", label: "Sidebar position", kind: "select", path: "layout.sidebarPosition", options: [
      { value: "left", label: "Left" }, { value: "right", label: "Right" },
    ] },
    { key: "sidebarWidth", label: "Sidebar width", kind: "number", path: "sidebar.width", min: 180, max: 360, unit: "px" },
    { key: "sidebarCollapsedWidth", label: "Collapsed width", kind: "number", path: "sidebar.collapsedWidth", min: 48, max: 140, unit: "px" },
    { key: "sidebarItemHeight", label: "Menu item height", kind: "number", path: "sidebar.itemHeight", min: 28, max: 64, unit: "px" },
    { key: "sidebarItemGap", label: "Menu item spacing", kind: "number", path: "sidebar.itemGap", min: 0, max: 16, unit: "px" },
    { key: "headerHeight", label: "Header height", kind: "number", path: "header.height", min: 48, max: 96, unit: "px" },
    { key: "headerAlignment", label: "Header alignment", kind: "select", path: "header.alignment", options: [
      { value: "start", label: "Start" }, { value: "center", label: "Center" }, { value: "end", label: "End" },
    ] },
    { key: "headerSticky", label: "Sticky header", kind: "boolean", path: "header.sticky" },
  ],
  overlays: [
    { key: "modalWidth", label: "Modal width", kind: "number", path: "overlays.modalWidth", min: 320, max: 960, unit: "px" },
    { key: "modalRadius", label: "Modal corner radius", kind: "number", path: "overlays.modalRadius", min: 0, max: 32, unit: "px" },
    { key: "backdropOpacity", label: "Backdrop opacity", kind: "number", path: "overlays.backdropOpacity", min: 0, max: 100, unit: "%" },
    { key: "popupRadius", label: "Popup radius", kind: "number", path: "overlays.popupRadius", min: 0, max: 24, unit: "px" },
    { key: "tooltipRadius", label: "Tooltip radius", kind: "number", path: "overlays.tooltipRadius", min: 0, max: 20, unit: "px" },
    { key: "animationMs", label: "Animation duration", kind: "number", path: "overlays.animationMs", min: 0, max: 800, unit: "ms" },
    { key: "toastPosition", label: "Toast position", kind: "select", path: "badges.toastPosition", options: [
      { value: "top-right", label: "Top right" }, { value: "top-center", label: "Top center" },
      { value: "bottom-right", label: "Bottom right" }, { value: "bottom-left", label: "Bottom left" },
    ] },
    { key: "toastAnimation", label: "Toast animation", kind: "select", path: "badges.toastAnimation", options: [
      { value: "slide", label: "Slide" }, { value: "fade", label: "Fade" }, { value: "none", label: "None" },
    ] },
  ],
};

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Preview-only aliases for the runtime token names that `applyThemeBuilder`
 * writes on <html> for the app's *active* mode. Without these, a dark preview
 * would inherit light table/input colours from the page while the rest of the
 * surface is dark. It reuses the same config; it is not a second theme engine.
 */
function hexWithAlpha(hex: string, alpha: number): string {
  const value = hex.replace("#", "");
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function getPreviewRuntimeAliases(config: ThemeBuilderConfig, mode: StudioMode): Record<string, string> {
  const colors = config.colors[mode];
  return {
    "--subtle": hexWithAlpha(colors.muted, 0.75),
    "--sidebar-muted": colors.sidebarMuted,
    "--sidebar-border": colors.sidebarBorder,
    "--theme-input-error": colors.inputError,
    "--theme-input-success": colors.inputSuccess,
    "--theme-table-header-bg": colors.tableHeader,
    "--theme-table-header-fg": colors.tableHeaderText,
    "--theme-table-body-bg": colors.tableBody,
    "--theme-table-alt-bg": colors.tableAlt,
    "--theme-table-hover-bg": colors.tableHover,
    "--theme-table-border-color": colors.tableBorder,
    "--theme-input-bg": colors.inputBackground,
    "--theme-input-fg": colors.inputText,
    "--theme-input-placeholder": colors.inputPlaceholder,
    "--theme-input-border-color": colors.inputBorder,
    "--theme-input-focus-color": colors.inputFocus,
    "--theme-search-border": colors.searchBorder,
    "--theme-topbar-color": colors.topbarText,
    "--theme-header-bg": colors.header,
    "--theme-navigation-bg": colors.navigation,
    "--theme-modal-bg": colors.modalBackground,
    "--theme-dropdown-bg": colors.dropdownBackground,
    "--theme-tooltip-bg": colors.tooltipBackground,
    "--theme-tooltip-fg": colors.tooltipText,
    "--theme-badge-neutral": colors.badgeNeutral,
    "--theme-card-border-color": colors.cardBorder,
    "--theme-card-title-color": colors.cardTitle,
    "--theme-card-description-color": colors.cardDescription,
    "--theme-sidebar-icon-color": colors.sidebarIcon,
    "--theme-sidebar-indicator-color": colors.sidebarIndicator,
  };
}

/**
 * Computed preview styling only: every variable is read from the live theme
 * config and the width comes from the selected device. These are intentional
 * runtime values for the sandbox, not static styles bypassing design tokens.
 */
function previewStyle(
  config: ThemeBuilderConfig,
  mode: StudioMode,
  width: string | number
): CSSProperties {
  return {
    ...getThemePreviewVariables(config, mode),
    ...getPreviewRuntimeAliases(config, mode),
    width: "100%",
    // Cap the preview at the selected device width but never exceed its
    // container, so a 390px preview does not force a horizontal scrollbar.
    maxWidth: width === "100%" ? "100%" : width,
  } as CSSProperties;
}

function labelForComponent(locale: string, id: ComponentId, fallback: string): string {
  const label = builderLabel(locale, `component.${id}`);
  return label.startsWith("component.") ? fallback : label;
}

function labelForState(locale: string, state: string): string {
  const label = builderLabel(locale, `state.${state}`);
  if (!label.startsWith("state.")) return label;
  return state.replace(/([A-Z])/g, " $1").replace(/^./, (letter) => letter.toUpperCase());
}

function labelForSection(locale: string, section: string): string {
  const key = section === "colors" ? "section.colorsProperty" : `section.${section}`;
  return builderLabel(locale, key);
}

function optionLabel(locale: string, field: GlobalField, value: string): string {
  const translated = builderOptionLabel(locale, value);
  if (translated !== value) return translated;
  return field.options?.find((option) => option.value === value)?.label ?? value;
}

function InteractiveSwitch({ state }: { state: string }) {
  const [checked, setChecked] = useState(state === "on");
  return (
    <Switch
      checked={checked}
      onCheckedChange={setChecked}
      label={checked ? "Enabled" : "Disabled"}
      disabled={state === "disabled"}
    />
  );
}

function InteractiveDropdown({ state, label }: { state: string; label: string }) {
  return (
    <Dropdown defaultOpen={state === "open"}>
      <DropdownTrigger asChild>
        <Button size="sm" variant="secondary" disabled={state === "disabled"}>
          Open menu
        </Button>
      </DropdownTrigger>
      <DropdownContent label={label}>
        <DropdownItem id="edit" selected={state === "selected"}>Edit order</DropdownItem>
        <DropdownItem id="duplicate">Duplicate</DropdownItem>
        <DropdownItem id="void" variant="danger">Void order</DropdownItem>
      </DropdownContent>
    </Dropdown>
  );
}

/* -------------------------------------------------------------------------- */
/* Real shared-component previews                                             */
/* -------------------------------------------------------------------------- */

function ComponentPreview({
  id,
  state,
  mode,
  locale,
  config,
  onToast,
  label,
}: {
  id: ComponentId;
  state: string;
  mode: StudioMode;
  locale: string;
  config: ThemeBuilderConfig;
  onToast: (tone: ToastTone) => void;
  label: (key: string) => string;
}) {
  const suffix = mode;
  const [checked, setChecked] = useState(state === "checked");
  const [radio, setRadio] = useState("dine-in");
  const [tab, setTab] = useState("details");
  const [page, setPage] = useState(2);

  // The inline styles below force a specific preview STATE (hover/focus/active)
  // using the live component tokens; they are computed sandbox values, not
  // static styling of production controls.
  switch (id) {
    case "button":
      if (state === "hover") {
        return <Button size="sm" style={{ background: "var(--button-primary-hover-bg)" }}>Save order</Button>;
      }
      if (state === "focus") {
        return (
          <Button
            size="sm"
            style={{ outline: "2px solid var(--button-primary-focus-ring)", outlineOffset: 2 }}
          >
            Save order
          </Button>
        );
      }
      if (state === "active") {
        return <Button size="sm" style={{ background: "var(--button-primary-active-bg)" }}>Save order</Button>;
      }
      if (state === "disabled") {
        return <Button size="sm" disabled>Save order</Button>;
      }
      if (state === "loading") {
        return <Button size="sm" isPending>Saving</Button>;
      }
      return (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm">Save order</Button>
          <Button size="sm" variant="secondary">Cancel</Button>
          <Button size="sm" variant="outline"><Copy size={14} aria-hidden />Copy</Button>
          <Button size="sm" variant="ghost">Later</Button>
          <Button size="sm" variant="destructive">Delete</Button>
          <Button size="sm" isPending>Saving</Button>
          <Button size="icon-sm" aria-label="More actions"><Copy size={14} aria-hidden /></Button>
        </div>
      );
    case "buttonGroup":
      return (
        <ButtonGroup>
          <Button size="sm" variant="secondary" disabled={state === "disabled"}>Previous</Button>
          <Button size="sm" variant="secondary" disabled={state === "disabled"}>Next</Button>
          <Button size="sm" variant="secondary" isPending={state === "loading"}>Refresh</Button>
        </ButtonGroup>
      );
    case "toggleButton":
      return (
        <div className="flex flex-wrap items-center gap-2">
          <ToggleButton value="grid" icon={<Table2 size={14} aria-hidden />} defaultSelected={state === "selected"}>
            Grid
          </ToggleButton>
          <ToggleButton value="list" icon={<TextCursorInput size={14} aria-hidden />}>
            List
          </ToggleButton>
          <CloseButton label="Close preview" disabled={state === "disabled"} />
        </div>
      );
    case "input": {
      const inputId = `studio-input-${suffix}-${state}`;
      const shared = {
        id: inputId,
        placeholder: "Enter table number",
        className: "w-full max-w-xs",
      };
      const input = (extra: Record<string, unknown> = {}) => (
        <Input key={`${suffix}-${state}`} {...shared} {...extra} />
      );
      if (state === "filled") {
        return <Field label="Table number" htmlFor={inputId}>{input({ defaultValue: "A12" })}</Field>;
      }
      if (state === "hover") {
        return <Field label="Table number" htmlFor={inputId}>{input({ "data-preview-state": "hover" })}</Field>;
      }
      if (state === "focus") {
        return (
          <Field label="Table number" htmlFor={inputId}>
            {input({ "data-preview-state": "focus", className: "w-full max-w-xs ring-2 ring-[var(--input-focus-border)]" })}
          </Field>
        );
      }
      if (state === "disabled") {
        return <Field label="Table number" htmlFor={inputId}>{input({ disabled: true, value: "Branch 01", readOnly: true })}</Field>;
      }
      if (state === "readOnly") {
        return <Field label="Table number" htmlFor={inputId}>{input({ value: "A12", readOnly: true })}</Field>;
      }
      if (state === "error") {
        return (
          <Field label="Table number" htmlFor={inputId} error={label("state.error")}>
            {input({ invalid: true, defaultValue: "" })}
          </Field>
        );
      }
      if (state === "success") {
        return (
          <Field label="Table number" htmlFor={inputId}>
            {input({ "data-valid": "true", defaultValue: "A12" })}
            <p className="mt-1 text-micro text-success">{label("state.success")}</p>
          </Field>
        );
      }
      return <Field label="Table number" htmlFor={inputId}>{input()}</Field>;
    }
    case "select":
      return (
        <Select
          key={`${suffix}-${state}`}
          label="Service type"
          placeholder="Choose a service"
          options={[
            { id: "dine-in", label: "Dine in" },
            { id: "takeaway", label: "Takeaway" },
            { id: "delivery", label: "Delivery" },
          ]}
          value={state === "disabled" ? undefined : "dine-in"}
          disabled={state === "disabled"}
          error={state === "error" ? "Choose a service" : undefined}
        />
      );
    case "textarea":
      return (
        <Field label="KOT note" htmlFor={`studio-textarea-${suffix}`}>
          <TextArea
            id={`studio-textarea-${suffix}`}
            rows={3}
            placeholder="Add a kitchen note"
            disabled={state === "disabled"}
            invalid={state === "error"}
            className="w-full max-w-md"
          />
        </Field>
      );
    case "checkbox":
      return (
        <Checkbox
          label="Include garnish"
          description="Applied to every item in this order"
          checked={state === "disabled" ? false : checked}
          disabled={state === "disabled"}
          onCheckedChange={setChecked}
        />
      );
    case "switch":
      return <InteractiveSwitch state={state} />;
    case "radio":
      return (
        <RadioGroup
          name={`studio-radio-${suffix}`}
          value={radio}
          onValueChange={setRadio}
          aria-label="Order type"
        >
          <Radio label="Dine in" value="dine-in" disabled={state === "disabled"} />
          <Radio label="Takeaway" value="takeaway" disabled={state === "disabled"} />
        </RadioGroup>
      );
    case "card":
      return (
        <Card
          data-preview-state={state}
          className={`max-w-sm ${
            state === "hover"
              ? "shadow-[var(--shadow-lift-value)]"
              : state === "selected"
                ? "border-primary bg-primary-light"
                : state === "disabled"
                  ? "opacity-60"
                  : ""
          }`}
        >
          <CardHeader>
            <CardTitle>Service summary</CardTitle>
            <CardDescription>Shared card component preview</CardDescription>
          </CardHeader>
          <CardContent className="text-xs text-muted">18 active orders · 6 tables occupied</CardContent>
          <CardFooter>
            <Button size="sm" variant="secondary" disabled={state === "disabled"}>View details</Button>
          </CardFooter>
        </Card>
      );
    case "table":
      if (state === "empty") {
        return <EmptyState title="No orders" description="New orders appear here as they are placed." />;
      }
      if (state === "error") {
        return <ErrorState title="Orders unavailable" description="The service could not load this list." />;
      }
      if (state === "loading") {
        return <SkeletonTable rows={3} columns={3} label="Loading orders" />;
      }
      return (
        <Table>
          <TableContent>
            <TableHeader>
              <TableRow>
                <TableColumn allowsSorting sortDirection="ascending">Order</TableColumn>
                <TableColumn>Status</TableColumn>
                <TableColumn className="text-right">Total</TableColumn>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow className={state === "hoverRow" ? "bg-[var(--table-row-hover)]" : undefined}>
                <TableCell>Order 1024</TableCell>
                <TableCell><Badge tone="warning" variant="soft">Preparing</Badge></TableCell>
                <TableCell className="text-right">₹ 480.00</TableCell>
              </TableRow>
              <TableRow
                selected={state === "selectedRow"}
                className={state === "striped" ? "bg-[var(--table-alt-row-bg)]" : undefined}
              >
                <TableCell>Order 1025</TableCell>
                <TableCell><Badge tone="success" variant="soft">Ready</Badge></TableCell>
                <TableCell className="text-right">₹ 260.00</TableCell>
              </TableRow>
            </TableBody>
          </TableContent>
        </Table>
      );
    case "badge":
      return (
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={state === "success" ? "success" : state === "warning" ? "warning" : state === "danger" ? "danger" : state === "info" ? "info" : "neutral"} variant={state === "outline" ? "outline" : "soft"}>
            {labelForState(locale, state)}
          </Badge>
          <TagGroup label={label("studio.tags")}>
            <Tag id="table-12" tone="neutral">Table 12</Tag>
          </TagGroup>
        </div>
      );
    case "avatar":
      if (state === "group") {
        return (
          <AvatarGroup
            label="Service team"
            size="sm"
            items={[
              { name: "Arjun Kumar" },
              { name: "Meena Iyer" },
              { name: "Priya Rao" },
            ]}
            max={2}
          />
        );
      }
      return <Avatar name="Arjun Kumar" size={state === "large" ? "lg" : state === "small" ? "sm" : "md"} />;
    case "pagination":
      return (
        <Pagination
          page={page}
          totalPages={5}
          onPageChange={setPage}
          disabled={state === "disabled"}
          label="Preview pages"
        />
      );
    case "progress":
      if (state === "indeterminate") return <ProgressBar isIndeterminate label="Syncing orders" />;
      return (
        <Progress
          value={state === "complete" ? 100 : 68}
          tone={state === "error" ? "danger" : "primary"}
          label="Order preparation"
        />
      );
    case "alert": {
      const tone = state === "success" ? "success" : state === "warning" ? "warning" : state === "danger" ? "danger" : "info";
      return <Alert tone={tone} title={labelForState(locale, state)} description="Shared inline feedback component." />;
    }
    case "toast":
      return (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => onToast("success")}>Test Success</Button>
            <Button size="sm" variant="secondary" onClick={() => onToast("error")}>Test Error</Button>
            <Button size="sm" variant="secondary" onClick={() => onToast("warning")}>Test Warning</Button>
            <Button size="sm" variant="secondary" onClick={() => onToast("info")}>Test Information</Button>
          </div>
          <p className="text-micro text-muted">{label("studio.toastHint")}</p>
          {state === "action" || state === "progress" ? (
            <Badge tone="info" variant="outline">{labelForState(locale, state)}</Badge>
          ) : null}
        </div>
      );
    case "skeleton":
      if (state === "card") return <SkeletonCard label="Loading card" />;
      if (state === "table") return <SkeletonTable rows={2} columns={3} label="Loading table" />;
      return <SkeletonText lines={state === "text" ? 3 : 2} label="Loading content" />;
    case "spinner":
      return <Spinner size={state === "large" ? 32 : state === "small" ? 14 : 20} label="Loading preview" />;
    case "modal":
      return (
        <Dialog>
          <DialogTrigger asChild>
            <Button size="sm">{state === "destructive" ? "Delete order" : "Open modal"}</Button>
          </DialogTrigger>
          <DialogContent closeLabel="Close modal" className={state === "fullscreen" ? "max-w-[var(--layout-studio-modal-max-width)]" : undefined}>
            <DialogHeader>
              <DialogTitle>{labelForState(locale, state)}</DialogTitle>
              <DialogDescription>This preview uses the real shared dialog component.</DialogDescription>
            </DialogHeader>
            {state === "loading" ? <div className="py-3"><Spinner label="Working" /></div> : null}
            {state === "error" ? <Alert tone="danger" title="Could not save" description="Check the connection and retry." /> : null}
            <DialogFooter>
              {state === "confirmation" || state === "destructive" ? (
                <>
                  <DialogClose asChild><Button size="sm" variant="secondary">Cancel</Button></DialogClose>
                  <DialogClose asChild>
                    <Button size="sm" variant={state === "destructive" ? "danger" : "primary"}>
                      {state === "destructive" ? "Delete" : "Confirm"}
                    </Button>
                  </DialogClose>
                </>
              ) : (
                <DialogClose asChild><Button size="sm">Close</Button></DialogClose>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>
      );
    case "dropdown":
      return <InteractiveDropdown state={state} label={label("component.dropdown")} />;
    case "tooltip":
      return (
        <Tooltip content="Additional order information" side="top">
          <Button size="sm" variant="secondary">Hover or focus</Button>
        </Tooltip>
      );
    case "drawer":
      return (
        <Sheet>
          <SheetTrigger asChild><Button size="sm" variant="secondary">Open drawer</Button></SheetTrigger>
          <SheetContent closeLabel="Close drawer" side="right">
            <SheetHeader>
              <SheetTitle>Order details</SheetTitle>
              <SheetDescription>Shared drawer surface with scoped tokens.</SheetDescription>
            </SheetHeader>
            <div className="px-4 py-2 text-sm text-muted">Order 1024 · 2 items · ₹ 480.00</div>
            <SheetFooter>
              <SheetClose asChild><Button size="sm">Done</Button></SheetClose>
            </SheetFooter>
          </SheetContent>
        </Sheet>
      );
    case "tabs": {
      // Only pass an explicit prop when this mode has a saved override. Without
      // one, the real Tabs falls back to the global theme marker (or its center
      // default), so the preview behaves exactly like a production instance.
      const savedAlignment = hasComponentOverride(config, "tabs", mode, "alignment")
        ? String(getComponentPropertyValue(config, "tabs", mode, "alignment"))
        : "";
      const alignment =
        savedAlignment === "start" || savedAlignment === "center" || savedAlignment === "end"
          ? (savedAlignment as "start" | "center" | "end")
          : undefined;
      return (
        <Tabs value={tab} onValueChange={setTab} variant="primary" align={alignment}>
          <TabsList label="Order sections">
            <TabsTrigger value="details">Details</TabsTrigger>
            <TabsTrigger value="items" disabled={state === "disabled"}>Items</TabsTrigger>
            <TabsTrigger value="payment" disabled={state === "disabled"}>Payment</TabsTrigger>
          </TabsList>
          <TabsContent value="details" className="mt-3 text-xs text-muted">Order details content</TabsContent>
          <TabsContent value="items" className="mt-3 text-xs text-muted">Order items content</TabsContent>
          <TabsContent value="payment" className="mt-3 text-xs text-muted">Payment content</TabsContent>
        </Tabs>
      );
    }
    case "verticalTabs":
      return (
        <VerticalTabs value={tab} onValueChange={setTab}>
          <VerticalTabsList label="Order sections">
            <VerticalTabsTrigger value="details">Details</VerticalTabsTrigger>
            <VerticalTabsTrigger value="items" disabled={state === "disabled"}>Items</VerticalTabsTrigger>
            <VerticalTabsTrigger value="payment" disabled={state === "disabled"}>Payment</VerticalTabsTrigger>
          </VerticalTabsList>
          <VerticalTabsContent value="details" className="mt-3 text-xs text-muted">Order details content</VerticalTabsContent>
          <VerticalTabsContent value="items" className="mt-3 text-xs text-muted">Order items content</VerticalTabsContent>
          <VerticalTabsContent value="payment" className="mt-3 text-xs text-muted">Payment content</VerticalTabsContent>
        </VerticalTabs>
      );
    case "breadcrumbs":
      return (
        <Breadcrumbs
          label="Order path"
          items={[
            { label: "Orders" },
            { label: "Order 1024" },
            { label: "Details" },
          ]}
        />
      );
    case "statCard":
      return (
        <div className="stat-card w-full max-w-xs">
          <p className="text-xs text-muted">Gross sales</p>
          <p className="metric-value">₹1,84,250.00</p>
        </div>
      );
    case "dataTable":
      return (
        <div className="w-full max-w-md overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableColumn>Order</TableColumn>
                <TableColumn>Total</TableColumn>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell>#1024</TableCell>
                <TableCell className="tabular-nums">₹590.00</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      );
    case "emptyState":
      return <EmptyState className="w-full" title="No orders" description="New orders appear here." compact />;
    case "numpad":
      return <Numpad value="250" onChange={() => undefined} label="Amount" className="w-full max-w-xs" />;
    case "stepper":
      return (
        <div className="flex items-center gap-2">
          <button type="button" className="btn-secondary size-11" aria-label="Decrease">−</button>
          <span className="tabular-nums">2</span>
          <button type="button" className="btn-secondary size-11" aria-label="Increase">+</button>
        </div>
      );
    case "commandPalette":
      return (
        <div className="w-full max-w-sm rounded-[var(--radius-lg)] border border-line bg-card p-3">
          <p className="text-xs text-muted">Search screens and actions…</p>
          <p className="mt-2 text-sm font-semibold">⌘K · Command palette</p>
        </div>
      );
    case "appShell":
      return (
        <div className="grid w-full max-w-md gap-2" style={{ gridTemplateColumns: "120px minmax(0,1fr)" }}>
          <div className="rounded-[var(--sv-radius)] bg-[var(--sv-sidebar-bg)] p-3 text-xs text-[var(--sv-sidebar-fg)]">Sidebar</div>
          <div className="grid gap-2">
            <div className="h-10 rounded-[var(--sv-radius)] bg-[var(--sv-topbar-bg)] p-2 text-xs">Top bar</div>
            <div className="h-10 rounded-[var(--sv-radius)] bg-[var(--sv-nav-active-bg)] p-2 text-xs text-[var(--sv-nav-active-fg)]">Active item</div>
          </div>
        </div>
      );
    case "bentoCard":
      return (
        <div className="w-full max-w-sm rounded-[var(--sv-bento-radius)] border border-[var(--sv-bento-border)] bg-[var(--sv-bento-bg)] p-4">
          <p className="text-xs text-muted">Gross sales</p>
          <p className="metric-value">₹1,84,250.00</p>
        </div>
      );
    case "posSurface":
      return (
        <div className="w-full max-w-md rounded-[var(--pos-radius)] bg-[var(--pos-header-bg)] p-4 text-[var(--pos-header-fg)]">
          <p className="text-sm font-semibold">Point of Sale</p>
          <p className="text-xs opacity-80">Touch-first order entry</p>
        </div>
      );
    case "deckSurface":
      return (
        <div className="w-full max-w-md overflow-hidden rounded-[var(--deck-panel-radius)] border border-[var(--deck-panel-border)] bg-[var(--deck-panel-bg)]">
          <div className="border-b border-[var(--deck-table-border)] bg-[var(--deck-table-header-bg)] p-2 text-xs">Orders</div>
          <div className="flex items-center justify-between p-3">
            <span className="text-sm">Gross sales</span>
            <span className="font-semibold tabular-nums" style={{ fontSize: "var(--deck-metric-size)" }}>₹1,84,250</span>
          </div>
        </div>
      );
    default:
      return <p className="text-xs text-muted">Preview unavailable.</p>;
  }
}

/* -------------------------------------------------------------------------- */
/* Controls                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Text editor for colour values. The caller keys this child by the store
 * value, so external resets remount it instead of synchronising draft state
 * in an effect. Every input is explicitly labelled for assistive technology.
 */
function ColorTextInput({
  value,
  label,
  id,
  onChange,
}: {
  value: unknown;
  label: string;
  id: string;
  onChange: (value: string) => void;
}) {
  const text = String(value);
  const [draft, setDraft] = useState(text);
  const commitRef = useRef(onChange);

  useEffect(() => {
    commitRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (draft === text) return;
    if (!/^#[0-9a-f]{6}$/i.test(draft) && draft !== "transparent") return;
    const timer = window.setTimeout(() => commitRef.current(draft), 180);
    return () => window.clearTimeout(timer);
  }, [draft, text]);

  return (
    <input
      id={id}
      type="text"
      className="control-input h-9 w-full min-w-0"
      aria-label={label}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (/^#[0-9a-f]{6}$/i.test(draft) || draft === "transparent") {
          onChange(draft);
        } else {
          setDraft(text);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
    />
  );
}

function PropertyControl({
  componentId,
  property,
  mode,
  config,
  locale,
  label,
  onChange,
  onReset,
}: {
  componentId: ComponentId;
  property: ComponentPropertyDefinition;
  mode: StudioMode;
  config: ThemeBuilderConfig;
  locale: string;
  label: (key: string) => string;
  onChange: (value: string | number | boolean) => void;
  onReset: () => void;
}) {
  const value = getComponentPropertyValue(config, componentId, mode, property.key) ?? property.defaultValue;
  const overridden = hasComponentOverride(config, componentId, mode, property.key);

  const reset = (
    <button
      type="button"
      className="theme-reset-button h-8 w-8 shrink-0"
      aria-label={`${label("studio.resetProperty")}: ${property.label}`}
      title={property.cssVar ?? property.attribute ?? property.key}
      onClick={onReset}
    >
      <RotateCcw size={12} aria-hidden />
    </button>
  );

  return (
    <div className="theme-control-row" data-overridden={overridden ? "true" : undefined}>
      <div className="flex min-w-0 items-center justify-between gap-2">
        <span className="min-w-0 truncate text-xs font-medium text-muted" title={property.label}>
          {property.label}
        </span>
        <div className="flex shrink-0 items-center gap-1.5">
          {overridden ? <Badge tone="info" variant="dot">{label("studio.override")}</Badge> : null}
          {reset}
        </div>
      </div>
      {property.type === "color" ? (
        typeof value === "string" && value.startsWith("#") ? (
          <input
            type="color"
            className="mt-1 h-8 w-full cursor-pointer rounded-[var(--radius-sm)] border border-line bg-card p-0.5"
            aria-label={property.label}
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
        ) : (
          <ColorTextInput
            key={String(value)}
            id={`component-${componentId}-${mode}-${property.key}`}
            value={value}
            label={property.label}
            onChange={(next) => onChange(next)}
          />
        )
      ) : property.type === "number" ? (
        <>
          <input
            type="range"
            className="theme-range-input mt-1 w-full accent-primary"
            min={property.unit === "px" ? 0 : (property.min ?? 0)}
            max={property.unit === "px" ? 99 : (property.max ?? 100)}
            step={property.step ?? 1}
            value={Math.min(
              property.unit === "px" ? 99 : (property.max ?? 100),
              Math.max(property.unit === "px" ? 0 : (property.min ?? 0), Number(value)),
            )}
            aria-label={property.label}
            onChange={(event) => onChange(Number(event.target.value))}
          />
          <span className="font-mono text-micro text-muted">
            {String(value)}{property.unit ?? ""}
          </span>
        </>
      ) : property.type === "boolean" ? (
        <Switch
          checked={Boolean(value)}
          label={property.label}
          onCheckedChange={(checked) => onChange(checked)}
        />
      ) : (
        <Select
          label={property.label}
          options={(property.options ?? []).map((option) => ({
            id: option.value,
            label: builderOptionLabel(locale, option.value) === option.value
              ? option.label
              : builderOptionLabel(locale, option.value),
          }))}
          value={String(value)}
          onChange={(next) => onChange(next)}
        />
      )}
    </div>
  );
}

function GlobalFieldControl({
  field,
  config,
  mode,
  locale,
  onChange,
}: {
  field: GlobalField;
  config: ThemeBuilderConfig;
  mode: ThemeMode;
  locale: string;
  onChange: (field: GlobalField, value: string | number | boolean) => void;
}) {
  const fieldLabel = builderLabel(locale, `globalField.${field.key}`);
  const resolvedLabel = fieldLabel.startsWith("globalField.") ? field.label : fieldLabel;
  const inputId = `global-${field.key}`;
  const raw = field.colorKey
    ? config.colors[mode][field.colorKey]
    : field.action
      ? undefined
      : getThemeBuilderValue(config, field.path ?? "");

  if (field.kind === "color") {
    const value = String(raw ?? "#2563eb");
    return (
      <div className="theme-control-row" data-global-setting={field.colorKey}>
        <span className="field-label mb-1 block">{resolvedLabel}</span>
        <div className="flex min-w-0 items-center gap-2">
          <input
            id={inputId}
            type="color"
            className="theme-color-input h-9 w-12 shrink-0"
            aria-label={resolvedLabel}
            value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#2563eb"}
            onChange={(event) => onChange(field, event.target.value)}
          />
          <ColorTextInput
            key={`${mode}-${field.key}-${value}`}
            id={`${inputId}-hex`}
            value={value}
            label={`${resolvedLabel} (hex)`}
            onChange={(next) => onChange(field, next)}
          />
        </div>
      </div>
    );
  }

  if (field.kind === "number") {
    const rangeMin = field.unit === "px" ? 0 : (field.min ?? 0);
    const rangeMax = field.unit === "px" ? 99 : (field.max ?? 100);
    const value = Math.min(rangeMax, Math.max(rangeMin, Number(raw ?? 0)));
    return (
      <div className="theme-control-row" data-global-setting={field.path}>
        <label htmlFor={inputId} className="field-label mb-1 block">{resolvedLabel}</label>
        <div className="flex min-w-0 items-center gap-2">
          <input
            id={inputId}
            type="range"
            className="theme-range-input min-w-0 flex-1 accent-primary"
            min={rangeMin}
            max={rangeMax}
            step={field.step ?? 1}
            value={value}
            aria-label={resolvedLabel}
            onChange={(event) => onChange(field, Number(event.target.value))}
          />
          <output htmlFor={inputId} className="w-16 shrink-0 text-right font-mono text-micro text-muted">
            {value}{field.unit ?? ""}
          </output>
        </div>
      </div>
    );
  }

  if (field.kind === "boolean") {
    return (
      <div className="theme-control-row" data-global-setting={field.path}>
        <Switch
          checked={Boolean(raw)}
          label={resolvedLabel}
          onCheckedChange={(checked) => onChange(field, checked)}
        />
      </div>
    );
  }

  if (field.kind === "select") {
    const value = String(
      field.action === "appearance"
        ? (config.appearance as string)
        : field.action === "radiusScale"
          ? (config.designTokens.radiusScale as string)
          : (raw ?? "")
    );
    return (
      <div className="theme-control-row" data-global-setting={field.path ?? field.action}>
        <Select
          label={resolvedLabel}
          options={(field.options ?? []).map((option) => ({
            id: option.value,
            label: optionLabel(locale, field, option.value),
          }))}
          value={value}
          onChange={(next) => onChange(field, next)}
        />
      </div>
    );
  }

  return (
    <div className="theme-control-row" data-global-setting={field.path}>
      <label htmlFor={inputId} className="field-label mb-1 block">{resolvedLabel}</label>
      <input
        id={inputId}
        type="text"
        className="control-input h-9 w-full"
        aria-label={resolvedLabel}
        value={String(raw ?? "")}
        onChange={(event) => onChange(field, event.target.value)}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Main studio                                                                */
/* -------------------------------------------------------------------------- */

export default function ThemeDesignerStudio() {
  const locale = useLocale();
  const t = useTranslations();
  const label = (key: string) => builderLabel(locale, key);
  const config = useThemeBuilderStore((state) => state.config);
  const themeScope = useThemeBuilderStore((state) => state.themeScope);
  const themeConfigStatus = useThemeBuilderStore((state) => state.themeConfigStatus);
  const themeConfigMessage = useThemeBuilderStore((state) => state.themeConfigMessage);
  const serverReady = useThemeBuilderStore((state) => state.serverReady);
  const setThemeScope = useThemeBuilderStore((state) => state.setThemeScope);
  const saveThemeScope = useThemeBuilderStore((state) => state.saveThemeScope);
  const reloadThemeScope = useThemeBuilderStore((state) => state.reloadThemeScope);
  const resetThemeScope = useThemeBuilderStore((state) => state.resetThemeScope);
  const update = useThemeBuilderStore((state) => state.update);
  const setColor = useThemeBuilderStore((state) => state.setColor);
  const setAppearance = useThemeBuilderStore((state) => state.setAppearance);
  const applyRadiusScale = useThemeBuilderStore((state) => state.applyRadiusScale);
  const setComponentProperty = useThemeBuilderStore((state) => state.setComponentProperty);
  const resetComponentProperty = useThemeBuilderStore((state) => state.resetComponentProperty);
  const resetComponent = useThemeBuilderStore((state) => state.resetComponent);
  const copyComponentMode = useThemeBuilderStore((state) => state.copyComponentMode);
  const { toast } = useToast();

  const [activeCategory, setActiveCategory] = useState<DesignCategoryId>("components");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<ComponentId>("button");
  const [recentIds, setRecentIds] = useState<ComponentId[]>([]);
  const [favorites, setFavorites] = useState<ComponentId[]>([]);
  const [expandedCategories, setExpandedCategories] = useState<ComponentCategoryId[]>(() => [
    getComponentDefinition(DEFAULT_COMPONENT_ID).category,
  ]);
  const [stateByComponent, setStateByComponent] = useState<Record<string, string>>({});
  const [device, setDevice] = useState<DeviceKey>("desktop");
  const [editMode, setEditMode] = useState<StudioMode>("light");
  const [globalColorMode, setGlobalColorMode] = useState<ThemeMode>("light");
  const [expandedSections, setExpandedSections] = useState<string[]>([]);
  const [scopeBusy, setScopeBusy] = useState<"save" | "reload" | "reset" | null>(null);

  const pageOptions = useMemo(
    () =>
      ENTERPRISE_NAV_ITEMS.filter((item) => item.surface === "existing").map((item) => ({
        id: item.key,
        label: item.label,
      })),
    []
  );
  const moduleOptions = useMemo(
    () => ENTERPRISE_SECTIONS.map((section) => ({ id: section.id, label: t(section.labelKey) })),
    [t]
  );
  const componentOptions = useMemo(
    () =>
      COMPONENT_IDS.map((id) => ({
        id,
        label: labelForComponent(locale, id, getComponentDefinition(id).label),
      })),
    [locale]
  );

  // The store scope is the single source of truth. Every selection change is
  // applied immediately so all edits and saves target only that scope.
  const changeScopeKind = (kind: string) => {
    const scope = kind as ScopeKind;
    if (scope === "global") void setThemeScope({ scope: "global" });
    else if (scope === "module") {
      void setThemeScope({ scope: "module", moduleId: themeScope.moduleId ?? DEFAULT_MODULE_ID });
    } else if (scope === "page") {
      void setThemeScope({ scope: "page", pageKey: themeScope.pageKey ?? DEFAULT_PAGE_KEY });
    } else {
      void setThemeScope({
        scope: "component",
        pageKey: themeScope.pageKey ?? DEFAULT_PAGE_KEY,
        componentId: themeScope.componentId ?? DEFAULT_COMPONENT_ID,
      });
    }
  };

  const runScopeAction = async (action: "save" | "reload" | "reset") => {
    setScopeBusy(action);
    try {
      if (action === "save") await saveThemeScope();
      else if (action === "reload") await reloadThemeScope();
      else await resetThemeScope();
    } finally {
      setScopeBusy(null);
    }
  };

  const definition = getComponentDefinition(selectedId);
  const selectedState = stateByComponent[selectedId] ?? definition.states[0] ?? "default";
  const activeWidth = DEVICES.find((item) => item.id === device)?.width ?? "100%";

  const grouped = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return COMPONENT_CATEGORIES.map((category) => ({
      ...category,
      components: COMPONENTS.filter(
        (component) =>
          component.category === category.id &&
          (!needle ||
            component.label.toLowerCase().includes(needle) ||
            component.description.toLowerCase().includes(needle) ||
            component.id.includes(needle))
      ),
    })).filter((category) => category.components.length > 0);
  }, [query]);

  const sections = useMemo(() => {
    return PROPERTY_SECTIONS.map((section) => ({
      ...section,
      properties: definition.properties.filter(
        (property) => property.section === section.id && !property.internal
      ),
    })).filter((section) => section.properties.length > 0);
  }, [definition]);

  const handleGlobalChange = useCallback(
    (field: GlobalField, value: string | number | boolean) => {
      if (field.action === "appearance") {
        setAppearance(value as ThemeAppearance);
        return;
      }
      if (field.action === "radiusScale") {
        applyRadiusScale(value as RadiusScale | "custom");
        return;
      }
      if (field.colorKey) {
        setColor(globalColorMode, field.colorKey, String(value));
        return;
      }
      if (field.path) {
        update((current) => setThemeBuilderValue(current, field.path!, value));
      }
    },
    [applyRadiusScale, globalColorMode, setAppearance, setColor, update]
  );

  const selectComponent = (id: ComponentId) => {
    setSelectedId(id);
    setRecentIds((current) => [id, ...current.filter((entry) => entry !== id)].slice(0, 5));
    setStateByComponent((current) => ({ ...current, [id]: getComponentDefinition(id).states[0] ?? "default" }));
  };

  const setState: PreviewStateSetter = (componentId, state) =>
    setStateByComponent((current) => ({ ...current, [componentId]: state }));

  const sendToast = (tone: ToastTone) => {
    const duration = Number(getComponentPropertyValue(config, "toast", editMode, "duration") ?? 5000);
    toast({
      title: `Test ${tone === "info" ? "Information" : tone.charAt(0).toUpperCase() + tone.slice(1)}`,
      description: "Triggered from the shared Component Preview Studio.",
      tone,
      duration,
      actionLabel: getComponentPropertyValue(config, "toast", editMode, "action") ? "Undo" : undefined,
      onAction: () => undefined,
      showClose: Boolean(getComponentPropertyValue(config, "toast", editMode, "closeButton") ?? true),
      showProgress: Boolean(getComponentPropertyValue(config, "toast", editMode, "progress") ?? true),
    });
  };

  const isGlobalCategory = activeCategory !== "components";
  const visibleExpandedCategories = query.trim()
    ? grouped.map((category) => category.id)
    : expandedCategories;

  return (
    <PageSection
      title={label("studio.title")}
      description={label("studio.description")}
      className="theme-designer-section"
      surfaceClassName="panel overflow-hidden"
      aria-label={label("studio.title")}
    >
      <div className="flex flex-wrap items-end gap-2 border-b border-line p-3" aria-label={label("scope.title")}>
        <div className="min-w-0 flex-1 basis-40">
          <Select
            label={label("scope.kind")}
            options={SCOPE_OPTIONS.map((option) => ({
              id: option.value,
              label: label(`scope.${option.value}`),
            }))}
            value={themeScope.scope}
            onChange={changeScopeKind}
          />
        </div>
        {themeScope.scope === "module" ? (
          <div className="min-w-0 flex-1 basis-40">
            <Select
              label={label("scope.module")}
              options={moduleOptions}
              value={themeScope.moduleId ?? ""}
              onChange={(value) => void setThemeScope({ scope: "module", moduleId: value })}
            />
          </div>
        ) : null}
        {themeScope.scope === "page" || themeScope.scope === "component" ? (
          <div className="min-w-0 flex-1 basis-40">
            <Select
              label={label("scope.page")}
              options={pageOptions}
              value={themeScope.pageKey ?? ""}
              onChange={(value) =>
                void setThemeScope({ ...themeScope, pageKey: value })
              }
            />
          </div>
        ) : null}
        {themeScope.scope === "component" ? (
          <div className="min-w-0 flex-1 basis-40">
            <Select
              label={label("scope.component")}
              options={componentOptions}
              value={themeScope.componentId ?? ""}
              onChange={(value) =>
                void setThemeScope({ scope: "component", pageKey: themeScope.pageKey ?? DEFAULT_PAGE_KEY, componentId: value })
              }
            />
          </div>
        ) : null}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {themeConfigStatus !== "error" || !themeConfigMessage ? (
            <Badge tone={themeConfigStatus === "server" ? "success" : "neutral"} variant="soft">
              {label(`scope.status.${themeConfigStatus}`)}
            </Badge>
          ) : null}
          <Button
            type="button"
            size="sm"
            className="min-h-9"
            disabled={scopeBusy !== null || !serverReady}
            onClick={() => void runScopeAction("save")}
          >
            {scopeBusy === "save" ? <Spinner size={14} label={label("scope.saving")} /> : null}
            {label("scope.save")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="min-h-9"
            disabled={scopeBusy !== null}
            onClick={() => void runScopeAction("reload")}
          >
            {scopeBusy === "reload" ? <Spinner size={14} label={label("scope.reloading")} /> : null}
            {label("scope.reload")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="min-h-9"
            disabled={scopeBusy !== null}
            onClick={() => void runScopeAction("reset")}
          >
            {scopeBusy === "reset" ? <Spinner size={14} label={label("scope.resetting")} /> : null}
            {label("scope.reset")}
          </Button>
        </div>
      </div>
      {themeConfigStatus === "error" && themeConfigMessage ? (
        <div className="border-b border-line px-3 py-2">
          <Alert tone="danger" title={label("scope.errorTitle")} description={themeConfigMessage} />
        </div>
      ) : null}

      <div className="theme-studio-category border-b border-line px-3 py-2">
        <div className="theme-studio-category__select">
          <Select
            label={label("studio.categoriesLabel")}
            options={DESIGN_CATEGORIES.map(({ id }) => ({
              id,
              label: label(`category.${id}`),
            }))}
            value={activeCategory}
            onChange={(value) => setActiveCategory(value as DesignCategoryId)}
          />
        </div>
        {activeCategory === "colors" ? (
          <Tabs
            value={globalColorMode}
            onValueChange={(value) => setGlobalColorMode(value as ThemeMode)}
            className="theme-inline-tabs"
          >
            <TabsList label={label("studio.editMode")}>
              {(["light", "dark"] as ThemeMode[]).map((mode) => (
                <TabsTrigger key={mode} value={mode} className="min-h-9">
                  {builderOptionLabel(locale, mode)}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        ) : null}
      </div>

      {isGlobalCategory ? (
        <div className="border-t border-line p-2">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-micro text-muted">{label(`categoryHint.${activeCategory}`)}</p>
            </div>
          </div>
          <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {GLOBAL_FIELDS[activeCategory].map((field) => (
              <div
                key={`${activeCategory}-${activeCategory === "colors" ? globalColorMode : "global"}-${field.key}`}
                className="min-w-0"
              >
                <GlobalFieldControl
                  field={field}
                  config={config}
                  mode={globalColorMode}
                  locale={locale}
                  onChange={handleGlobalChange}
                />
                {activeCategory === "colors" && field.key === "primary" ? (
                  <div className="theme-primary-swatches" role="group" aria-label={label("studio.colorSwatches")}>
                    {PALETTE_SWATCHES.map((swatch) => (
                      <button
                        key={swatch}
                        type="button"
                        className="theme-primary-swatches__swatch"
                        // Computed swatch value comes from the palette picker data.
                        style={{ background: swatch }}
                        aria-label={`${label("studio.colorSwatches")}: ${swatch}`}
                        title={swatch}
                        onClick={() => setColor(globalColorMode, "primary", swatch)}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="theme-component-workspace">
          <aside
            className="theme-control-grid theme-component-browser min-w-0"
            aria-label={label("studio.explorer")}
          >
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
              <input
                type="search"
                className="control-input h-9 w-full min-w-0 pl-9"
                value={query}
                placeholder={label("studio.search")}
                aria-label={label("studio.search")}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>

            {recentIds.length > 0 ? (
              <div>
                <p className="field-label mb-1">{label("studio.recent")}</p>
                <div className="flex flex-wrap gap-1">
                  {recentIds.map((id) => (
                    <button
                      key={id}
                      type="button"
                      className="chip min-h-8"
                      aria-pressed={selectedId === id}
                      onClick={() => selectComponent(id)}
                    >
                      {labelForComponent(locale, id, getComponentDefinition(id).label)}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {favorites.length > 0 ? (
              <div>
                <p className="field-label mb-1">{label("studio.favorites")}</p>
                <div className="flex flex-wrap gap-1">
                  {favorites.map((id) => (
                    <button
                      key={id}
                      type="button"
                      className="chip min-h-8"
                      aria-pressed={selectedId === id}
                      onClick={() => selectComponent(id)}
                    >
                      {labelForComponent(locale, id, getComponentDefinition(id).label)}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="space-y-1.5">
              {grouped.map((category) => {
                const Icon = CATEGORY_ICONS[category.id];
                const open = visibleExpandedCategories.includes(category.id);
                return (
                  <div key={category.id} className="theme-component-category min-w-0">
                    <button
                      type="button"
                      className="theme-component-category__trigger flex min-h-9 w-full items-center gap-2 text-left text-xs font-semibold"
                      aria-expanded={open}
                      onClick={() =>
                        setExpandedCategories((current) =>
                          open ? current.filter((entry) => entry !== category.id) : [...current, category.id]
                        )
                      }
                    >
                      <Icon size={14} aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{builderLabel(locale, `component.${category.id}`).startsWith("component.") ? category.label : builderLabel(locale, `component.${category.id}`)}</span>
                      <Badge tone="neutral" variant="outline">{category.components.length}</Badge>
                    </button>
                    {open ? (
                      <div className="theme-component-category__items space-y-0.5">
                        {category.components.map((component) => (
                          <div key={component.id} className="flex min-w-0 items-center gap-1">
                            <button
                              type="button"
                              aria-current={selectedId === component.id ? "true" : undefined}
                              aria-pressed={selectedId === component.id}
                              className={`min-h-8 min-w-0 flex-1 truncate rounded-[var(--radius-sm)] px-2 text-left text-xs ${
                                selectedId === component.id
                                  ? "bg-primary-light font-semibold text-primary"
                                  : "text-muted hover:bg-surface hover:text-foreground"
                              }`}
                              onClick={() => selectComponent(component.id)}
                              title={component.description}
                            >
                              {labelForComponent(locale, component.id, component.label)}
                            </button>
                            <button
                              type="button"
                              className="theme-component-favorite theme-reset-button h-8 w-8 shrink-0"
                              aria-label={`${label("studio.favorites")}: ${component.label}`}
                              aria-pressed={favorites.includes(component.id)}
                              onClick={() =>
                                setFavorites((current) =>
                                  current.includes(component.id)
                                    ? current.filter((entry) => entry !== component.id)
                                    : [...current, component.id]
                                )
                              }
                            >
                              <Heart
                                size={12}
                                aria-hidden
                                fill={favorites.includes(component.id) ? "currentColor" : "none"}
                              />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

          </aside>

          <div className="theme-component-preview min-w-0 self-stretch">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="field-label">{label("studio.preview")}</p>
                <p className="text-micro text-muted">{definition.description}</p>
              </div>
              <div className="theme-component-preview__controls flex flex-wrap items-center gap-2">
                <Tabs
                  value={editMode}
                  onValueChange={(value) => setEditMode(value as StudioMode)}
                  className="theme-inline-tabs"
                >
                  <TabsList label={label("studio.editMode")}>
                    {(["light", "dark"] as StudioMode[]).map((mode) => (
                      <TabsTrigger key={mode} value={mode} className="min-h-9">
                        {builderOptionLabel(locale, mode)}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
                <Tabs
                  value={device}
                  onValueChange={(value) => setDevice(value as DeviceKey)}
                  className="theme-inline-tabs"
                >
                  <TabsList label={label("studio.device")}>
                    {DEVICES.map(({ id, icon: Icon, width }) => (
                      <TabsTrigger
                        key={id}
                        value={id}
                        icon={<Icon size={13} aria-hidden />}
                        className="min-h-9"
                        title={`${width}`}
                      >
                        <span className="sr-only">{builderOptionLabel(locale, id)}</span>
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
                <Select
                  label={label("studio.states")}
                  options={definition.states.map((state) => ({
                    id: state,
                    label: labelForState(locale, state),
                  }))}
                  value={selectedState}
                  onChange={(value) => setState(selectedId, value)}
                />
              </div>
            </div>

            <div className="theme-component-preview__stage">
              <div
                {...getThemePreviewAttributes(config, editMode)}
                data-theme={editMode}
                data-studio-preview={editMode}
                className="theme-component-preview__canvas min-w-0 text-[var(--foreground)]"
                // Computed from the live config and selected device width.
                style={previewStyle(config, editMode, activeWidth)}
              >
                <div className="min-w-0 overflow-x-auto">
                  <ComponentPreview
                    id={selectedId}
                    state={selectedState}
                    mode={editMode}
                    locale={locale}
                    config={config}
                    onToast={sendToast}
                    label={label}
                  />
                </div>
              </div>
            </div>
          </div>

          <aside
            className="theme-control-grid theme-component-settings min-w-0"
            aria-label={label("studio.settings")}
          >
            <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="field-label">{label("studio.settings")}</p>
                <p className="text-micro text-muted">{labelForComponent(locale, selectedId, definition.label)}</p>
              </div>
              <button
                type="button"
                className="theme-reset-button h-9 w-9 shrink-0"
                aria-label={label("studio.resetComponent")}
                title={label("studio.resetComponent")}
                onClick={() => resetComponent(selectedId)}
              >
                <RotateCcw size={13} aria-hidden />
              </button>
            </div>

            <Button
              type="button"
              size="sm"
              className="min-h-9"
              variant="secondary"
              onClick={() => copyComponentMode(selectedId, editMode, editMode === "light" ? "dark" : "light")}
            >
              <Copy size={13} aria-hidden />
              {label("studio.copyMode")}
            </Button>

            <Accordion
              expandedKeys={expandedSections}
              onExpandedChange={(keys) => setExpandedSections([...keys])}
              selectionMode="multiple"
            >
              {sections.map((section) => (
                <AccordionItem key={section.id} value={section.id} title={labelForSection(locale, section.id)}>
                  <div className="theme-control-grid">
                    {section.properties.map((property) => (
                      <PropertyControl
                        key={`${selectedId}-${editMode}-${property.key}`}
                        componentId={selectedId}
                        property={property}
                        mode={editMode}
                        config={config}
                        locale={locale}
                        label={label}
                        onChange={(value) => setComponentProperty(selectedId, property.key, editMode, value)}
                        onReset={() => resetComponentProperty(selectedId, property.key, editMode)}
                      />
                    ))}
                  </div>
                </AccordionItem>
              ))}
            </Accordion>
          </aside>
        </div>
      )}
    </PageSection>
  );
}
