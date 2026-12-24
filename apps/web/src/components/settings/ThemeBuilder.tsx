"use client";

import { useCallback } from "react";
import { useLocale } from "next-intl";
import { Redo2, Undo2 } from "lucide-react";
import { Badge, Button } from "@restaurant-pos/ui";
import { builderLabel } from "@/components/settings/themeBuilderLabels";
import { useThemeBuilderStore } from "@/store/themeBuilderStore";

/**
 * Theme lifecycle only. Global appearance/token/scoped-version editing lives in
 * the designer; every preset/library action lives in the single
 * ThemePresetLibrary. This panel never writes config fields directly - all of
 * its controls delegate to the one themeBuilderStore.
 */
export default function ThemeBuilder() {
  const locale = useLocale();
  const label = useCallback((key: string) => builderLabel(locale, key), [locale]);

  const config = useThemeBuilderStore((state) => state.config);
  const autoSave = useThemeBuilderStore((state) => state.autoSave);
  const dirty = useThemeBuilderStore((state) => state.dirty);
  const pastCount = useThemeBuilderStore((state) => state.past.length);
  const futureCount = useThemeBuilderStore((state) => state.future.length);
  const setAutoSave = useThemeBuilderStore((state) => state.setAutoSave);
  const persist = useThemeBuilderStore((state) => state.persist);
  const undo = useThemeBuilderStore((state) => state.undo);
  const redo = useThemeBuilderStore((state) => state.redo);

  return (
    <div className="theme-workspace-toolbar" role="group" aria-label={label("workspace.actions")} data-testid="theme-lifecycle">
      <div className="theme-workspace-toolbar__identity">
        <span className="theme-workspace-toolbar__name">
          {config.themeName.trim() || label("placeholder.themeName")}
        </span>
        <Badge tone={dirty ? "warning" : "success"} variant="dot">
          {dirty ? label("status.unsaved") : label("status.saved")}
        </Badge>
      </div>

      <div className="theme-workspace-toolbar__controls">
        <label className="flex min-h-9 min-w-0 items-center gap-2 text-xs font-medium">
          <input
            type="checkbox"
            className="size-4 shrink-0"
            checked={autoSave}
            aria-label={label("action.autoSave")}
            onChange={(event) => setAutoSave(event.target.checked)}
          />
          <span className="truncate">{label("action.autoSave")}</span>
        </label>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={pastCount === 0}
            onClick={undo}
            aria-label={label("action.undo")}
          >
            <Undo2 size={13} aria-hidden />
            {label("action.undo")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={futureCount === 0}
            onClick={redo}
            aria-label={label("action.redo")}
          >
            <Redo2 size={13} aria-hidden />
            {label("action.redo")}
          </Button>
          <Button type="button" size="sm" onClick={persist} aria-label={label("action.saveChanges")}>
            {label("action.saveChanges")}
          </Button>
        </div>
      </div>
    </div>
  );
}
