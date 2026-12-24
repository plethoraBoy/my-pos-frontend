"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import axios from "axios";
import { useSyncExternalStore, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  LogIn,
  Mail,
  Send,
} from "lucide-react";
import { Alert, Button, Field, Input, InputGroup } from "@restaurant-pos/ui";
import {
  confirmPasswordResetSchema,
  loginSchema,
  requestPasswordResetSchema,
  type ConfirmPasswordResetInput,
  type LoginInput,
  type RequestPasswordResetInput,
} from "@restaurant-pos/validation";
import { getRememberMe, resolveLandingRoute, setRememberMe } from "@/components/auth/session";
import { requestAuthMe } from "@/hooks/useAuthMe";
import ThemeToggle from "@/components/layout/ThemeToggle";
import BrandLogo from "@/components/shared/BrandLogo";
import BrandMark from "@/components/shared/BrandMark";
import api from "@/lib/api";
import { isDesktopTerminalRequest } from "@/lib/desktopTerminal";
import { buildLoginRequest, readLoginSession } from "@/lib/auth/loginRequest";
import { refreshSocketAuth } from "@/lib/socket";
import { useRouter } from "@/i18n/navigation";
import { useAuthStore } from "@/store/authStore";

type ResetStep = "request" | "verify" | "done";

const subscribeRemember = () => () => {};
const getRememberServerSnapshot = () => false;

