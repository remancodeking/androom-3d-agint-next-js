import { SignJWT, jwtVerify } from "jose";
import { generateSixDigitOtp, hashApiKey } from "@/lib/crypto";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { isResendConfigured, sendOtpEmail } from "@/lib/resend";
import { ActivityLog, OtpChallenge, User, type OtpActionType } from "@/models";

const OTP_TTL_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;
const OTP_COOLDOWN_SEC = 45;
const OTP_MAX_PER_HOUR = 6;
export const DELETE_VIDEO_OTP_TRUST_DAYS = 7;

const ACTION_LABELS: Record<OtpActionType, string> = {
  account_verify: "Account Email Verification",
  password_reset: "Password Reset",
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

  // Rate limit: enforce cooldown & hourly cap to prevent OTP spam/abuse
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const recentCount = await OtpChallenge.countDocuments({
    userId: options.userId,
    action: options.action,
    createdAt: { $gte: oneHourAgo },
  });
  if (recentCount >= OTP_MAX_PER_HOUR) {
    throw new Error("Too many verification code requests. Please wait an hour and try again.");
  }

  const latest = await OtpChallenge.findOne({
    userId: options.userId,
    action: options.action,
    targetId: options.targetId || "",
  })
    .sort({ createdAt: -1 })
    .select("createdAt")
    .lean();

  if (latest?.createdAt) {
    const elapsedSec = Math.floor((Date.now() - new Date(latest.createdAt).getTime()) / 1000);
    if (elapsedSec < OTP_COOLDOWN_SEC) {
      const waitSec = OTP_COOLDOWN_SEC - elapsedSec;
      throw new Error(`Please wait ${waitSec}s before requesting a new verification code.`);
    }
  }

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

  // For video deletion, grant a 7-day (once-per-week) verified window on the user account
  if (options.action === "delete_video") {
    const verifiedUntil = new Date(Date.now() + DELETE_VIDEO_OTP_TRUST_DAYS * 86400 * 1000);
    await User.updateOne(
      { _id: options.userId },
      { $set: { deleteVideoOtpVerifiedUntil: verifiedUntil } },
    ).catch(() => undefined);
  }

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

export async function getWeeklyDeleteOtpStatus(
  userId: string,
): Promise<{ verified: boolean; verifiedUntil: string | null }> {
  if (!isDatabaseConfigured() || !userId) {
    return { verified: false, verifiedUntil: null };
  }
  await connectDB();
  const user = await User.findById(userId).select("deleteVideoOtpVerifiedUntil").lean();
  const until = user?.deleteVideoOtpVerifiedUntil
    ? new Date(user.deleteVideoOtpVerifiedUntil)
    : null;
  if (until && until.getTime() > Date.now()) {
    return { verified: true, verifiedUntil: until.toISOString() };
  }
  return { verified: false, verifiedUntil: null };
}

/**
 * Checks whether a sensitive dashboard action has a valid OTP proof.
 * For `delete_video`, OTP is only required ONCE per week (7 days) per user.
 */
export async function requireOtpIfConfigured(options: {
  proof: string | null | undefined;
  userId: string;
  action: OtpActionType;
  targetId?: string;
}): Promise<{ ok: true } | { ok: false; error: string; otpRequired: true }> {
  // Weekly (7-day) trusted window for Media Library video deletion
  if (options.action === "delete_video") {
    const weekly = await getWeeklyDeleteOtpStatus(options.userId);
    if (weekly.verified) {
      return { ok: true };
    }
  }

  const validProof = await verifyOtpProofToken(options);
  if (validProof) {
    return { ok: true };
  }

  if (isResendConfigured()) {
    return {
      ok: false,
      otpRequired: true,
      error:
        options.action === "delete_video"
          ? "6-digit Email OTP verification is required once per week (valid for 7 days) to delete videos."
          : "6-digit Email OTP verification is required to complete this sensitive action.",
    };
  }

  return {
    ok: false,
    otpRequired: true,
    error:
      options.action === "delete_video"
        ? "Please verify the 6-digit security code once (valid for 7 days) to delete videos."
        : "Please verify the 6-digit security code before completing this sensitive action.",
  };
}
