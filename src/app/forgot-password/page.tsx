"use client";

import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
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

type ResetStep = "email" | "verify" | "new_password" | "done";

export default function ForgotPasswordPage() {
  const router = useRouter();

  const [step, setStep] = useState<ResetStep>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [resetProof, setResetProof] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [busy, setBusy] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [devPreviewCode, setDevPreviewCode] = useState<string | null>(null);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [resendCooldown]);

  const requestResetCode = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);
    setInfoMsg(null);

    if (!email.trim()) {
      setError("Please enter your account email address.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/auth/forgot-password/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
        devPreviewCode?: string;
      };
      if (!res.ok) {
        setError(json.error || "Unable to send reset code.");
        return;
      }
      setInfoMsg(
        json.message || "If an account exists for that email, a 6-digit reset code has been sent.",
      );
      if (json.devPreviewCode) setDevPreviewCode(json.devPreviewCode);
      setResendCooldown(45);
      setStep("verify");
    } catch {
      setError("Network error while requesting reset code. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleaned = code.trim();
    if (!/^\d{6}$/.test(cleaned)) {
      setError("Enter the 6-digit verification code.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/auth/forgot-password/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), code: cleaned }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        resetProof?: string;
        error?: string;
      };
      if (!res.ok || !json.resetProof) {
        setError(json.error || "Invalid or expired verification code.");
        return;
      }
      setResetProof(json.resetProof);
      setStep("new_password");
    } catch {
      setError("Network error while verifying reset code.");
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/auth/forgot-password/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          resetProof,
          newPassword,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error || "Failed to reset password.");
        return;
      }
      setStep("done");
      setTimeout(() => {
        router.replace("/login");
      }, 1800);
    } catch {
      setError("Network error while updating your password.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4 py-10 dark:bg-[#09090b]">
      <div className="fixed top-4 right-4 left-4 flex items-center justify-between">
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Sign In</span>
        </Link>
        <ThemeToggle
          compact
          className="border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
        />
      </div>

      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={SITE_CONFIG.iconPath}
            alt={SITE_CONFIG.name}
            className="mb-3 h-11 w-11 rounded-xl shadow-xs"
          />
          <h1 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Reset your password
          </h1>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {step === "email"
              ? "Enter your email to receive a 6-digit reset code"
              : step === "verify"
                ? `Enter the 6-digit code sent to ${email}`
                : step === "new_password"
                  ? "Choose a strong new password for your account"
                  : "Password updated successfully"}
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs dark:border-zinc-800 dark:bg-zinc-900/70">
          {error ? (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="leading-relaxed">{error}</span>
            </div>
          ) : null}

          {step === "email" ? (
            <form onSubmit={requestResetCode} className="space-y-4" noValidate>
              <Input
                id="forgot-email"
                label="Email address"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={busy}
                required
              />
              <Button type="submit" size="lg" className="w-full" disabled={busy}>
                {busy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Sending reset code...</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="h-4 w-4" />
                    <span>Send 6-Digit Reset Code</span>
                  </>
                )}
              </Button>
            </form>
          ) : step === "verify" ? (
            <form onSubmit={handleVerifyCode} className="space-y-4" noValidate>
              {infoMsg ? (
                <div className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2.5 text-xs text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300">
                  <MailCheck className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{infoMsg}</span>
                </div>
              ) : null}

              {devPreviewCode ? (
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-center text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300">
                  Local dev code:{" "}
                  <strong className="font-mono text-sm tracking-widest">{devPreviewCode}</strong>
                </div>
              ) : null}

              <Input
                id="forgot-code"
                label="6-Digit Reset Code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="123456"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                disabled={busy}
                className="text-center font-mono text-base tracking-[0.35em]"
                required
              />

              <Button type="submit" size="lg" className="w-full" disabled={busy}>
                {busy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Verifying code...</span>
                  </>
                ) : (
                  <span>Verify Code</span>
                )}
              </Button>

              <div className="flex items-center justify-between pt-1 text-xs">
                <button
                  type="button"
                  disabled={resendCooldown > 0 || busy}
                  onClick={() => void requestResetCode()}
                  className="inline-flex items-center gap-1 font-medium text-zinc-700 hover:text-zinc-950 disabled:opacity-50 cursor-pointer dark:text-zinc-300 dark:hover:text-zinc-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
                  <span>
                    {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Resend Code"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStep("email");
                    setCode("");
                    setError(null);
                  }}
                  className="text-zinc-500 hover:underline cursor-pointer dark:text-zinc-400"
                >
                  Change email
                </button>
              </div>
            </form>
          ) : step === "new_password" ? (
            <form onSubmit={handleResetPassword} className="space-y-4" noValidate>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="new-password"
                  className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  New password
                </label>
                <div className="relative">
                  <input
                    id="new-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="At least 8 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    disabled={busy}
                    required
                    className="h-9 w-full rounded-lg border border-zinc-200 bg-white pr-9 pl-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 cursor-pointer dark:hover:text-zinc-200"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <Input
                id="confirm-new-password"
                label="Confirm new password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Re-enter your new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={busy}
                required
              />

              <Button type="submit" size="lg" className="w-full" disabled={busy}>
                {busy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Updating password...</span>
                  </>
                ) : (
                  <span>Update Password</span>
                )}
              </Button>
            </form>
          ) : (
            <div className="space-y-4 py-2 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Password updated!
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  All previous sessions have been signed out. Redirecting you to Sign In...
                </p>
              </div>
              <Link href="/login">
                <Button size="sm" className="w-full">
                  Continue to Sign In
                </Button>
              </Link>
            </div>
          )}
        </div>

        <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-[11px] text-zinc-500">
          <Lock className="h-3.5 w-3.5 shrink-0" />
          <span>Reset codes expire after 10 minutes and are hashed with SHA-256.</span>
        </p>
      </div>
    </div>
  );
}
