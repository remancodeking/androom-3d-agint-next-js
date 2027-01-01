"use client";

import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  MailCheck,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type React from "react";
import { useEffect, useState } from "react";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { Button, Input } from "@/components/ui";
import { SITE_CONFIG } from "@/config/siteConfig";

interface RegisterOtpPayload {
  emailSent: boolean;
  emailError: string | null;
  resendConfigured: boolean;
  expiresAt: string;
  devPreviewCode?: string;
}

export default function SignUpPage() {
  const router = useRouter();

  const [step, setStep] = useState<"register" | "verify_otp">("register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // OTP Verification Step State
  const [otpCode, setOtpCode] = useState("");
  const [otpInfo, setOtpInfo] = useState<RegisterOtpPayload | null>(null);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [resendingOtp, setResendingOtp] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [otpSuccessMsg, setOtpSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [resendCooldown]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError("Please enter your name (at least 2 characters).");
      return;
    }

    if (!email.trim()) {
      setError("Please enter your email address.");
      return;
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        otpRequired?: boolean;
        otp?: RegisterOtpPayload;
      };

      if (!res.ok) {
        setError(data.error || "Unable to create account. Please try again.");
        return;
      }

      if (data.otpRequired) {
        setOtpInfo(data.otp || null);
        setResendCooldown(45);
        setStep("verify_otp");
        return;
      }

      router.replace("/dashboard");
      router.refresh();
    } catch {
      setError("Network error while creating your account. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setOtpSuccessMsg(null);

    const cleaned = otpCode.trim();
    if (!/^\d{6}$/.test(cleaned)) {
      setError("Enter the 6-digit verification code sent to your email.");
      return;
    }

    setVerifyingOtp(true);
    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "account_verify",
          targetId: "signup",
          code: cleaned,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error || "Invalid or expired verification code.");
        return;
      }

      setOtpSuccessMsg("Email verified! Redirecting to your creator studio...");
      setTimeout(() => {
        router.replace("/dashboard");
        router.refresh();
      }, 600);
    } catch {
      setError("Network error while verifying code. Please try again.");
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || resendingOtp) return;
    setError(null);
    setOtpSuccessMsg(null);
    setResendingOtp(true);
    try {
      const res = await fetch("/api/auth/otp/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "account_verify",
          targetId: "signup",
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        emailSent?: boolean;
        emailError?: string | null;
        resendConfigured?: boolean;
        expiresAt?: string;
        devPreviewCode?: string;
      };
      if (!res.ok) {
        setError(json.error || "Failed to resend verification code.");
        return;
      }
      setOtpInfo({
        emailSent: Boolean(json.emailSent),
        emailError: json.emailError || null,
        resendConfigured: Boolean(json.resendConfigured),
        expiresAt: json.expiresAt || "",
        devPreviewCode: json.devPreviewCode,
      });
      setResendCooldown(45);
      if (json.emailSent) {
        setOtpSuccessMsg("A new 6-digit verification code has been sent to your email.");
      }
    } catch {
      setError("Network error while resending verification code.");
    } finally {
      setResendingOtp(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4 py-10 dark:bg-[#09090b]">
      {/* Top Bar */}
      <div className="fixed top-4 right-4 left-4 flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to {SITE_CONFIG.name}</span>
        </Link>
        <ThemeToggle
          compact
          className="border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
        />
      </div>

      <div className="w-full max-w-sm">
        {/* Brand Header */}
        <div className="mb-6 flex flex-col items-center text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={SITE_CONFIG.iconPath}
            alt={SITE_CONFIG.name}
            className="mb-3 h-11 w-11 rounded-xl shadow-xs"
          />
          <h1 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            {step === "register"
              ? `Create your ${SITE_CONFIG.name} account`
              : "Verify your email address"}
          </h1>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {step === "register"
              ? "Get your own isolated creator channel & publishing studio"
              : `Enter the 6-digit code sent to ${email}`}
          </p>
        </div>

        {/* Sleek Card */}
        <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs dark:border-zinc-800 dark:bg-zinc-900/70">
          {step === "register" ? (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {error ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="leading-relaxed">{error}</span>
                </div>
              ) : null}

              <Input
                id="signup-name"
                label="Full name"
                type="text"
                autoComplete="name"
                placeholder="Reman Khan"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={submitting}
                required
              />

              <Input
                id="signup-email"
                label="Email address"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={submitting}
                required
              />

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="signup-password"
                  className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="signup-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="At least 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={submitting}
                    required
                    className="h-9 w-full rounded-lg border border-zinc-200 bg-white pr-9 pl-3 text-sm text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-zinc-600 dark:focus:ring-zinc-100/10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-zinc-400 transition-colors hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <Input
                id="signup-confirm"
                label="Confirm password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Re-enter your password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={submitting}
                required
              />

              <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Creating account...</span>
                  </>
                ) : (
                  <span>Create account</span>
                )}
              </Button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4" noValidate>
              {error ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="leading-relaxed">{error}</span>
                </div>
              ) : null}

              {otpSuccessMsg ? (
                <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{otpSuccessMsg}</span>
                </div>
              ) : null}

              {otpInfo?.emailError ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                  <p className="font-semibold">Email delivery notice</p>
                  <p className="mt-0.5 leading-relaxed">{otpInfo.emailError}</p>
                </div>
              ) : otpInfo?.emailSent ? (
                <div className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2.5 text-xs text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300">
                  <MailCheck className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    We sent a 6-digit code to <strong>{email}</strong>. Code expires in 10 minutes.
                  </span>
                </div>
              ) : null}

              {otpInfo?.devPreviewCode ? (
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-center text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300">
                  Local dev code (Resend not set):{" "}
                  <strong className="font-mono text-sm tracking-widest">
                    {otpInfo.devPreviewCode}
                  </strong>
                </div>
              ) : null}

              <Input
                id="signup-otp"
                label="6-Digit Verification Code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="123456"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                disabled={verifyingOtp}
                className="text-center font-mono text-base tracking-[0.35em]"
                required
              />

              <Button type="submit" size="lg" className="w-full" disabled={verifyingOtp}>
                {verifyingOtp ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Verifying...</span>
                  </>
                ) : (
                  <span>Verify &amp; Continue</span>
                )}
              </Button>

              <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => void handleResendOtp()}
                  disabled={resendCooldown > 0 || resendingOtp}
                  className="inline-flex items-center gap-1 font-medium text-zinc-700 hover:text-zinc-950 disabled:opacity-50 cursor-pointer dark:text-zinc-300 dark:hover:text-zinc-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${resendingOtp ? "animate-spin" : ""}`} />
                  <span>
                    {resendCooldown > 0
                      ? `Resend OTP in ${resendCooldown}s`
                      : resendingOtp
                        ? "Sending..."
                        : "Resend OTP"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    router.replace("/dashboard");
                    router.refresh();
                  }}
                  className="text-zinc-500 hover:text-zinc-800 hover:underline cursor-pointer dark:text-zinc-400 dark:hover:text-zinc-200"
                >
                  Verify later
                </button>
              </div>
            </form>
          )}

          {step === "register" ? (
            <div className="mt-5 border-t border-zinc-100 pt-4 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
              Already have an account?{" "}
              <Link
                href="/login"
                className="font-medium text-zinc-900 underline-offset-4 hover:underline dark:text-zinc-100"
              >
                Sign in
              </Link>
            </div>
          ) : null}
        </div>

        {/* Footer Note */}
        <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-[11px] text-zinc-500 dark:text-zinc-500">
          <Lock className="h-3.5 w-3.5 shrink-0" />
          <span>Passwords are salted &amp; hashed with bcrypt. Sessions use HttpOnly JWT cookies.</span>
        </p>
      </div>
    </div>
  );
}
