/**
 * Resend transactional email helper (6-digit OTP verification + upload/token failure alerts).
 * Uses `RESEND_API_KEY` and optional `RESEND_FROM_EMAIL` from server env.
 */

import { SITE_CONFIG } from "@/config/siteConfig";

const RESEND_ENDPOINT = "https://api.resend.com/emails";

export function isResendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export function getResendFromEmail(): string {
  return process.env.RESEND_FROM_EMAIL?.trim() || `${SITE_CONFIG.name} <onboarding@resend.dev>`;
}

export interface SendEmailResult {
  ok: boolean;
  id?: string;
  skipped?: boolean;
  error?: string;
}

export async function sendResendEmail(options: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim() || "";
  if (!apiKey) {
    return {
      ok: false,
      skipped: true,
      error: "RESEND_API_KEY is not configured.",
    };
  }

  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: getResendFromEmail(),
        to: [options.to],
        subject: options.subject,
        html: options.html,
        text: options.text,
      }),
    });

    const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
    if (!res.ok) {
      const rawMsg = json.message || `Resend email failed (HTTP ${res.status}).`;
      console.error("[resend] Email delivery failed:", {
        status: res.status,
        from: getResendFromEmail(),
        to: options.to,
        error: rawMsg,
      });
      const isSandboxRestriction =
        res.status === 403 && /testing emails|verify a domain/i.test(rawMsg);
      return {
        ok: false,
        error: isSandboxRestriction
          ? `Resend sandbox restriction: verify your domain (${SITE_CONFIG.domain}) in Resend and set RESEND_FROM_EMAIL="${SITE_CONFIG.name} <noreply@${SITE_CONFIG.domain}>" to send OTP emails to any address.`
          : rawMsg,
      };
    }

    return { ok: true, id: json.id };
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Network error sending Resend email.";
    console.error("[resend] Network error:", msg);
    return {
      ok: false,
      error: msg,
    };
  }
}

export async function sendOtpEmail(options: {
  to: string;
  code: string;
  actionLabel: string;
  expiresMinutes: number;
}): Promise<SendEmailResult> {
  const subject = `${SITE_CONFIG.name} Verification Code: ${options.code}`;
  const text = `Your 6-digit ${SITE_CONFIG.name} verification code for "${options.actionLabel}" is: ${options.code}\n\nThis code expires in ${options.expiresMinutes} minutes. If you did not request this action, ignore this email.`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #09090b;">
      <p style="font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: #71717a; margin: 0 0 8px;">${SITE_CONFIG.name} Security</p>
      <h2 style="font-size: 18px; margin: 0 0 12px;">${options.actionLabel}</h2>
      <p style="font-size: 14px; color: #3f3f46; line-height: 1.5; margin: 0 0 20px;">
        Use the 6-digit verification code below to continue:
      </p>
      <div style="background: #f4f4f5; border: 1px solid #e4e4e7; border-radius: 10px; padding: 18px; text-align: center; letter-spacing: 0.35em; font-size: 28px; font-weight: 700; color: #09090b;">
        ${options.code}
      </div>
      <p style="font-size: 12px; color: #71717a; margin: 18px 0 0;">
        Expires in ${options.expiresMinutes} minutes. Never share this code with anyone.
      </p>
    </div>
  `;

  return sendResendEmail({ to: options.to, subject, html, text });
}

export async function sendAlertEmail(options: {
  to: string;
  subject: string;
  headline: string;
  details: string[];
}): Promise<SendEmailResult> {
  const text = `${options.headline}\n\n${options.details.map((d) => `- ${d}`).join("\n")}`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #09090b;">
      <p style="font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: #dc2626; margin: 0 0 8px;">Agent Studio Alert</p>
      <h2 style="font-size: 18px; margin: 0 0 14px;">${options.headline}</h2>
      <ul style="padding-left: 18px; font-size: 13px; color: #3f3f46; line-height: 1.6; margin: 0;">
        ${options.details.map((d) => `<li style="margin-bottom: 6px;">${d}</li>`).join("")}
      </ul>
    </div>
  `;

  return sendResendEmail({ to: options.to, subject: options.subject, html, text });
}
