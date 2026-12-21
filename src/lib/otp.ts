import { SignJWT, jwtVerify } from "jose";
import { generateSixDigitOtp, hashApiKey } from "@/lib/crypto";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { isResendConfigured, sendOtpEmail } from "@/lib/resend";
import { ActivityLog, OtpChallenge, type OtpActionType } from "@/models";

const OTP_TTL_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;

const ACTION_LABELS: Record<OtpActionType, string> = {
  account_verify: "Account Email Verification",
  delete_video: "Permanent Video Deletion",
  disconnect_channel: "Channel Disconnection",
  create_api_key: "Create Automation API Key",
};

function getOtpProofSecret(): Uint8Array {
  const secret =
    process.env.JWT_ACCESS_SECRET?.trim() ||
    process.env.JWT_REFRESH_SECRET?.trim() ||
    "dev-otp-proof-secret";
  return new TextEncoder().encode(`otp-proof:${secret}`);
}

export async function issueOtpChallenge(options: {
  userId: string;
  email: string;
  action: OtpActionType;
  targetId?: string;
}) {
  if (!isDatabaseConfigured()) {
    throw new Error("MongoDB is not configured.");
  }

  await connectDB();

  const code = generateSixDigitOtp();
  const codeHash = hashApiKey(code);
  const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000);

  // Invalidate any previous unused challenges for the same user/action/target
  await OtpChallenge.updateMany(
    {
      userId: options.userId,
      action: options.action,
      targetId: options.targetId || "",
      consumedAt: null,
    },
    { $set: { consumedAt: new Date() } },
  );

  const challenge = await OtpChallenge.create({
    userId: options.userId,
    email: options.email.toLowerCase(),
    action: options.action,
    targetId: options.targetId || "",
    codeHash,
    expiresAt,
  });

  const actionLabel = ACTION_LABELS[options.action] || options.action;
  const emailResult = await sendOtpEmail({
    to: options.email,
    code,
    actionLabel,
    expiresMinutes: OTP_TTL_MINUTES,
  });

  await ActivityLog.create({
    source: "dashboard",
    userId: options.userId,
    action: "otp",
    platform: "system",
    status: emailResult.ok || emailResult.skipped ? "success" : "failed",
    reason: emailResult.ok
      ? `6-digit OTP sent to ${options.email} for ${actionLabel}`
      : emailResult.skipped
        ? "RESEND_API_KEY not configured (dev verification mode)"
        : emailResult.error || "Failed to send OTP email",
  }).catch(() => undefined);

  return {
    challengeId: challenge._id.toString(),
    expiresAt: expiresAt.toISOString(),
    resendConfigured: isResendConfigured(),
    emailSent: emailResult.ok,
    emailError: emailResult.ok || emailResult.skipped ? null : emailResult.error || null,
    // Only surface a dev code hint when NOT in production and Resend isn't configured yet
    devPreviewCode:
      !isResendConfigured() && process.env.NODE_ENV !== "production" ? code : undefined,
  };
}

export async function verifyOtpChallenge(options: {
  userId: string;
  action: OtpActionType;
  targetId?: string;
  code: string;
}): Promise<{ ok: true; otpProof: string } | { ok: false; error: string }> {
  if (!isDatabaseConfigured()) {
    return { ok: false, error: "MongoDB is not configured." };
  }

  const trimmed = options.code.trim();
  if (!/^\d{6}$/.test(trimmed)) {
    return { ok: false, error: "Please enter a valid 6-digit verification code." };
  }

  await connectDB();

  const challenge = await OtpChallenge.findOne({
    userId: options.userId,
    action: options.action,
    targetId: options.targetId || "",
    consumedAt: null,
  })
    .sort({ createdAt: -1 })
    .select("+codeHash");

  if (!challenge) {
    return { ok: false, error: "No active verification code found. Request a new 6-digit code." };
  }

  if (challenge.expiresAt.getTime() <= Date.now()) {
    challenge.consumedAt = new Date();
    await challenge.save();
    return { ok: false, error: "Verification code expired. Please request a new code." };
  }

  if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
    challenge.consumedAt = new Date();
    await challenge.save();
    return { ok: false, error: "Too many incorrect attempts. Please request a new code." };
  }

  const expectedHash = hashApiKey(trimmed);
  if (challenge.codeHash !== expectedHash) {
    challenge.attempts += 1;
    await challenge.save();
    return { ok: false, error: "Incorrect 6-digit verification code." };
  }

  challenge.consumedAt = new Date();
  await challenge.save();

  const otpProof = await new SignJWT({
    action: options.action,
    targetId: options.targetId || "",
    type: "otp_proof",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(options.userId)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(getOtpProofSecret());

  return { ok: true, otpProof };
}

export async function verifyOtpProofToken(options: {
  proof: string | null | undefined;
  userId: string;
  action: OtpActionType;
  targetId?: string;
}): Promise<boolean> {
  if (!options.proof) return false;
  try {
    const { payload } = await jwtVerify(options.proof, getOtpProofSecret());
    if (payload.type !== "otp_proof") return false;
    if (payload.sub !== options.userId) return false;
    if (payload.action !== options.action) return false;
    if (options.targetId && payload.targetId && payload.targetId !== options.targetId) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Checks whether a sensitive dashboard action has a valid OTP proof.
 * If `RESEND_API_KEY` is configured, OTP verification is strictly enforced.
 * If `RESEND_API_KEY` is not yet configured in local dev, an OTP proof is accepted when provided
 * and if omitted in production returns a clear requirement error.
 */
export async function requireOtpIfConfigured(options: {
  proof: string | null | undefined;
  userId: string;
  action: OtpActionType;
  targetId?: string;
}): Promise<{ ok: true } | { ok: false; error: string; otpRequired: true }> {
  const validProof = await verifyOtpProofToken(options);
  if (validProof) {
    return { ok: true };
  }

  if (isResendConfigured()) {
    return {
      ok: false,
      otpRequired: true,
      error: "6-digit Email OTP verification is required to complete this sensitive action.",
    };
  }

  // If Resend is not yet configured, still require OTP modal verification whenever proof header is absent
  // unless caller explicitly passed a verified dev OTP proof.
  return {
    ok: false,
    otpRequired: true,
    error: "Please verify the 6-digit security code before completing this sensitive action.",
  };
}
