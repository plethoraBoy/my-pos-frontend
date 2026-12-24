"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import {
  Check,
  Copy,
  Download,
  Network as NetworkIcon,
  QrCode,
  RefreshCw,
  Server,
  Share2,
  Smartphone,
  Wifi,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { PageHeader } from "@/components/layout/PagePrimitives";
import { absoluteApkUrl, MOBILE_APK_URL } from "@/lib/mobile-app";

interface MobileConfig {
  apkUrl: string;
  lanOrigin: string;
  addresses: string[];
  backendUrl: string | null;
  backendOrigin: string | null;
  backendReady: boolean;
  detectedAt: string;
}

const subscribeNoop = () => () => {};
const getClientOrigin = () => window.location.origin;
const getServerOrigin = () => "";
const getClientApkUrl = () => absoluteApkUrl(MOBILE_APK_URL, window.location.origin);
const getServerApkUrl = () => MOBILE_APK_URL;

export default function MobileAppPage() {
  const t = useTranslations("mobileApp");
  const clientOrigin = useSyncExternalStore(subscribeNoop, getClientOrigin, getServerOrigin);
  const fallbackApkUrl = useSyncExternalStore(subscribeNoop, getClientApkUrl, getServerApkUrl);
  const [config, setConfig] = useState<MobileConfig | null>(null);
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);
  const [detecting, setDetecting] = useState(true);
  const [detectError, setDetectError] = useState("");
  const [refreshToken, setRefreshToken] = useState(0);

  const loadConfig = useCallback(async (signal: AbortSignal) => {
    try {
      const response = await fetch(`/api/mobile/config?t=${Date.now()}`, {
        cache: "no-store",
        signal,
      });
      if (!response.ok) throw new Error("network config request failed");
      const data = (await response.json()) as MobileConfig;
      setConfig(data);
      setDetectError("");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setDetectError(t("detectFailed"));
    } finally {
      setDetecting(false);
    }
  }, [t]);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => void loadConfig(controller.signal));

    const interval = window.setInterval(() => void loadConfig(controller.signal), 15000);
    const onFocus = () => void loadConfig(controller.signal);
    const onOnline = () => void loadConfig(controller.signal);
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);

    return () => {
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
    };
  }, [loadConfig, refreshToken]);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => {
      setNotice("");
      setCopied(false);
    }, 2600);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const apkUrl = config?.apkUrl ?? fallbackApkUrl;
  const isLocalhost = /^https?:\/\/(?:localhost|127(?:\.\d{1,3}){3})(?::\d+)?$/i.test(clientOrigin);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(apkUrl);
      setCopied(true);
      setNotice(t("copied"));
    } catch {
      setNotice(t("copyFailed"));
    }
  };

  const share = async () => {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: t("shareTitle"),
          text: t("shareText"),
          url: apkUrl,
        });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    await copyLink();
  };

  return (
    <div className="mx-auto w-full max-w-[var(--layout-content-max-width)] space-y-5">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={(
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setDetecting(true);
              setRefreshToken((value) => value + 1);
            }}
            disabled={detecting}
          >
            <RefreshCw size={16} className={detecting ? "animate-spin" : ""} aria-hidden />
            {t("refresh")}
          </button>
        )}
      />

      <section className="panel">
        <div className="panel-header">
          <h2 className="section-title flex items-center gap-2">
            <NetworkIcon size={16} aria-hidden /> {t("networkTitle")}
          </h2>
        </div>
        <div className="panel-body space-y-4">
          <p className="muted text-sm">{t("networkDescription")}</p>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-[var(--radius-md)] border border-line bg-surface/60 p-4">
              <p className="field-label flex items-center gap-2">
                <Wifi size={14} aria-hidden /> {t("downloadHost")}
              </p>
              <p className="mt-2 break-all text-sm font-semibold text-foreground">
                {config?.lanOrigin || clientOrigin}
              </p>
            </div>
            <div className="rounded-[var(--radius-md)] border border-line bg-surface/60 p-4">
              <p className="field-label flex items-center gap-2">
                <Server size={14} aria-hidden /> {t("backendEndpoint")}
              </p>
              <p className="mt-2 break-all text-sm font-semibold text-foreground">
                {config?.backendUrl || t("backendUnavailable")}
              </p>
              <span
                className={`mt-2 inline-flex w-fit items-center gap-1.5 rounded-full px-2 py-1 text-caption font-bold ${
                  config?.backendReady
                    ? "bg-success-bg text-success"
                    : "bg-warning-bg text-warning"
                }`}
              >
                <span
                  className={`size-1.5 rounded-full ${config?.backendReady ? "bg-success" : "bg-warning"}`}
                  aria-hidden
                />
                {config?.backendReady ? t("backendReady") : t("backendUnavailable")}
              </span>
            </div>
          </div>

          {isLocalhost ? (
            <p className="rounded-[var(--radius-md)] border border-warning/30 bg-warning-bg px-3 py-2 text-caption font-medium text-warning">
              {t("localhostHint")}
            </p>
          ) : null}

          {detectError ? (
            <p role="alert" className="text-caption font-medium text-danger">
              {detectError}
            </p>
          ) : null}

          <p className="muted border-t border-line pt-3 text-caption">
            <Wifi size={13} className="mr-1 inline" aria-hidden />
            {t("sameNetworkNote")}
          </p>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,var(--layout-admin-detail-width))_minmax(0,1fr)]">
        <section className="panel">
          <div className="panel-header">
            <h2 className="section-title flex items-center gap-2">
              <QrCode size={16} aria-hidden /> {t("scanTitle")}
            </h2>
          </div>
          <div className="panel-body flex flex-col items-center gap-4 text-center">
            <div className="rounded-[var(--radius-lg)] border border-line bg-card p-4">
              <QRCodeSVG
                value={apkUrl}
                size={192}
                level="M"
                marginSize={2}
                title={t("qrTitle")}
              />
            </div>
            <p className="muted text-sm">{t("scanDescription")}</p>
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <h2 className="section-title flex items-center gap-2">
              <Smartphone size={16} aria-hidden /> {t("downloadTitle")}
            </h2>
          </div>
          <div className="panel-body space-y-5">
            <p className="muted text-sm">{t("downloadDescription")}</p>

            <label className="block">
              <span className="field-label">{t("linkLabel")}</span>
              <div className="flex gap-2">
                <input
                  className="control-input w-full min-w-0 min-w-0 flex-1"
                  value={apkUrl}
                  readOnly
                  aria-label={t("linkLabel")}
                  onFocus={(event) => event.target.select()}
                />
                <button type="button" className="btn-secondary shrink-0" onClick={copyLink}>
                  {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
                  <span className="sr-only sm:not-sr-only">
                    {copied ? t("copied") : t("copyLink")}
                  </span>
                </button>
              </div>
            </label>

            <div className="flex flex-wrap gap-2">
              <a
                href={apkUrl}
                download
                className="btn-primary"
                target="_blank"
                rel="noreferrer"
              >
                <Download size={16} aria-hidden /> {t("download")}
              </a>
              <button type="button" className="btn-secondary" onClick={share}>
                <Share2 size={16} aria-hidden /> {t("share")}
              </button>
            </div>

            <p role="status" aria-live="polite" className="min-h-5 text-xs font-medium text-primary">
              {notice}
            </p>

            <p className="muted border-t border-line pt-4 text-caption">{t("installNote")}</p>
          </div>
        </section>
      </div>
    </div>
  );
}
