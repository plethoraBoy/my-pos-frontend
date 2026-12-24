"use client";

import { useState } from "react";
import { useLocale } from "next-intl";
import { Layers3, MonitorSmartphone, Palette } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@restaurant-pos/ui";
import ThemeBuilder from "@/components/settings/ThemeBuilder";
import ThemeBuilderResponsivePreview from "@/components/settings/ThemeBuilderResponsivePreview";
import ThemeDesignerStudio from "@/components/settings/ThemeDesignerStudio";
import ThemePresetLibrary from "@/components/settings/ThemePresetLibrary";
import { PageHeader } from "@/components/layout/PagePrimitives";
import { builderLabel } from "@/components/settings/themeBuilderLabels";

export default function ThemeDesignerPage() {
  const locale = useLocale();
  const [activeView, setActiveView] = useState("customize");
  const label = (key: string) => builderLabel(locale, key);

  return (
    <div className="mx-auto w-full max-w-[var(--layout-workspace-designer-max-width)] space-y-4">
      <PageHeader title={label("workspace.title")} />
      <ThemeBuilder />

      <Tabs value={activeView} onValueChange={setActiveView} className="theme-workspace-tabs-shell">
        <TabsList label={label("workspace.tabsLabel")} className="theme-workspace-tabs">
          <TabsTrigger value="customize" icon={<Palette size={14} aria-hidden />}>
            {label("workspace.customize")}
          </TabsTrigger>
          <TabsTrigger value="preview" icon={<MonitorSmartphone size={14} aria-hidden />}>
            {label("workspace.preview")}
          </TabsTrigger>
          <TabsTrigger value="library" icon={<Layers3 size={14} aria-hidden />}>
            {label("workspace.library")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="customize" className="theme-workspace-content">
          <ThemeDesignerStudio />
        </TabsContent>
        <TabsContent value="preview" className="theme-workspace-content">
          <ThemeBuilderResponsivePreview />
        </TabsContent>
        <TabsContent value="library" className="theme-workspace-content">
          <ThemePresetLibrary />
        </TabsContent>
      </Tabs>
    </div>
  );
}
