import { NextResponse, type NextRequest } from "next/server";
import { buildAppUrl, getAppUrl, isSecureOrigin } from "@/lib/app-url";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { syncUserDriveChannelsIfConnected } from "@/lib/google-drive";
import {
  exchangeTikTokCode,
  fetchTikTokUserProfile,
  getTikTokOAuthConfig,
  TIKTOK_OAUTH_STATE_COOKIE,
  TIKTOK_OAUTH_VERIFIER_COOKIE,
} from "@/lib/tiktok";
import { DEFAULT_CHANNEL_SETTINGS, PlatformAccount } from "@/models";

export async function GET(request: NextRequest) {
  const origin = getAppUrl(request);
  const url = request.nextUrl;
  const oauthError = url.searchParams.get("error");
  const oauthDesc = url.searchParams.get("error_description");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const storedState = request.cookies.get(TIKTOK_OAUTH_STATE_COOKIE)?.value;
  const codeVerifier = request.cookies.get(TIKTOK_OAUTH_VERIFIER_COOKIE)?.value;

  const redirectWith = (params: Record<string, string>) => {
    const dest = buildAppUrl("/dashboard/tiktok", request);
    for (const [k, v] of Object.entries(params)) {
      dest.searchParams.set(k, v);
    }
    const secure = isSecureOrigin(request);
    const res = NextResponse.redirect(dest);
    res.cookies.set(TIKTOK_OAUTH_STATE_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: 0,
    });
    res.cookies.set(TIKTOK_OAUTH_VERIFIER_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: 0,
    });
    return res;
  };

  if (oauthError) {
    return redirectWith({ error: oauthDesc || `TikTok authorization denied: ${oauthError}` });
  }

  if (!code || !state || !storedState || state !== storedState) {
    return redirectWith({ error: "Invalid or expired TikTok OAuth state. Please try again." });
  }

  if (!getTikTokOAuthConfig(origin).configured) {
    return redirectWith({ error: "TikTok credentials missing in environment variables." });
  }

  const accessToken = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = accessToken ? await verifyAccessToken(accessToken) : null;
  if (!session?.sub) {
    return redirectWith({ error: "Your session expired. Please sign in and reconnect TikTok." });
  }

  try {
    const tokens = await exchangeTikTokCode(code, origin, codeVerifier);
    const profile = await fetchTikTokUserProfile(tokens.access_token);

    if (!isDatabaseConfigured()) {
      return redirectWith({ error: "MONGODB_URI is not configured." });
    }

    await connectDB();

    const openId = profile?.openId || tokens.open_id || `tt-${Date.now()}`;
    await PlatformAccount.findOneAndUpdate(
      { userId: session.sub, platform: "tiktok", channelId: openId },
      {
        $set: {
          userId: session.sub,
          platform: "tiktok",
          accountName: profile?.displayName || "TikTok Account",
          handle: profile?.handle || "@tiktok",
          channelId: openId,
          avatarUrl: profile?.avatarUrl || "",
          connected: true,
          mode: "draft_inbox",
          accessToken: encryptSecret(tokens.access_token),
          ...(tokens.refresh_token ? { refreshToken: encryptSecret(tokens.refresh_token) } : {}),
          tokenExpiresAt: new Date(Date.now() + (tokens.expires_in || 86400) * 1000),
          scope: tokens.scope || "",
          lastSyncedAt: new Date(),
        },
        $setOnInsert: {
          language: "en",
          settings: {
            ...DEFAULT_CHANNEL_SETTINGS,
            minDurationSec: 60,
            preferredAspectRatio: "9:16",
          },
        },
      },
      { upsert: true, new: true },
    );

    void syncUserDriveChannelsIfConnected(session.sub);

    return redirectWith({ connected: "1" });
  } catch (error) {
    console.error("[auth/tiktok/callback] error:", error);
    const msg = error instanceof Error ? error.message : "Failed to connect TikTok account.";
    return redirectWith({ error: msg.slice(0, 180) });
  }
}
