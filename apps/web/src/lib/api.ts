import axios, { type InternalAxiosRequestConfig } from "axios";
import { isLocale } from "@restaurant-pos/shared";
import { refreshSocketAuth } from "./socket";
import { useAuthStore } from "../store/authStore";

// Single backend entry point. In development this defaults to the API gateway;
// production deployments set NEXT_PUBLIC_API_BASE_URL explicitly.
const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_BASE_URL ?? "/api",
});

interface DesktopApiBridge {
  api?: {
    request(input: {
      method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
      path: string;
      query?: Record<string, string>;
      body?: unknown;
      idempotencyKey?: string;
    }): Promise<{
      status: number;
      ok: boolean;
      data?: unknown;
      error?: { status: number; code: string; message: string };
    }>;
  };
}

function desktopBridge(): DesktopApiBridge | null {
  if (typeof window === "undefined") return null;
  return (window as Window & { posDesktop?: DesktopApiBridge }).posDesktop ?? null;
}

function requestQuery(params: unknown): Record<string, string> | undefined {
  if (!params || typeof params !== "object") return undefined;
  if (params instanceof URLSearchParams) return Object.fromEntries(params.entries());
  return Object.fromEntries(
    Object.entries(params as Record<string, unknown>)
      .filter(([, value]) => value !== undefined && value !== null)
      .map(([key, value]) => [key, String(value)]),
  );
}

function relativeApiPath(url: string | undefined): string {
  const raw = url ?? "";
  const path = raw.startsWith("http") ? new URL(raw).pathname : raw;
  const withSlash = path.startsWith("/") ? path : `/${path}`;
  return withSlash.startsWith("/api/") ? withSlash : `/api${withSlash}`;
}

// In Electron, HTTP goes through the validated main-process IPC client so the
// renderer never holds tokens or calls the backend itself. Browsers keep axios.
if (desktopBridge()?.api) {
  api.defaults.adapter = async (config) => {
    const bridge = desktopBridge()?.api;
    if (!bridge) throw new Error("Desktop API bridge unavailable");
    const headers = (config.headers?.toJSON?.() ?? config.headers ?? {}) as Record<string, unknown>;
    const idempotencyKey = headers["Idempotency-Key"] ?? headers["idempotency-key"];
    const result = await bridge.request({
      method: (config.method ?? "get").toUpperCase() as "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
      path: relativeApiPath(config.url),
      ...(requestQuery(config.params) ? { query: requestQuery(config.params) } : {}),
      ...(config.data !== undefined
        ? {
            body: typeof config.data === "string" ? JSON.parse(config.data) : config.data,
          }
        : {}),
      ...(typeof idempotencyKey === "string" ? { idempotencyKey } : {}),
    });
    if (!result.ok) {
      const error = new Error(result.error?.message ?? `HTTP ${result.status}`) as Error & {
        isAxiosError?: boolean;
        config?: unknown;
        response?: { status: number; data: unknown; statusText: string; headers: Record<string, never> };
      };
      error.isAxiosError = true;
      error.config = config;
      error.response = {
        status: result.status,
        data: result.error ?? { message: error.message },
        statusText: result.error?.code ?? "Request failed",
        headers: {},
      };
      throw error;
    }
    return {
      data: result.data,
      status: result.status,
      statusText: "OK",
      headers: {},
      config,
    };
  };
}

interface RetryableConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
  _gatewayRetry?: boolean;
}

/** Public auth calls must never trigger the protected-session refresh flow. */
const PUBLIC_AUTH_PATHS = [
  "/auth/login",
  "/auth/refresh",
  "/auth/password-reset/request",
  "/auth/password-reset/confirm",
];

let refreshPromise: Promise<string> | null = null;
let signOutHandled = false;

function isPublicAuthPath(url: string | undefined): boolean {
  if (!url) return false;
  const path = url.split("?")[0];
  return PUBLIC_AUTH_PATHS.some((candidate) => path === candidate || path.endsWith(candidate));
}

function refreshAccessToken(): Promise<string> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const refreshToken = useAuthStore.getState().refreshToken;
      if (!refreshToken) throw new Error("Missing refresh token");
      const response = await api.post("/auth/refresh", { refreshToken });
      const accessToken = response.data.accessToken as string | undefined;
      const nextRefreshToken = response.data.refreshToken as string | undefined;
      if (!accessToken || !nextRefreshToken) throw new Error("Invalid refresh response");
      useAuthStore.getState().setTokens(accessToken, nextRefreshToken);
      refreshSocketAuth();
      return accessToken;
    })().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

