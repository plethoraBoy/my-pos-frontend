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
    <div className="min-h-dvh bg-[linear-gradient(180deg,var(--background)_0%,var(--background-bottom)_100%)] text-[var(--foreground)]">
      <div className="absolute right-4 top-4 z-20 sm:right-6 sm:top-6">
        <ThemeToggle />
      </div>

      <main className="flex min-h-dvh items-center justify-center px-4 py-10 sm:px-6">
        <div className="w-full max-w-[480px]">
          <div className="mb-8 flex flex-col items-center text-center">
            <BrandLogo
              width={148}
              loading="eager"
              alt={`${t("app.name")} ${t("app.shell.tagline")}`}
              className="h-auto w-[148px]"
            />
            <h1 className="mt-8 text-[32px] font-semibold leading-[1.1] tracking-[-0.01em] text-[var(--foreground)]">
              {isReset ? t("auth.resetTitle") : t("auth.title")}
            </h1>
            <p className="mt-3 max-w-[34ch] text-sm leading-6 text-[var(--muted)]">
              {isReset ? t("auth.resetSubtitle") : t("auth.subtitle")}
            </p>
          </div>

          <div className="rounded-[32px] border border-[var(--border)] bg-[color-mix(in_srgb,var(--card)_72%,transparent)] p-6 shadow-none backdrop-blur-sm sm:p-8">
            {resetStep === "done" ? (
              <div className="space-y-6">
                <div className="grid size-12 place-items-center rounded-full bg-[var(--surface)] text-[var(--foreground)]">
                  <CheckCircle2 size={22} aria-hidden />
                </div>
                <div>
                  <h2 className="text-[18px] font-medium tracking-[-0.01em] text-[var(--foreground)]">{t("auth.resetDone")}</h2>
                  {resetNotice && resetNotice !== t("auth.resetDone") ? <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{resetNotice}</p> : null}
                </div>
                <Button type="button" onClick={backToLogin} className="w-full">
                  <LogIn size={16} aria-hidden />
                  {t("auth.backToSignIn")}
                </Button>
              </div>
            ) : resetStep === "request" ? (
              <form onSubmit={handleRequestSubmit(onRequestCode)} className="space-y-5">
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
                  {isRequesting ? t("auth.sendingCode") : (<><Send size={16} aria-hidden />{t("auth.sendCode")}</>)}
                </Button>
              </form>
            ) : resetStep === "verify" ? (
              <form onSubmit={handleConfirmSubmit(onConfirmReset)} className="space-y-5">
                <div className="space-y-4">
                  <Button type="button" variant="ghost" onClick={backToLogin} className="-ml-3 w-fit">
                    <ArrowLeft size={16} aria-hidden />
                    {t("auth.backToSignIn")}
                  </Button>
                  {resetError ? <Alert role="alert" tone="danger" title={resetError} /> : null}
                  {resetNotice ? <Alert role="status" tone="success" title={resetNotice} /> : null}
                  <p className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm leading-6 text-[var(--muted)]">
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
                        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-[var(--muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] dark:text-[var(--muted)] dark:hover:bg-[var(--secondary-surface)] dark:hover:text-[var(--foreground)] dark:focus-visible:ring-white"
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
                  {isConfirming ? t("auth.resetting") : (<><CheckCircle2 size={16} aria-hidden />{t("auth.resetPassword")}</>)}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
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
                        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-[var(--muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] dark:text-[var(--muted)] dark:hover:bg-[var(--secondary-surface)] dark:hover:text-[var(--foreground)] dark:focus-visible:ring-white"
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
                  <label htmlFor="remember-me" className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-medium text-[var(--muted)] dark:text-[var(--muted)]">
                    <input
                      id="remember-me"
                      type="checkbox"
                      checked={remember}
                      onChange={(event) => {
                        setRememberOverride(event.target.checked);
                        setRememberMe(event.target.checked);
                      }}
                      className="size-4 rounded border-[var(--border)] accent-[var(--primary)]"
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
                    className="-mr-3 text-[var(--primary)] hover:text-[var(--primary)] dark:text-[var(--foreground)] dark:hover:text-[var(--foreground)]"
                  >
                    {t("auth.forgotPassword")}
                  </Button>
                </div>

                <Button type="submit" disabled={signInBusy} loading={signInBusy} className="min-h-12 w-full text-[15px]">
                  {signInBusy ? t("auth.signingIn") : t("auth.signIn")}
                </Button>
              </form>
            )}
          </div>
        </div>
      </main>

      {signInBusy ? (
        <div
          role="status"
          aria-live="polite"
          aria-busy="true"
          className="fixed inset-0 z-[var(--z-dialog,10000)] flex items-center justify-center bg-[color-mix(in_srgb,var(--background)_80%,transparent)] px-6 backdrop-blur-sm"
        >
          <div className="flex w-full max-w-xs flex-col items-center gap-4 rounded-[32px] border border-[var(--border)] bg-[var(--card)] p-6 text-center shadow-none">
            <BrandMark size={48} surface="auto" alt="" loading="eager" />
            <LoaderCircle size={20} className="animate-spin text-[var(--primary)] motion-reduce:animate-none dark:text-[var(--foreground)]" aria-hidden />
            <div>
              <p className="text-sm font-semibold text-[var(--foreground)]">
                {isSigningIn && !isSubmitting ? t("auth.openingWorkspace") : t("auth.signingIn")}
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">{t("auth.pleaseWait")}</p>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}