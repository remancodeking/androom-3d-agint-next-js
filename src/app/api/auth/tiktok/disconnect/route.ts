import { NextResponse, type NextRequest } from "next/server";
import { rejectIfApiKeyRequest } from "@/lib/api-auth";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { requireOtpIfConfigured } from "@/lib/otp";
import { ActivityLog, PlatformAccount } from "@/models";

export async function POST(request: NextRequest) {
  const blocked = rejectIfApiKeyRequest(request);
  if (blocked) return blocked;

  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as { channelId?: string };
  const targetChannelId =
    body.channelId?.trim() || request.nextUrl.searchParams.get("channelId")?.trim() || "";

  const otpCheck = await requireOtpIfConfigured({
    proof: request.headers.get("x-otp-proof"),
    userId: session.sub,
    action: "disconnect_channel",
    targetId: targetChannelId || "tiktok",
  });
  if (!otpCheck.ok) {
    return NextResponse.json({ error: otpCheck.error, otpRequired: true }, { status: 403 });
  }

  if (isDatabaseConfigured()) {
    await connectDB();
    const filter = targetChannelId
      ? { _id: targetChannelId, userId: session.sub, platform: "tiktok" }
      : { userId: session.sub, platform: "tiktok", connected: true };
    await PlatformAccount.updateMany(filter, {
      $set: { connected: false, avatarUrl: "" },
      $unset: { accessToken: "", refreshToken: "", tokenExpiresAt: "" },
    });
    await ActivityLog.create({
      source: "dashboard",
      userId: session.sub,
      action: "channel_disconnect",
      platform: "tiktok",
      status: "success",
      reason: "Disconnected TikTok account with Email OTP verification.",
    }).catch(() => undefined);
  }

  return NextResponse.json({ ok: true });
}
