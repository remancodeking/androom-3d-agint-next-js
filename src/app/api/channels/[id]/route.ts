import { NextResponse, type NextRequest } from "next/server";
import { rejectIfApiKeyRequest } from "@/lib/api-auth";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { requireOtpIfConfigured } from "@/lib/otp";
import { ActivityLog, ApiKey, PlatformAccount } from "@/models";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  // Delete Protection: NEVER allow API keys to disconnect channels
  const blocked = rejectIfApiKeyRequest(request);
  if (blocked) return blocked;

  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "MongoDB is not configured." }, { status: 503 });
  }

  const { id } = await context.params;
  const otpProof = request.headers.get("x-otp-proof");
  const otpCheck = await requireOtpIfConfigured({
    proof: otpProof,
    userId: session.sub,
    action: "disconnect_channel",
    targetId: id,
  });

  if (!otpCheck.ok) {
    return NextResponse.json(
      { error: otpCheck.error, otpRequired: true },
      { status: 403 },
    );
  }

  await connectDB();

  const doc = await PlatformAccount.findOne({ _id: id, userId: session.sub });
  if (!doc) {
    return NextResponse.json({ error: "Channel not found." }, { status: 404 });
  }

  const channelName = doc.accountName;
  const platform = doc.platform;

  doc.connected = false;
  doc.accessToken = undefined;
  doc.refreshToken = undefined;
  doc.tokenExpiresAt = undefined;
  await doc.save();

  // Revoke any API keys bound to this disconnected channel
  await ApiKey.updateMany(
    { channelId: doc._id, revokedAt: null },
    { $set: { revokedAt: new Date() } },
  );

  await ActivityLog.create({
    source: "dashboard",
    userId: session.sub,
    action: "channel_disconnect",
    platform,
    channelId: doc._id,
    channelName,
    status: "success",
    reason: "Channel disconnected via dashboard with 6-digit Email OTP confirmation.",
  }).catch(() => undefined);

  return NextResponse.json({ ok: true, disconnectedId: id });
}