function signOutAndRedirect(): void {
  if (signOutHandled) return;
  signOutHandled = true;
  // Coalesce 401s that arrive in the same tick, but allow a later, separate
  // failure to sign out again if navigation has not happened yet.
  Promise.resolve().then(() => {
    signOutHandled = false;
  });
  useAuthStore.getState().logout();
  if (typeof window === "undefined") return;
  const pathLocale = window.location.pathname.split("/").filter(Boolean)[0];
  const locale = isLocale(pathLocale) ? pathLocale : "en";
  window.location.replace(`/${locale}/login`);
}

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config as RetryableConfig | undefined;
    const status = error.response?.status;
    // Render cold starts and brief upstream restarts surface as 502/503/504.
    // Retry only safe GET requests, once, so a transient gateway error does not
    // blank every dashboard card.
    if (
      (status === 502 || status === 503 || status === 504)
      && config
      && (config.method ?? "").toLowerCase() === "get"
      && !config._gatewayRetry
    ) {
      config._gatewayRetry = true;
      await new Promise((resolve) => setTimeout(resolve, 600));
      return api(config);
    }
    if (status === 401 && config && !config._retry && !isPublicAuthPath(config.url)) {
      if (!useAuthStore.getState().refreshToken) {
        signOutAndRedirect();
      } else {
        try {
          const accessToken = await refreshAccessToken();
          config._retry = true;
          config.headers.Authorization = `Bearer ${accessToken}`;
          return api(config);
        } catch {
          signOutAndRedirect();
        }
      }
    }
    return Promise.reject(error);
  }
);

export default api;

/* -------------------------------------------------------------------------- */
/* Scoped theme configuration (backed by the existing Settings API)            */
/* -------------------------------------------------------------------------- */

export type ThemeConfigScope = "global" | "module" | "page" | "component";

export interface ThemeConfigSelector {
  scope: ThemeConfigScope;
  moduleId?: string;
  pageKey?: string;
  componentId?: string;
}

export interface ThemeConfigEnvelope {
  key: string;
  scope: ThemeConfigScope;
  value: Record<string, unknown>;
  version: number;
  updatedAt: string;
}

export interface ThemeConfigLayers {
  global: ThemeConfigEnvelope | null;
  module: ThemeConfigEnvelope | null;
  page: ThemeConfigEnvelope | null;
  component: ThemeConfigEnvelope | null;
  /** Effective config with the selected scope excluded (the edit baseline). */
  inherited: Record<string, unknown>;
  /** `dot.path -> scope` for the effective config. */
  sources: Record<string, string>;
  keys: Record<ThemeConfigScope, string>;
}

export interface ThemeConfigResult {
  effective: Record<string, unknown>;
  layers: ThemeConfigLayers;
}

export interface ThemeConfigWriteInput extends ThemeConfigSelector {
  /** Partial config patch; `null` values delete keys. */
  value: Record<string, unknown>;
  /** Reject the write when the stored version differs (optimistic concurrency). */
  expectedVersion?: number;
}

/** Mirrors the backend namespace builder exactly. */
export function themeConfigScopeKey(selector: ThemeConfigSelector): string {
  switch (selector.scope) {
    case "global":
      return "theme:global";
    case "module":
      return `theme:module:${selector.moduleId}`;
    case "page":
      return `theme:page:${selector.pageKey}`;
    case "component":
      return `theme:component:${selector.pageKey}:${selector.componentId}`;
  }
}

function themeConfigParams(selector: ThemeConfigSelector): Record<string, string> {
  const params: Record<string, string> = { scope: selector.scope };
  if (selector.moduleId) params.moduleId = selector.moduleId;
  if (selector.pageKey) params.pageKey = selector.pageKey;
  if (selector.componentId) params.componentId = selector.componentId;
  return params;
}

/** GET /api/settings/theme-config — effective config plus its source layers. */
export async function fetchThemeConfig(selector: ThemeConfigSelector): Promise<ThemeConfigResult> {
  const response = await api.get<ThemeConfigResult>("/settings/theme-config", {
    params: themeConfigParams(selector),
  });
  return response.data;
}

/** PUT /api/settings/theme-config — write only the selected scope's row. */
export async function saveThemeConfig(input: ThemeConfigWriteInput): Promise<ThemeConfigEnvelope> {
  const { scope, moduleId, pageKey, componentId, value, expectedVersion } = input;
  const body: Record<string, unknown> = { scope, value };
  if (moduleId) body.moduleId = moduleId;
  if (pageKey) body.pageKey = pageKey;
  if (componentId) body.componentId = componentId;
  if (expectedVersion !== undefined) body.expectedVersion = expectedVersion;
  const response = await api.put<ThemeConfigEnvelope>("/settings/theme-config", body);
  return response.data;
}

/** DELETE /api/settings/theme-config — remove only the selected scope's row. */
export async function resetThemeConfig(
  selector: ThemeConfigSelector,
): Promise<{ key: string; removed: boolean }> {
  const response = await api.delete<{ key: string; removed: boolean }>("/settings/theme-config", {
    params: themeConfigParams(selector),
  });
  return response.data;
}
