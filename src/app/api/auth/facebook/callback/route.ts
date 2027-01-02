import { NextResponse, type NextRequest } from "next/server";
import { buildAppUrl, getAppUrl, isSecureOrigin } from "@/lib/app-url";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { syncUserDriveChannelsIfConnected } from "@/lib/google-drive";
import {
  exchangeFacebookCode,
  FACEBOOK_OAUTH_STATE_COOKIE,
  getFacebookConfig,
} from "@/lib/facebook";
import { DEFAULT_CHANNEL_SETTINGS, PlatformAccount } from "@/models";

export async function GET(request: NextRequest) {
  const origin = getAppUrl(request);
  const url = request.nextUrl;
  const oauthError = url.searchParams.get("error_description") || url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const storedState = request.cookies.get(FACEBOOK_OAUTH_STATE_COOKIE)?.value;

  const redirectWith = (params: Record<string, string>) => {
    const dest = buildAppUrl("/dashboard/facebook", request);
    for (const [k, v] of Object.entries(params)) {
      dest.searchParams.set(k, v);
    }
    const res = NextResponse.redirect(dest);
    res.cookies.set(FACEBOOK_OAUTH_STATE_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: isSecureOrigin(request),
      path: "/",
      maxAge: 0,
    });
    return res;
  };

  if (oauthError) {
    return redirectWith({ error: `Facebook authorization cancelled: ${oauthError}` });
  }

  if (!code || !state || !storedState || state !== storedState) {
    return redirectWith({ error: "Invalid or expired Facebook OAuth state. Please try again." });
  }

  if (!getFacebookConfig(origin).hasOAuthApp) {
    return redirectWith({ error: "Facebook App credentials missing in environment variables." });
  }

  const accessToken = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = accessToken ? await verifyAccessToken(accessToken) : null;
  if (!session?.sub) {
    return redirectWith({ error: "Your session expired. Please sign in and reconnect Facebook." });
  }

  try {
    const { pages } = await exchangeFacebookCode(code, origin);

    if (!isDatabaseConfigured()) {
      return redirectWith({ error: "MONGODB_URI is not configured." });
    }

    await connectDB();

    for (const page of pages) {
      await PlatformAccount.findOneAndUpdate(
        { userId: session.sub, platform: "facebook", channelId: page.pageId },
        {
          $set: {
            userId: session.sub,
            platform: "facebook",
            accountName: page.name,
            handle: page.handle,
            channelId: page.pageId,
            description: page.about,
            avatarUrl: page.avatarUrl,
            bannerUrl: page.bannerUrl,
            subscriberCount: page.followersCount,
            connected: true,
            mode: "direct_post",
            accessToken: encryptSecret(page.pageAccessToken),
            tokenExpiresAt: new Date(Date.now() + page.expiresIn * 1000),
            lastSyncedAt: new Date(),
          },
          $setOnInsert: {
            language: "en",
            settings: { ...DEFAULT_CHANNEL_SETTINGS },
          },
        },
        { upsert: true, new: true },
      );
    }

    void syncUserDriveChannelsIfConnected(session.sub);

    return redirectWith({ connected: "1", count: String(pages.length) });
  } catch (error) {
    console.error("[auth/facebook/callback] error:", error);
    const msg = error instanceof Error ? error.message : "Failed to connect Facebook Page.";
    return redirectWith({ error: msg.slice(0, 180) });
  }
}
