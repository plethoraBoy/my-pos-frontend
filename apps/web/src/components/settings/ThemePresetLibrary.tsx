"use client";

import { useCallback, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Check,
  Copy,
  Download,
  Eye,
  Heart,
  Pencil,
  RotateCcw,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@restaurant-pos/ui";
import { builderLabel } from "@/components/settings/themeBuilderLabels";
import { PageSection } from "@/components/layout/PagePrimitives";
import { canManageThemeProfiles } from "@/lib/theme/themeProfileApi";
import { THEME_PRESETS } from "@/lib/theme/themePresets";
import {
  createThemeBundle,
  useThemeBuilderStore,
  validateThemeBundle,
} from "@/store/themeBuilderStore";

type FeedbackTone = "success" | "danger" | "info";

/** Theme lifecycle only: presets, saved themes, import/export/reset and the shared server profile. */
export default function ThemePresetLibrary() {
  const t = useTranslations();
  const locale = useLocale();
  const label = useCallback((key: string) => builderLabel(locale, key), [locale]);
  const canManageProfiles = canManageThemeProfiles();

  const config = useThemeBuilderStore((state) => state.config);
  const previewConfig = useThemeBuilderStore((state) => state.previewConfig);
  const previewLibrary = useThemeBuilderStore((state) => state.previewLibrary);
  const library = useThemeBuilderStore((state) => state.library);
  const profileStatus = useThemeBuilderStore((state) => state.profileStatus);
  const profileMessage = useThemeBuilderStore((state) => state.profileMessage);
  const applyPreset = useThemeBuilderStore((state) => state.applyPreset);
  const applySavedTheme = useThemeBuilderStore((state) => state.applySavedTheme);
  const beginPreview = useThemeBuilderStore((state) => state.beginPreview);
  const endPreview = useThemeBuilderStore((state) => state.endPreview);
  const importConfig = useThemeBuilderStore((state) => state.importConfig);
  const exportConfig = useThemeBuilderStore((state) => state.exportConfig);
  const reset = useThemeBuilderStore((state) => state.reset);
  const saveTheme = useThemeBuilderStore((state) => state.saveTheme);
  const duplicateTheme = useThemeBuilderStore((state) => state.duplicateTheme);
  const renameTheme = useThemeBuilderStore((state) => state.renameTheme);
  const deleteTheme = useThemeBuilderStore((state) => state.deleteTheme);
  const toggleFavorite = useThemeBuilderStore((state) => state.toggleFavorite);
  const setDefaultTheme = useThemeBuilderStore((state) => state.setDefaultTheme);
  const loadSharedProfile = useThemeBuilderStore((state) => state.loadSharedProfile);
  const saveSharedProfile = useThemeBuilderStore((state) => state.saveSharedProfile);

  const [saveName, setSaveName] = useState("");
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [resetOpen, setResetOpen] = useState(false);
  const [status, setStatus] = useState("");
  const [statusTone, setStatusTone] = useState<FeedbackTone>("success");
  const [busy, setBusy] = useState(false);
  const [importError, setImportError] = useState("");

  const sortedThemes = useMemo(
    () => [...library.themes].sort((left, right) => Number(right.favorite) - Number(left.favorite)),
    [library.themes]
  );

  const showSuccess = useCallback((message: string) => {
    setStatusTone("success");
    setStatus(message);
  }, []);

  const showError = useCallback((message: string) => {
    setStatusTone("danger");
    setStatus(message);
  }, []);

  /**
   * The store defaults to the global scope, so preset/lifecycle actions write
   * globally unless the designer has explicitly selected a page/component scope.
   * The builder never calls setThemeScope: that is the designer's responsibility
   * and switching here would fight the user's explicit choice.
   */

  const runAsync = useCallback(
    async (task: () => Promise<boolean>, success: string, failure: string) => {
      setBusy(true);
      setStatus("");
      try {
        const ok = await task();
        if (ok) {
          showSuccess(success);
        } else {
          showError(useThemeBuilderStore.getState().themeConfigMessage ?? failure);
        }
      } catch (error) {
        showError(error instanceof Error ? error.message : failure);
      } finally {
        setBusy(false);
      }
    },
    [showError, showSuccess]
  );

  const handleExport = useCallback(() => {
    const json = exportConfig();
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${config.themeName.trim().replace(/[^a-z0-9-]+/gi, "-").toLowerCase() || "theme"}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    showSuccess("Theme exported.");
  }, [config.themeName, exportConfig, showSuccess]);

  const handleImport = useCallback(() => {
    try {
      const candidate = validateThemeBundle(JSON.parse(importText) as unknown);
      if (!candidate) {
        setImportError(label("status.importError"));
        return;
      }
      beginPreview(candidate.config, candidate.library);
      setImportOpen(false);
      setImportText("");
      setImportError("");
      showSuccess(label("status.importSuccess"));
    } catch {
      setImportError(label("status.importError"));
    }
  }, [beginPreview, importText, label, showSuccess]);

  const applyPreview = useCallback(() => {
    if (!previewConfig) return;
    const bundle = createThemeBundle(previewConfig, previewLibrary ?? library);
    if (importConfig(JSON.stringify(bundle))) {
      showSuccess(label("status.importSuccess"));
    } else {
      showError(label("status.importError"));
    }
  }, [importConfig, label, library, previewConfig, previewLibrary, showError, showSuccess]);

  const handlePresetApply = useCallback(
    (presetId: Parameters<typeof applyPreset>[0]) => {
      applyPreset(presetId);
      showSuccess("Theme applied.");
    },
    [applyPreset, showSuccess]
  );

  const handleSavedApply = useCallback(
    (themeId: string) => {
      applySavedTheme(themeId);
      showSuccess("Theme applied.");
    },
    [applySavedTheme, showSuccess]
  );

  const handleReset = useCallback(() => {
    reset();
    setResetOpen(false);
    showSuccess("Theme reset.");
  }, [reset, showSuccess]);

  return (
    <PageSection
      title={label("studio.presetsLibrary")}
      description={label("studio.libraryDescription")}
      actions={(
        previewConfig ? <Badge tone="warning" variant="dot">{label("action.previewMode")}</Badge> : null
      )}
      className="theme-designer-section"
      surfaceClassName="panel overflow-hidden"
      data-testid="theme-preset-library"
      aria-label={label("studio.presetsLibrary")}
    >
      <div className="panel-body space-y-5">
        {status ? (
          <p
            className={`text-xs font-medium ${statusTone === "danger" ? "text-danger" : "text-success"}`}
            role={statusTone === "danger" ? "alert" : "status"}
          >
            {status}
          </p>
        ) : null}

        <div
          className="theme-profile-row flex flex-wrap items-center gap-2"
          data-testid="theme-shared-profile"
        >
          <div className="min-w-0 flex-1 basis-full sm:basis-auto">
            <p className="text-xs font-semibold">Shared theme profile</p>
            <p className="text-micro text-muted" role="status">
              {profileMessage ??
                (canManageProfiles
                  ? profileStatus === "local"
                    ? "Stored on this device."
                    : profileStatus === "server"
                      ? "Shared profile is available."
                      : profileStatus === "error"
                        ? "Shared profile is unavailable."
                        : `Profile ${profileStatus}.`
                  : "Shared profiles need settings.manage. Local settings are in use.")}
            </p>
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy || !canManageProfiles || profileStatus === "loading" || profileStatus === "saving"}
              onClick={() =>
                void runAsync(
                  loadSharedProfile,
                  "Shared profile loaded.",
                  "Could not load the shared theme profile."
                )
              }
            >
              Load shared profile
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy || !canManageProfiles || profileStatus === "loading" || profileStatus === "saving"}
              onClick={() =>
                void runAsync(
                  saveSharedProfile,
                  "Shared profile saved.",
                  "Could not save the shared theme profile."
                )
              }
            >
              Save shared profile
            </Button>
          </div>
        </div>

        {previewConfig ? (
          <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] border border-warning bg-[var(--warning-bg)] p-3">
            <span className="min-w-0 flex-1 truncate text-xs font-medium">{previewConfig.themeName}</span>
            <Button type="button" size="sm" disabled={busy} onClick={applyPreview}>
              <Check size={13} aria-hidden />
              {label("action.previewApply")}
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={endPreview}>
              {t("common.actions.cancel")}
            </Button>
          </div>
        ) : null}

        <div className="space-y-3">
          <h3 className="section-title">{label("studio.presets")}</h3>
          <div className="theme-preset-grid grid gap-x-6 sm:grid-cols-2 xl:grid-cols-3">
            {THEME_PRESETS.map((preset) => (
              <div key={preset.id} className="theme-library-item flex h-full min-w-0 flex-col justify-between gap-2">
                <span className="block min-w-0 truncate text-xs font-semibold" title={preset.description}>
                  {preset.name}
                </span>
                <div className="flex flex-wrap gap-1">
                  <Button type="button" size="sm" variant="tertiary" onClick={() => beginPreview(preset.create(config))}>
                    <Eye size={12} aria-hidden />
                    {label("workspace.preview")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => handlePresetApply(preset.id)}
                  >
                    {label("action.apply")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    aria-pressed={library.defaultThemeId === preset.id}
                    onClick={() => setDefaultTheme(preset.id)}
                  >
                    <Star size={12} aria-hidden />
                    {label("state.default")}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-3 border-t border-line pt-4">
          <h3 className="section-title">{label("section.library")}</h3>
          <div className="flex flex-wrap items-center gap-2">
            <input
              className="control-input h-9 w-full min-w-0 flex-1"
              value={saveName}
              placeholder={label("placeholder.themeName")}
              aria-label={label("action.saveTheme")}
              onChange={(event) => setSaveName(event.target.value)}
            />
            <Button
              type="button"
              className="shrink-0"
              disabled={busy}
              onClick={() => {
                if (saveTheme(saveName)) {
                  setSaveName("");
                  showSuccess("Theme saved.");
                } else {
                  showError("Enter a theme name before saving.");
                }
              }}
            >
              {label("action.saveTheme")}
            </Button>
          </div>

          {sortedThemes.length === 0 ? (
            <p className="muted py-4 text-sm">
              {label("status.none")}
            </p>
          ) : (
            <ul className="space-y-2">
              {sortedThemes.map((theme) => (
                <li key={theme.id} className="theme-library-item flex min-w-0 flex-col justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <button
                      type="button"
                      className="theme-reset-button"
                      aria-label={`${label("action.favorite")}: ${theme.name}`}
                      aria-pressed={theme.favorite}
                      onClick={() => toggleFavorite(theme.id)}
                    >
                      <Heart size={13} fill={theme.favorite ? "currentColor" : "none"} aria-hidden />
                    </button>
                    {renameId === theme.id ? (
                      <input
                        className="control-input h-8 w-full min-w-0 flex-1"
                        value={renameValue}
                        aria-label={label("status.rename")}
                        onChange={(event) => setRenameValue(event.target.value)}
                      />
                    ) : (
                      <span className="min-w-0 flex-1 truncate text-xs font-semibold">{theme.name}</span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <Button type="button" size="sm" variant="tertiary" onClick={() => beginPreview(theme.config)}>
                      <Eye size={12} aria-hidden />
                      {label("workspace.preview")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => handleSavedApply(theme.id)}
                    >
                      {label("action.apply")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="tertiary"
                      aria-pressed={library.defaultThemeId === theme.id}
                      onClick={() => setDefaultTheme(theme.id)}
                    >
                      <Star size={12} aria-hidden />
                      {label("state.default")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="tertiary"
                      onClick={() => {
                        if (renameId === theme.id) {
                          renameTheme(theme.id, renameValue);
                          setRenameId(null);
                          showSuccess("Theme renamed.");
                          return;
                        }
                        setRenameId(theme.id);
                        setRenameValue(theme.name);
                      }}
                    >
                      {renameId === theme.id ? <Check size={12} aria-hidden /> : <Pencil size={12} aria-hidden />}
                      {label("action.rename")}
                    </Button>
                    <Button type="button" size="sm" variant="tertiary" onClick={() => duplicateTheme(theme.id)}>
                      <Copy size={12} aria-hidden />
                      {label("action.duplicate")}
                    </Button>
                    <Button type="button" size="sm" variant="danger-soft" onClick={() => setDeleteId(theme.id)}>
                      <Trash2 size={12} aria-hidden />
                      {t("common.actions.delete")}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          <Button type="button" size="sm" variant="secondary" onClick={() => setImportOpen(true)}>
            <Upload size={13} aria-hidden />
            {label("action.import")}
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={handleExport}>
            <Download size={13} aria-hidden />
            {label("action.export")}
          </Button>
          <Button type="button" size="sm" variant="danger-soft" onClick={() => setResetOpen(true)}>
            <RotateCcw size={13} aria-hidden />
            {label("action.resetAll")}
          </Button>
        </div>
      </div>

      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent closeLabel={t("common.actions.close")}>
          <DialogHeader>
            <DialogTitle>{label("status.resetTitle")}</DialogTitle>
            <DialogDescription>
              This restores the default theme and light/dark/system preference. Saved themes are kept.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="justify-end">
            <Button type="button" variant="secondary" onClick={() => setResetOpen(false)}>
              {t("common.actions.cancel")}
            </Button>
            <Button type="button" variant="danger" disabled={busy} onClick={handleReset}>
              {label("action.resetAll")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(deleteId)} onOpenChange={(open) => !open && setDeleteId(null)}>
        <DialogContent closeLabel={t("common.actions.close")}>
          <DialogHeader>
            <DialogTitle>{label("status.deleteTitle")}</DialogTitle>
            <DialogDescription>{label("status.deleteBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="justify-end">
            <Button type="button" variant="secondary" onClick={() => setDeleteId(null)}>
              {t("common.actions.cancel")}
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => {
                if (deleteId) deleteTheme(deleteId);
                setDeleteId(null);
                showSuccess("Theme deleted.");
              }}
            >
              {t("common.actions.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent closeLabel={t("common.actions.close")}>
          <DialogHeader>
            <DialogTitle>{label("status.importTitle")}</DialogTitle>
            <DialogDescription>{label("status.importBody")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <input
              type="file"
              accept="application/json,.json"
              aria-label={label("action.import")}
              className="control-input w-full min-w-0"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                setImportText(await file.text());
                setStatus("");
                setImportError("");
              }}
            />
            <textarea
              className="control-input min-h-48 w-full min-w-0 font-mono text-xs"
              value={importText}
              aria-label={label("status.importTitle")}
              placeholder='{ "config": { ... } }'
              onChange={(event) => {
                setImportText(event.target.value);
                setStatus("");
                setImportError("");
              }}
            />
            {importError ? <p className="text-xs text-danger" role="alert">{importError}</p> : null}
          </div>
          <DialogFooter className="justify-end">
            <Button type="button" variant="secondary" onClick={() => setImportOpen(false)}>
              {t("common.actions.cancel")}
            </Button>
            <Button type="button" onClick={handleImport} disabled={!importText.trim()}>
              {label("action.import")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageSection>
  );
}