export default function LoginPage() {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const setAuth = useAuthStore((state) => state.setAuth);
  const storedRemember = useSyncExternalStore(
    subscribeRemember,
    getRememberMe,
    getRememberServerSnapshot,
  );
  const [rememberOverride, setRememberOverride] = useState<boolean | null>(null);
  const remember = rememberOverride ?? storedRemember;
  const [formError, setFormError] = useState("");
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [resetStep, setResetStep] = useState<ResetStep | null>(null);
  const [resetError, setResetError] = useState("");
  const [resetNotice, setResetNotice] = useState("");
  const [requestedEmail, setRequestedEmail] = useState("");

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: "", password: "" },
  });
  // react-hook-form clears isSubmitting as soon as the async handler resolves,
  // which can happen before the post-login navigation finishes. Keep the busy
  // state until the route actually changes so the user always sees progress.
  const signInBusy = isSubmitting || isSigningIn;

  const {
    register: registerRequest,
    handleSubmit: handleRequestSubmit,
    formState: { errors: requestErrors, isSubmitting: isRequesting },
  } = useForm<RequestPasswordResetInput>({
    resolver: zodResolver(requestPasswordResetSchema),
    defaultValues: { email: "" },
  });

  const {
    register: registerConfirm,
    handleSubmit: handleConfirmSubmit,
    setValue,
    formState: { errors: confirmErrors, isSubmitting: isConfirming },
  } = useForm<ConfirmPasswordResetInput>({
    resolver: zodResolver(confirmPasswordResetSchema),
    defaultValues: { email: "", otp: "", newPassword: "" },
  });

  const apiError = (error: unknown, fallback: string) => {
    if (!axios.isAxiosError(error)) return fallback;
    const status = error.response?.status;
    if (status === 0 || status === undefined) {
      const message = (error.response?.data as { message?: unknown } | undefined)?.message;
      return typeof message === "string" && message.trim()
        ? message
        : t("auth.backendUnreachable");
    }
    if (status >= 500) return t("auth.serverError");
    const message = (error.response?.data as { message?: unknown } | undefined)?.message;
    if (typeof message !== "string") return fallback;
    if (message.startsWith("validation.")) {
      try {
        return t(message);
      } catch {
        return fallback;
      }
    }
    return fallback;
  };

  const onSubmit = async (values: LoginInput) => {
    setFormError("");
    setIsSigningIn(true);
    let tokenArmed = false;
    try {
      const response = await api.post("/auth/login", buildLoginRequest(values));
      const session = readLoginSession(response.data);
      if (!session) throw new Error("Invalid login response");

      // The single bearer token must be in the store before /auth/me can use it.
      useAuthStore.getState().setTokens(session.token, "");
      tokenArmed = true;

      const me = await requestAuthMe();
      const user = {
        ...me,
        branchId: me.branchId ?? undefined,
        branchName: me.branchName ?? undefined,
      };
      const landing = resolveLandingRoute(user);
      if (!landing) {
        useAuthStore.getState().logout();
        tokenArmed = false;
        setFormError(t("auth.invalid"));
        setIsSigningIn(false);
        return;
      }

      const terminalLanding =
        isDesktopTerminalRequest() &&
        (user.role === "Super Admin" || user.permissions?.some((p) => p === "*" || p === "orders.view"))
          ? "/pos?terminal=1"
          : landing;

      setRememberMe(remember);
      setAuth(user, session.token, "");
      refreshSocketAuth();
      // Leave the busy state on: the destination route will unmount this page.
      router.replace(terminalLanding);
    } catch (error) {
      if (tokenArmed) useAuthStore.getState().logout();
      setFormError(apiError(error, t("auth.invalid")));
      setIsSigningIn(false);
    }
  };

  const onRequestCode = async (values: RequestPasswordResetInput) => {
    setResetError("");
    try {
      await api.post("/auth/password-reset/request", { email: values.email });
      setValue("email", values.email);
      setRequestedEmail(values.email);
      setResetNotice(t("auth.codeSent"));
      setResetStep("verify");
    } catch (error) {
      setResetError(apiError(error, t("auth.resetFailed")));
    }
  };

  const onConfirmReset = async (values: ConfirmPasswordResetInput) => {
    setResetError("");
    try {
      await api.post("/auth/password-reset/confirm", values);
      setResetNotice(t("auth.resetDone"));
      setResetStep("done");
    } catch (error) {
      setResetError(apiError(error, t("auth.invalidCode")));
    }
  };

  const backToLogin = () => {
    setResetStep(null);
    setResetError("");
    setResetNotice("");
  };

  const isReset = resetStep !== null;
  const rememberLabel = locale.startsWith("ta")
    ? "என்னை நினைவில் கொள்ளவும்"
    : "Remember me";

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <div className="grid min-h-dvh lg:grid-cols-[1fr_1fr]">
        <section className="relative hidden border-r border-line bg-surface lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16">
          <div className="flex items-center gap-3">
            <BrandLogo
              width={132}
              loading="eager"
              alt={`${t("app.name")} — ${t("app.shell.tagline")}`}
            />
          </div>

          <div className="max-w-xl py-12">
            <div className="inline-flex items-center rounded-full border border-line bg-card px-3 py-1 text-[11px] font-semibold uppercase tracking-[var(--tracking-label)] text-muted">
              {t("app.shell.tagline")}
            </div>
            <h2 className="mt-6 max-w-lg text-[2.75rem] font-semibold leading-[1.08] tracking-tight text-foreground xl:text-[3.25rem]">
              {t("app.tagline")}
            </h2>
            <p className="mt-5 max-w-md text-base leading-7 text-muted">
              {t("auth.subtitle")}
            </p>

            <div className="mt-10 grid gap-px overflow-hidden rounded-[var(--radius-xl)] border border-line bg-line sm:grid-cols-3">
              {[
                { label: t("nav.pos"), value: t("nav.orders") },
                { label: t("nav.kitchen"), value: t("nav.tables") },
                { label: t("nav.reports"), value: t("nav.inventory") },
              ].map((item) => (
                <div key={item.label} className="bg-card px-5 py-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[var(--tracking-label)] text-muted">{item.label}</p>
                  <p className="mt-2 text-sm font-medium text-foreground">{item.value}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3 text-sm text-muted">
            <span className="inline-block size-2 rounded-full bg-primary" aria-hidden />
            <span>{t("app.name")}</span>
          </div>
        </section>

        <div className="relative flex min-h-dvh flex-col">
          <div className="absolute right-4 top-4 z-20 sm:right-6 sm:top-6">
            <ThemeToggle />
          </div>

          <main className="flex flex-1 items-center justify-center px-4 py-8 sm:px-8 sm:py-12 lg:px-12 xl:px-16">
            <div className="w-full max-w-[29rem]">
              <div className="mb-8 sm:mb-10">
                <div className="mb-6 flex items-center justify-between gap-4 sm:mb-10 lg:hidden">
                  <BrandLogo
                    width={112}
                    loading="eager"
                    alt={`${t("app.name")} — ${t("app.shell.tagline")}`}
                  />
                </div>

                <p className="text-caption font-semibold uppercase tracking-[var(--tracking-label)] text-primary">
                  {isReset ? t("auth.resetPassword") : t("auth.signIn")}
                </p>
                <h1 className="mt-3 text-[2rem] font-semibold leading-[1.15] tracking-tight text-foreground sm:text-[2.5rem]">
                  {isReset ? t("auth.resetTitle") : t("auth.title")}
                </h1>
                <p className="mt-4 max-w-md text-sm leading-6 text-muted sm:text-base">
                  {isReset ? t("auth.resetSubtitle") : t("auth.subtitle")}
                </p>
              </div>

              <div className="rounded-[var(--radius-xl)] border border-line bg-card shadow-card">
                <div className="h-1 w-full rounded-t-[var(--radius-xl)] bg-primary/80" aria-hidden />
                <div className="p-6 sm:p-8">
                {resetStep === "done" ? (
                  <div className="space-y-6">
                    <div className="grid size-12 place-items-center rounded-[var(--radius-lg)] bg-success-bg text-success">
                      <CheckCircle2 size={22} aria-hidden />
                    </div>
                    <div>
                      <h2 className="text-xl font-semibold tracking-tight text-foreground">{t("auth.resetDone")}</h2>
                      <p className="mt-2 text-sm leading-6 text-muted">{resetNotice || t("auth.resetDone")}</p>
                    </div>
                    <Button type="button" onClick={backToLogin} className="w-full">
                      <LogIn size={16} aria-hidden />
                      {t("auth.backToSignIn")}
                    </Button>
                  </div>
                ) : resetStep === "request" ? (
                  <form onSubmit={handleRequestSubmit(onRequestCode)} className="space-y-6">
                    <div className="space-y-4">
                      <Button type="button" variant="ghost" onClick={backToLogin} className="-ml-3 w-fit">
                        <ArrowLeft size={16} aria-hidden />
                        {t("auth.backToSignIn")}
                      </Button>
                      {resetError ? <Alert role="alert" tone="danger" title={resetError} /> : null}
                      {resetNotice ? <Alert role="status" tone="success" title={resetNotice} /> : null}
                    </div>

                    <Field
                      label={t("auth.email")}
                      htmlFor="reset-email"
                      error={requestErrors.email ? t(requestErrors.email.message || "validation.email.invalid") : undefined}
                    >
                      <InputGroup start={<Mail size={16} aria-hidden />} invalid={Boolean(requestErrors.email)}>
                        <Input
                          {...registerRequest("email")}
                          id="reset-email"
                          type="email"
                          placeholder="name@restaurant.com"
                          autoComplete="email"
                          autoCapitalize="none"
                          spellCheck={false}
                          className="min-h-12"
                          invalid={Boolean(requestErrors.email)}
                        />
                      </InputGroup>
                    </Field>

                    <Button type="submit" disabled={isRequesting} loading={isRequesting} className="w-full min-h-12">
                      {isRequesting ? (
                        t("auth.sendingCode")
                      ) : (
                        <>
                          <Send size={16} aria-hidden />
                          {t("auth.sendCode")}
                        </>
                      )}
                    </Button>
                  </form>
                ) : resetStep === "verify" ? (
                  <form onSubmit={handleConfirmSubmit(onConfirmReset)} className="space-y-6">
                    <div className="space-y-4">
                      <Button type="button" variant="ghost" onClick={backToLogin} className="-ml-3 w-fit">
                        <ArrowLeft size={16} aria-hidden />
                        {t("auth.backToSignIn")}
                      </Button>
                      {resetError ? <Alert role="alert" tone="danger" title={resetError} /> : null}
                      {resetNotice ? <Alert role="status" tone="success" title={resetNotice} /> : null}
                      <p className="rounded-[var(--radius-md)] border border-line bg-surface px-4 py-3 text-sm leading-6 text-muted">
                        {t("auth.codeHint", { email: requestedEmail })}
                      </p>
                    </div>

                    <Field
                      label={t("auth.code")}
                      htmlFor="reset-otp"
                      error={confirmErrors.otp ? t(confirmErrors.otp.message || "validation.otp.invalid") : undefined}
                    >
                      <InputGroup start={<KeyRound size={16} aria-hidden />} invalid={Boolean(confirmErrors.otp)}>
                        <Input
                          {...registerConfirm("otp")}
                          id="reset-otp"
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={6}
                          placeholder="123456"
                          className="min-h-12 tracking-[var(--tracking-code)]"
                          invalid={Boolean(confirmErrors.otp)}
                        />
                      </InputGroup>
                    </Field>

                    <Field
                      label={t("auth.newPassword")}
                      htmlFor="new-password"
                      error={confirmErrors.newPassword ? t(confirmErrors.newPassword.message || "validation.password.min") : undefined}
                    >
                      <InputGroup
                        start={<LockKeyhole size={16} aria-hidden />}
                        end={
                          <button
                            type="button"
                            onClick={() => setShowNewPassword((value) => !value)}
                            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] text-muted transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                            aria-label={showNewPassword ? t("auth.hidePassword") : t("auth.showPassword")}
                            aria-pressed={showNewPassword}
                          >
                            {showNewPassword ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
                          </button>
                        }
                        invalid={Boolean(confirmErrors.newPassword)}
                      >
                        <Input
                          {...registerConfirm("newPassword")}
                          id="new-password"
                          type={showNewPassword ? "text" : "password"}
                          placeholder="••••••••"
                          autoComplete="new-password"
                          className="min-h-12"
                          invalid={Boolean(confirmErrors.newPassword)}
                        />
                      </InputGroup>
                    </Field>

                    <Button type="submit" disabled={isConfirming} loading={isConfirming} className="w-full min-h-12">
                      {isConfirming ? (
                        t("auth.resetting")
                      ) : (
                        <>
                          <CheckCircle2 size={16} aria-hidden />
                          {t("auth.resetPassword")}
                        </>
                      )}
                    </Button>
                  </form>
                ) : (
                  <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">
                    {formError ? <Alert role="alert" tone="danger" title={formError} /> : null}

                    <Field
                      label={t("auth.identifier")}
                      htmlFor="identifier"
                      required
                      error={errors.identifier ? t(errors.identifier.message || "validation.identifier.required") : undefined}
                    >
                      <InputGroup start={<Mail size={16} aria-hidden />} invalid={Boolean(errors.identifier)}>
                        <Input
                          {...register("identifier")}
                          id="identifier"
                          type="text"
                          required
                          autoComplete="username"
                          autoCapitalize="none"
                          spellCheck={false}
                          aria-describedby={errors.identifier ? "identifier-error" : undefined}
                          className="min-h-12"
                          invalid={Boolean(errors.identifier)}
                        />
                      </InputGroup>
                    </Field>

                    <Field
                      label={t("auth.password")}
                      htmlFor="password"
                      required
                      error={errors.password ? t(errors.password.message || "validation.password.min") : undefined}
                    >
                      <InputGroup
                        start={<LockKeyhole size={16} aria-hidden />}
                        end={
                          <button
                            type="button"
                            onClick={() => setShowPassword((value) => !value)}
                            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] text-muted transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                            aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
                            aria-pressed={showPassword}
                          >
                            {showPassword ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
                          </button>
                        }
                        invalid={Boolean(errors.password)}
                      >
                        <Input
                          {...register("password")}
                          id="password"
                          type={showPassword ? "text" : "password"}
                          required
                          minLength={8}
                          autoComplete="current-password"
                          aria-describedby={errors.password ? "password-error" : undefined}
                          className="min-h-12"
                          invalid={Boolean(errors.password)}
                        />
                      </InputGroup>
                    </Field>

                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                      <label
                        htmlFor="remember-me"
                        className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-medium text-muted"
                      >
                        <input
                          id="remember-me"
                          type="checkbox"
                          checked={remember}
                          onChange={(event) => {
                            setRememberOverride(event.target.checked);
                            setRememberMe(event.target.checked);
                          }}
                          className="size-4 rounded border-line accent-primary"
                        />
                        <span>{rememberLabel}</span>
                      </label>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setResetStep("request");
                          setResetError("");
                          setResetNotice("");
                        }}
                        className="-mr-3 text-primary hover:text-primary"
                      >
                        {t("auth.forgotPassword")}
                      </Button>
                    </div>

                    <Button type="submit" disabled={signInBusy} loading={signInBusy} className="w-full min-h-12 text-[15px]">
                      {signInBusy ? t("auth.signingIn") : t("auth.signIn")}
                    </Button>
                  </form>
                )}
                </div>
              </div>

              <p className="mt-8 text-center text-xs text-muted">
                © {new Date().getFullYear()} {t("app.name")}
              </p>
            </div>
          </main>
        </div>
      </div>

      {signInBusy ? (
        <div
          role="status"
          aria-live="polite"
          aria-busy="true"
          className="fixed inset-0 z-[var(--z-dialog,10000)] flex items-center justify-center bg-background/90 px-6"
        >
          <div className="flex w-full max-w-xs flex-col items-center gap-4 rounded-[var(--radius-xl)] border border-line bg-card p-6 text-center shadow-card">
            <BrandMark
              size={48}
              surface="auto"
              alt=""
              loading="eager"
            />
            <LoaderCircle size={20} className="animate-spin text-primary motion-reduce:animate-none" aria-hidden />
            <div>
              <p className="text-sm font-semibold text-foreground">
                {isSigningIn && !isSubmitting ? t("auth.openingWorkspace") : t("auth.signingIn")}
              </p>
              <p className="mt-1 text-xs text-muted">{t("auth.pleaseWait")}</p>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
