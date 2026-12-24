"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { ClipboardList, LayoutDashboard, Monitor, ShoppingCart, Smartphone, Tablet, UtensilsCrossed } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableContent,
  TableHeader,
  TableRow,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@restaurant-pos/ui";
import { builderLabel, builderOptionLabel } from "@/components/settings/themeBuilderLabels";
import { PageSection } from "@/components/layout/PagePrimitives";
import { getPreviewRuntimeAliases } from "@/components/settings/ThemeDesignerStudio";
import type { StudioMode } from "@/lib/theme/componentRegistry";
import { useNavigationStore } from "@/store/navigationStore";
import {
  getThemePreviewAttributes,
  getThemePreviewVariables,
  useThemeBuilderStore,
} from "@/store/themeBuilderStore";

type DeviceKey = "desktop" | "tablet" | "mobile";

const DEVICES: Array<{ id: DeviceKey; icon: typeof Monitor; width: string | number }> = [
  // Aligned with the Component Preview Studio so both previews mean the same thing.
  { id: "desktop", icon: Monitor, width: "100%" },
  { id: "tablet", icon: Tablet, width: 768 },
  { id: "mobile", icon: Smartphone, width: 390 },
];

function previewStyle(config: ReturnType<typeof useThemeBuilderStore.getState>["config"], mode: StudioMode, width: string | number): CSSProperties {
  return {
    ...getThemePreviewVariables(config, mode),
    ...getPreviewRuntimeAliases(config, mode),
    width: "100%",
    maxWidth: width === "100%" ? "100%" : width,
  } as CSSProperties;
}

