"use client";

import { useEffect, useState } from "react";
import { Eye, EyeOff, Network, QrCode, Server, ShieldAlert } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { PageHeader } from "@/components/layout/PagePrimitives";
import { buildPairingQrPayload } from "@/lib/mobile-pairing";

type BackendStatus = "running" | "starting" | "failed" | "stopped";

interface LanInfo {
  url: string;
  ip: string;
  port: number;
  pairingToken: string;
  status: "running" | "no-lan";
  interfaceName: string;
  backendStatus?: BackendStatus;
  backendMode?: "prod" | "local";
}

const backendStatusLabels: Record<BackendStatus, string> = {
  running: "Backend running",
  starting: "Backend starting…",
  failed: "Backend failed to start",
  stopped: "Backend stopped"
};

interface LanInfoBridge {
  app?: {
    getLanInfo?: () => Promise<LanInfo>;
  };
}

type LoadState = "loading" | "ready" | "no-bridge" | "error";

export default function MobileServerPage() {
  const [state, setState] = useState<LoadState>("loading");
  const [info, setInfo] = useState<LanInfo | null>(null);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    let active = true;
    // Bridge detection is browser-only. Defer to a microtask so the effect
    // never sets state synchronously during render/commit (and SSR stays
    // deterministic while the initial "loading" state hydrates).
    void Promise.resolve().then(() => {
      if (!active) return;
      const bridge =
        typeof window === "undefined"
          ? undefined
          : (window as Window & { posDesktop?: LanInfoBridge }).posDesktop;
      const getLanInfo = bridge?.app?.getLanInfo;
      if (typeof getLanInfo !== "function") {
        setState("no-bridge");
        return;
      }

      void getLanInfo()
        .then((result) => {
          if (!active) return;
          setInfo(result);
          setState("ready");
        })
        .catch(() => {
          if (active) setState("error");
        });
    });

    return () => {
      active = false;
    };
  }, []);

  const running = state === "ready" && info?.status === "running";
  const port = info?.port ?? 3000;
  const token = info?.pairingToken ?? "";
  let pairingPayload = "";
  if (running && info?.url) {
    try {
      pairingPayload = buildPairingQrPayload({ serverUrl: info.url, pairingToken: token });
    } catch {
      // No usable LAN origin: the manual entry panel above still works.
    }
  }

  return (
    <div className="mx-auto w-full max-w-[var(--layout-content-max-width)] space-y-5">
      <PageHeader
        title="Mobile server"
        subtitle="Connect phones on the same network to this desktop&apos;s LAN server."
      />

      {state === "no-bridge" ? (
        <section className="panel">
          <div className="panel-body">
            <p className="text-sm font-medium text-foreground">
              This page is available inside the Sky View desktop app.
            </p>
            <p className="muted mt-2 text-sm">
              Open the desktop app and go to Admin → Mobile server to view the LAN URL and
              pairing token. Browsers cannot read these desktop-only settings.
            </p>
          </div>
        </section>
      ) : null}

      {state === "error" ? (
        <p role="alert" className="rounded-[var(--radius-md)] border border-danger/30 bg-danger-bg px-3 py-2 text-sm font-medium text-danger">
          Could not load LAN settings from the desktop app. Restart the desktop app and try again.
        </p>
      ) : null}

      {state === "loading" ? (
        <p role="status" className="muted text-sm">
          Checking the desktop connection…
        </p>
      ) : null}

      {state === "ready" ? (
        <section className="panel">
          <div className="panel-header">
            <h2 className="section-title flex items-center gap-2">
              <Server size={16} aria-hidden /> Server status
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-caption font-bold ${
                running ? "bg-success-bg text-success" : "bg-warning-bg text-warning"
              }`}
            >
              <span className={`size-1.5 rounded-full ${running ? "bg-success" : "bg-warning"}`} aria-hidden />
              {running ? "Server running" : "Not available"}
            </span>
          </div>
          <div className="panel-body space-y-4">
            <p className="muted flex items-center gap-2 text-sm">
              <Server size={14} aria-hidden />
              API mode:{" "}
              <span className="font-semibold text-foreground">
                {info?.backendMode === "local" ? "Local backend" : "Production API"}
              </span>
            </p>
            <p className="muted flex items-center gap-2 text-sm">
              <Server size={14} aria-hidden />
              Managed gateway:{" "}
              <span
                className={
                  info?.backendStatus === "running"
                    ? "font-semibold text-success"
                    : info?.backendStatus === "failed"
                      ? "font-semibold text-danger"
                      : "font-semibold text-warning"
                }
              >
                {info?.backendStatus ? backendStatusLabels[info.backendStatus] : "Unknown"}
              </span>
            </p>
            {!running ? (
              <p className="muted text-sm">
                No private LAN address was found. Connect the desktop to a router or local
                network, then reopen this page.
              </p>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-[var(--radius-md)] border border-line bg-surface/60 p-4">
                    <p className="field-label flex items-center gap-2">
                      <Network size={14} aria-hidden /> LAN URL
                    </p>
                    <p className="mt-2 break-all text-sm font-semibold text-foreground">{info?.url}</p>
                    <p className="muted mt-2 text-caption">
                      Interface: {info?.interfaceName || "unknown"} · {info?.ip}
                    </p>
                  </div>
                  <div className="rounded-[var(--radius-md)] border border-line bg-surface/60 p-4">
                    <p className="field-label">Pairing token</p>
                    <div className="mt-2 flex items-center gap-2">
                      <code className="min-w-0 flex-1 break-all text-sm font-semibold text-foreground">
                        {revealed ? token || "—" : "••••••••"}
                      </code>
                      <button
                        type="button"
                        className="btn-secondary shrink-0 px-2 py-1 text-xs"
                        onClick={() => setRevealed((value) => !value)}
                        aria-label={revealed ? "Hide pairing token" : "Reveal pairing token"}
                      >
                        {revealed ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
                        <span className="sr-only sm:not-sr-only">{revealed ? "Hide" : "Reveal"}</span>
                      </button>
                    </div>
                    <p className="muted mt-2 text-caption">
                      Enter this token in the mobile app when pairing.
                    </p>
                  </div>
                </div>

                <p className="rounded-[var(--radius-md)] border border-line bg-surface/60 px-3 py-2 text-caption">
                  <span className="font-semibold text-foreground">Mobile API:</span>{" "}
                  <span className="break-all">{info?.url}/api</span>
                </p>
              </>
            )}

            <p className="flex items-start gap-2 rounded-[var(--radius-md)] border border-warning/30 bg-warning-bg px-3 py-2 text-caption font-medium text-warning">
              <ShieldAlert size={14} className="mt-0.5 shrink-0" aria-hidden />
              <span>Allow port {port} on Private networks in Windows Firewall so phones can connect.</span>
            </p>
          </div>
        </section>
      ) : null}

      <section className="panel">
        <div className="panel-header">
          <h2 className="section-title flex items-center gap-2">
            <QrCode size={16} aria-hidden /> Pair by QR code
          </h2>
        </div>
        <div className="panel-body flex flex-col items-center gap-3 text-center">
          {pairingPayload ? (
            <>
              <p className="text-label font-semibold text-foreground">{info?.url}</p>
              <div className="rounded-[var(--radius-lg)] border border-line bg-card p-3">
                <QRCodeSVG
                  value={pairingPayload}
                  size={200}
                  level="M"
                  title="Sky View POS pairing code"
                />
              </div>
              <p className="muted max-w-md text-sm">
                In the mobile app, tap <strong>Connect</strong> and scan this code. The server
                address and pairing token are included; no typing is needed.
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  className="btn-secondary px-3 py-2 text-sm"
                  onClick={() => {
                    if (navigator.clipboard?.writeText && info?.url) {
                      void navigator.clipboard.writeText(info.url).catch(() => undefined);
                    }
                  }}
                >
                  Copy server address
                </button>
                <button
                  type="button"
                  className="btn-secondary px-3 py-2 text-sm"
                  onClick={() => {
                    if (navigator.clipboard?.writeText) {
                      void navigator.clipboard.writeText(pairingPayload).catch(() => undefined);
                    }
                  }}
                >
                  Copy pairing code
                </button>
              </div>
            </>
          ) : (
            <p className="muted max-w-md text-sm">
              A scannable code appears here once the desktop reports a running LAN server. You
              can also enter the URL and token above manually.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
