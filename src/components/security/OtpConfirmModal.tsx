"use client";

import { AlertCircle, CheckCircle2, KeyRound, Loader2, Mail, ShieldAlert, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button, Input, Modal } from "@/components/ui";
import { formatShortDate } from "@/lib/utils";

export type OtpAction = "account_verify" | "delete_video" | "disconnect_channel" | "create_api_key";

export interface OtpConfirmModalProps {
  open: boolean;
  onClose: () => void;
  action: OtpAction;
  targetId?: string;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  onVerified: (otpProof: string) => Promise<void> | void;
}

export function OtpConfirmModal({
  open,
  onClose,
  action,
  targetId = "",
  title,
  description,
  confirmLabel = "Verify & Confirm",
  danger = true,
  onVerified,
}: OtpConfirmModalProps) {
  const [checkingTrust, setCheckingTrust] = useState(false);
  const [weeklyTrusted, setWeeklyTrusted] = useState(false);
  const [trustedUntil, setTrustedUntil] = useState<string | null>(null);

  const [step, setStep] = useState<"idle" | "sent">("idle");
  const [code, setCode] = useState("");
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [email, setEmail] = useState("");
  const [resendConfigured, setResendConfigured] = useState(true);
  const [devCodeHint, setDevCodeHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setStep("idle");
      setCode("");
      setError(null);
      setInfo(null);
      setDevCodeHint(null);
      setWeeklyTrusted(false);
      setTrustedUntil(null);
      return;
    }

    // For delete_video, check if the user already verified OTP within the last 7 days
    if (action === "delete_video") {
      let cancelled = false;
      setCheckingTrust(true);
      fetch("/api/auth/otp/status?action=delete_video", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((json: { verified?: boolean; verifiedUntil?: string | null } | null) => {
          if (cancelled || !json) return;
          setWeeklyTrusted(Boolean(json.verified));
          setTrustedUntil(json.verifiedUntil || null);
        })
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) setCheckingTrust(false);
        });
      return () => {
        cancelled = true;
      };
    }
  }, [open, action]);

  const handleSendCode = useCallback(async () => {
    setSending(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch("/api/auth/otp/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, targetId }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        email?: string;
        resendConfigured?: boolean;
        emailSent?: boolean;
        emailError?: string | null;
        devPreviewCode?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(json.error || "Failed to send verification code.");
        return;
      }

      setEmail(json.email || "");
      setResendConfigured(Boolean(json.resendConfigured));
      setDevCodeHint(json.devPreviewCode || null);
      setStep("sent");

      if (json.emailSent) {
        setInfo(`6-digit verification code emailed to ${json.email} via Resend.`);
      } else if (json.devPreviewCode) {
        setInfo("RESEND_API_KEY is not set yet. Local dev verification code generated below.");
      } else if (json.emailError) {
        setError(json.emailError);
      } else {
        setInfo("Verification challenge created. Add RESEND_API_KEY in .env for email delivery.");
      }
    } catch {
      setError("Network error while requesting verification code.");
    } finally {
      setSending(false);
    }
  }, [action, targetId]);

  const handleDirectTrustedConfirm = async () => {
    setVerifying(true);
    setError(null);
    try {
      await onVerified("");
      onClose();
    } catch {
      setError("Action failed. Please try again.");
    } finally {
      setVerifying(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) {
      setError("Enter the 6-digit numeric code.");
      return;
    }

    setVerifying(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, targetId, code: code.trim() }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        otpProof?: string;
        error?: string;
      };
      if (!res.ok || !json.otpProof) {
        setError(json.error || "Invalid or expired verification code.");
        return;
      }

      await onVerified(json.otpProof);
      onClose();
    } catch {
      setError("Verification failed. Please try again.");
    } finally {
      setVerifying(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={title} description={description} size="sm">
      <div className="space-y-4">
        {checkingTrust ? (
          <div className="flex items-center justify-center gap-2 py-6 text-xs text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Checking verification status...</span>
          </div>
        ) : weeklyTrusted && action === "delete_video" ? (
          <>
            <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                Weekly Email OTP already verified
                {trustedUntil ? ` (valid until ${formatShortDate(trustedUntil)})` : " (7-day window)"}
                . No new OTP code is needed right now.
              </p>
            </div>

            {error ? (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            ) : null}

            <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:justify-end">
              <Button variant="secondary" size="sm" onClick={onClose} disabled={verifying}>
                Cancel
              </Button>
              <Button
                variant={danger ? "danger" : "primary"}
                size="sm"
                disabled={verifying}
                onClick={() => void handleDirectTrustedConfirm()}
              >
                {verifying ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="h-4 w-4" />
                )}
                <span>{verifying ? "Deleting..." : "Confirm Delete"}</span>
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-start gap-2.5 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950/70 dark:text-zinc-400">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <p>
                {action === "delete_video"
                  ? "Verify a 6-digit Email OTP once per week (valid for 7 days). After verifying once, you can delete videos without entering OTP again for 7 days."
                  : "Sensitive actions require a 6-digit Email OTP verification code (Resend). API keys can never bypass this protection."}
              </p>
            </div>

            {error ? (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            ) : null}

            {info ? (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{info}</span>
              </div>
            ) : null}

            {devCodeHint && !resendConfigured ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-center text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                Local Dev OTP Code:{" "}
                <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-sm font-bold tracking-widest dark:bg-amber-950">
                  {devCodeHint}
                </code>
              </div>
            ) : null}

            {step === "idle" ? (
              <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:justify-end">
                <Button variant="secondary" size="sm" onClick={onClose}>
                  Cancel
                </Button>
                <Button size="sm" onClick={() => void handleSendCode()} disabled={sending}>
                  {sending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Mail className="h-4 w-4" />
                  )}
                  <span>{sending ? "Sending 6-Digit Code..." : "Send 6-Digit Email OTP"}</span>
                </Button>
              </div>
            ) : (
              <form onSubmit={handleVerify} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Enter 6-digit code {email ? `sent to ${email}` : ""}
                  </label>
                  <Input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="123456"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    className="text-center font-mono text-base tracking-[0.35em]"
                    autoFocus
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleSendCode()}
                    disabled={sending}
                    className="text-xs font-medium text-zinc-500 underline-offset-4 hover:text-zinc-900 hover:underline dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    {sending ? "Resending..." : "Resend code"}
                  </button>

                  <div className="flex items-center gap-2">
                    <Button type="button" variant="secondary" size="sm" onClick={onClose}>
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      variant={danger ? "danger" : "primary"}
                      size="sm"
                      disabled={verifying || code.length !== 6}
                    >
                      {verifying ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <KeyRound className="h-4 w-4" />
                      )}
                      <span>{verifying ? "Verifying..." : confirmLabel}</span>
                    </Button>
                  </div>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
