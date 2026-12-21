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

  const otpCheck = await requireOtpIfConfigured({
    proof: request.headers.get("x-otp-proof"),
    userId: session.sub,
    action: "disconnect_channel",
    targetId: "facebook",
  });
  if (!otpCheck.ok) {
    return NextResponse.json({ error: otpCheck.error, otpRequired: true }, { status: 403 });
  }

  if (isDatabaseConfigured()) {
    await connectDB();
    await PlatformAccount.updateMany(
      { platform: "facebook", connected: true },
      {
        $set: { connected: false, avatarUrl: "" },
        $unset: { accessToken: "", refreshToken: "", tokenExpiresAt: "" },
      },
    );
    await ActivityLog.create({
      source: "dashboard",
      userId: session.sub,
      action: "channel_disconnect",
      platform: "facebook",
      status: "success",
      reason: "Disconnected Facebook Page with Email OTP verification.",
    }).catch(() => undefined);
  }

  return NextResponse.json({ ok: true });
}
