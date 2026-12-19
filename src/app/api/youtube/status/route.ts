import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { getYouTubeOAuthConfig } from "@/lib/youtube";
import { PlatformAccount } from "@/models";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cfg = getYouTubeOAuthConfig(request.nextUrl.origin);

  let account: {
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
      const doc = await PlatformAccount.findOne({ platform: "youtube" }).lean();
      if (doc && doc.connected) {
        account = {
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
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (isDatabaseConfigured()) {
    await connectDB();
    await PlatformAccount.updateOne(
      { platform: "youtube" },
      {
        $set: { connected: false, avatarUrl: "", bannerUrl: "", description: "" },
        $unset: { accessToken: "", refreshToken: "", tokenExpiresAt: "" },
      },
    );
  }

  return NextResponse.json({ ok: true });
}
