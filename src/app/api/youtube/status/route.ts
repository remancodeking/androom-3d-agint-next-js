import { NextResponse, type NextRequest } from "next/server";
import { rejectIfApiKeyRequest } from "@/lib/api-auth";
import { getAppUrl } from "@/lib/app-url";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { requireOtpIfConfigured } from "@/lib/otp";
import { getYouTubeOAuthConfig } from "@/lib/youtube";
import { ACTIVE_CHANNEL_COOKIE_NAME, resolveYouTubeAccount } from "@/lib/youtube-server";
import { ActivityLog, ApiKey, PlatformAccount } from "@/models";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cfg = getYouTubeOAuthConfig(getAppUrl(request));

  let account: {
    id: string;
    accountName: string;
    handle: string;
    channelId: string;
    connected: boolean;
    subscriberCount: number;
    videoCount: number;
    lastSyncedAt: string | null;
  } | null = null;

  if (isDatabaseConfigured()) {
    try {
      await connectDB();
      const requestedId =
        request.nextUrl.searchParams.get("channelId") ||
        request.cookies.get(ACTIVE_CHANNEL_COOKIE_NAME)?.value ||
        "";
      const doc = await resolveYouTubeAccount(session.sub, requestedId);
      if (doc && doc.connected) {
        account = {
          id: doc._id.toString(),
          accountName: doc.accountName,
          handle: doc.handle,
          channelId: doc.channelId || "",
          connected: true,
          subscriberCount: doc.subscriberCount ?? 0,
          videoCount: doc.videoCount ?? 0,
          lastSyncedAt: doc.lastSyncedAt ? new Date(doc.lastSyncedAt).toISOString() : null,
        };
      }
    } catch (error) {
      console.error("[youtube/status] DB warning:", error);
    }
  }

  return NextResponse.json({
    configured: cfg.configured,
    redirectUri: cfg.redirectUri,
    connected: Boolean(account?.connected),
    account,
  });
}

export async function DELETE(request: NextRequest) {
  const blocked = rejectIfApiKeyRequest(request);
  if (blocked) return blocked;

  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const requestedId =
    request.nextUrl.searchParams.get("channelId") ||
    request.cookies.get(ACTIVE_CHANNEL_COOKIE_NAME)?.value ||
    "";

  const otpCheck = await requireOtpIfConfigured({
    proof: request.headers.get("x-otp-proof"),
    userId: session.sub,
    action: "disconnect_channel",
    targetId: requestedId || "youtube",
  });
  if (!otpCheck.ok) {
    return NextResponse.json({ error: otpCheck.error, otpRequired: true }, { status: 403 });
  }

  if (isDatabaseConfigured()) {
    await connectDB();
    const doc = await resolveYouTubeAccount(session.sub, requestedId);
    if (doc) {
      await PlatformAccount.updateOne(
        { _id: doc._id },
        {
          $set: { connected: false, avatarUrl: "", bannerUrl: "", description: "" },
          $unset: { accessToken: "", refreshToken: "", tokenExpiresAt: "" },
        },
      );
      await ApiKey.updateMany(
        { channelId: doc._id, revokedAt: null },
        { $set: { revokedAt: new Date() } },
      );
      await ActivityLog.create({
        source: "dashboard",
        userId: session.sub,
        action: "channel_disconnect",
        platform: "youtube",
        channelId: doc._id,
        channelName: doc.accountName,
        status: "success",
        reason: "Disconnected YouTube channel via dashboard with Email OTP.",
      }).catch(() => undefined);
    }
  }

  return NextResponse.json({ ok: true });
}