export default function ThemeBuilderResponsivePreview() {
  const locale = useLocale();
  const t = useTranslations();
  const label = (key: string) => builderLabel(locale, key);
  const [device, setDevice] = useState<DeviceKey>("desktop");
  const [mode, setMode] = useState<StudioMode>("light");

  const config = useThemeBuilderStore((state) => state.config);
  const layout = useNavigationStore((state) => state.layout);
  const mobileMode = useNavigationStore((state) => state.mobileMode);
  const surface = useNavigationStore((state) => state.surface);
  const hydrate = useNavigationStore((state) => state.hydrate);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  const selected = DEVICES.find((item) => item.id === device) ?? DEVICES[0];
  const width = selected.width;
  const columns = device === "desktop" ? 3 : device === "tablet" ? 2 : 1;
  const showSidebar = device !== "mobile";
  const compactSidebar = device === "tablet" || layout === "compact";

  return (
    <PageSection
      title={label("responsive.title")}
      description={label("responsive.description")}
      className="theme-designer-section"
      surfaceClassName="panel overflow-hidden"
      aria-label={label("responsive.title")}
      actions={(
        <div className="theme-preview-actions flex min-w-0 flex-wrap items-center gap-2">
          <Tabs value={mode} onValueChange={(value) => setMode(value as StudioMode)} className="theme-inline-tabs">
            <TabsList label={label("studio.editMode")}>
              {(["light", "dark"] as StudioMode[]).map((value) => (
                <TabsTrigger key={value} value={value} className="min-h-9">
                  {builderOptionLabel(locale, value)}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <Tabs
            value={device}
            onValueChange={(value) => setDevice(value as DeviceKey)}
            className="theme-inline-tabs"
          >
            <TabsList label={label("responsive.title")}>
              {DEVICES.map(({ id, icon: Icon, width: deviceWidth }) => (
                <TabsTrigger
                  key={id}
                  value={id}
                  icon={<Icon size={13} aria-hidden />}
                  className="min-h-9"
                  title={`${deviceWidth}`}
                >
                  {label(`responsive.${id}`)}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
      )}
    >
      <div
        className="theme-responsive-preview-stage flex justify-center overflow-x-auto"
        data-theme={mode}
      >
        <div
          {...getThemePreviewAttributes(config, mode)}
          data-device={device}
          data-studio-preview="responsive"
          className="min-w-0 shrink-0 overflow-hidden rounded-[var(--radius-lg)] border border-line bg-[var(--background)] text-[var(--foreground)]"
          // Computed preview value: the device width comes from the selected
          // breakpoint and theme variables from the live config, not a token bypass.
          style={previewStyle(config, mode, width)}
        >
          {/* Fixed min-height instead of the unrelated search-results token. */}
          <div className="flex min-h-[320px] min-w-0">
            {showSidebar ? (
              <aside
                className={`${surface === "transparent" ? "bg-transparent" : "bg-card"} min-w-0 border-r border-line p-2`}
                // Computed preview geometry: the mock sidebar mirrors the
                // currently selected compact/expanded layout, not static styling.
                style={{ width: compactSidebar ? 56 : 148 }}
                aria-label={label("responsive.sidebar")}
              >
                <div className="flex items-center gap-2 px-1 pb-2">
                  <span className="grid size-6 shrink-0 place-items-center rounded-[var(--radius-sm)] bg-primary text-primary-contrast">
                    <UtensilsCrossed size={13} aria-hidden />
                  </span>
                  {compactSidebar ? null : (
                    <span className="truncate text-xs font-semibold" title="Skyview">Skyview</span>
                  )}
                </div>
                <div className="space-y-1">
                  {[
                    { icon: LayoutDashboard, text: t("nav.dashboard") },
                    { icon: ShoppingCart, text: t("nav.pos") },
                    { icon: ClipboardList, text: t("nav.orders") },
                  ].map(({ icon: Icon, text }) => (
                    <div
                      key={text}
                      className="flex min-h-7 items-center gap-2 rounded-[var(--radius-sm)] bg-primary-light px-2 text-micro font-medium text-primary"
                    >
                      <Icon size={13} aria-hidden />
                      {compactSidebar ? null : <span className="truncate" title={text}>{text}</span>}
                    </div>
                  ))}
                </div>
              </aside>
            ) : null}

            <div className="min-w-0 flex-1 p-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Input aria-label={label("responsive.search")} placeholder={label("responsive.search")} className="min-w-0 flex-1" />
                <Button size="sm" type="button" className="min-h-9">{label("preview.ready")}</Button>
              </div>

              <div
                className="mt-3 grid min-w-0 gap-2"
                // Computed preview value: the column count comes from the
                // responsive breakpoint selector, so it cannot be a static class.
                style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
              >
                {[
                  { value: "24", text: label("responsive.metricOne"), tone: "info" as const },
                  { value: "06", text: label("responsive.metricTwo"), tone: "success" as const },
                  { value: "12", text: label("responsive.metricThree"), tone: "warning" as const },
                ].map((item) => (
                  <Card key={item.text} className="min-w-0">
                    <CardHeader className="gap-0.5">
                      <Badge tone={item.tone} variant="soft" className="self-start">{item.text}</Badge>
                      <CardTitle className="metric-value text-lg">{item.value}</CardTitle>
                    </CardHeader>
                    <CardContent className="text-micro text-muted">{label("section.preview")}</CardContent>
                  </Card>
                ))}
              </div>

              <div className="mt-3 min-w-0 overflow-x-auto">
                <Table>
                  <TableContent>
                    <TableHeader>
                      <TableRow>
                        <TableColumn>{label("preview.item")}</TableColumn>
                        <TableColumn>{label("preview.status")}</TableColumn>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      <TableRow>
                        <TableCell>{label("preview.orderOne")}</TableCell>
                        <TableCell><Badge tone="warning" variant="soft">{label("preview.preparing")}</Badge></TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell>{label("preview.orderTwo")}</TableCell>
                        <TableCell><Badge tone="success" variant="soft">{label("preview.ready")}</Badge></TableCell>
                      </TableRow>
                    </TableBody>
                  </TableContent>
                </Table>
              </div>
            </div>
          </div>

          {device === "mobile" && mobileMode === "bottom" ? (
            <div className="flex items-center justify-around border-t border-line bg-card p-2">
              {[LayoutDashboard, ShoppingCart, ClipboardList, UtensilsCrossed].map((Icon, index) => (
                <span
                  key={index}
                  className={`grid size-8 place-items-center rounded-[var(--radius-sm)] ${index === 0 ? "bg-primary-light text-primary" : "text-muted"}`}
                >
                  <Icon size={14} aria-hidden />
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </PageSection>
  );
}
