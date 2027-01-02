import { NextResponse, type NextRequest } from "next/server";
import { GET as handleGscOAuthCallback } from "@/app/api/admin/search-console/oauth/callback/route";
import { GET as handleGoogleDriveCallback } from "@/app/api/auth/google-drive/callback/route";
import { buildAppUrl, getAppUrl, isSecureOrigin } from "@/lib/app-url";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { syncUserDriveChannelsIfConnected } from "@/lib/google-drive";
import {
  exchangeYouTubeCode,
  fetchMyYouTubeChannel,
  getYouTubeOAuthConfig,
  YOUTUBE_OAUTH_STATE_COOKIE,
} from "@/lib/youtube";
import { DEFAULT_CHANNEL_SETTINGS, PlatformAccount, type ChannelLanguageCode } from "@/models";

const ACTIVE_CHANNEL_COOKIE = "agent_active_channel";

function inferLanguage(defaultLanguage?: string): ChannelLanguageCode {
  const code = (defaultLanguage || "").toLowerCase().slice(0, 2);
  if (code === "en" || code === "ur" || code === "hi" || code === "ar" || code === "es") {
    return code;
  }
  return "ur";
}

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const state = url.searchParams.get("state");

  // If this Google OAuth flow was started from Admin Google Search Console (`state=gsc:...`),
  // route directly into the admin GSC callback handler using the exact same whitelisted redirect URI.
  if (state && state.startsWith("gsc:")) {
    return handleGscOAuthCallback(request);
  }
  if (state && state.startsWith("drive:")) {
    return handleGoogleDriveCallback(request);
  }

  const origin = getAppUrl(request);
  const oauthError = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const storedState = request.cookies.get(YOUTUBE_OAUTH_STATE_COOKIE)?.value;

  const redirectWith = (params: Record<string, string>, activeChannelMongoId?: string) => {
    const dest = buildAppUrl("/dashboard/youtube", request);
    for (const [k, v] of Object.entries(params)) {
      dest.searchParams.set(k, v);
    }
    const res = NextResponse.redirect(dest);
    res.cookies.set(YOUTUBE_OAUTH_STATE_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: isSecureOrigin(request),
      path: "/",
      maxAge: 0,
    });
    if (activeChannelMongoId) {
      res.cookies.set(ACTIVE_CHANNEL_COOKIE, activeChannelMongoId, {
        httpOnly: false,
        sameSite: "lax",
        secure: isSecureOrigin(request),
        path: "/",
        maxAge: 30 * 86400,
      });
    }
    return res;
  };

  if (oauthError) {
    return redirectWith({ error: `Google OAuth cancelled or denied: ${oauthError}` });
  }

  if (!code || !state || !storedState || state !== storedState) {
    return redirectWith({ error: "Invalid or expired OAuth state. Please try connecting again." });
  }

  if (!getYouTubeOAuthConfig(origin).configured) {
    return redirectWith({ error: "YouTube OAuth credentials missing in environment variables." });
  }

  const accessToken = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = accessToken ? await verifyAccessToken(accessToken) : null;
  if (!session?.sub) {
    return redirectWith({ error: "Your session expired. Please sign in and reconnect YouTube." });
  }

  try {
    const tokens = await exchangeYouTubeCode(code, origin);
    const channel = await fetchMyYouTubeChannel(tokens.access_token);

    if (!isDatabaseConfigured()) {
      return redirectWith({
        error: "MONGODB_URI is not configured — could not persist YouTube connection.",
      });
    }

    await connectDB();

    const ytChannelId = channel?.channelId || `yt-${Date.now()}`;
    const inferredLang = inferLanguage(channel?.defaultLanguage);
    const existingCount = await PlatformAccount.countDocuments({
      userId: session.sub,
      connected: true,
    });

    const updateDoc: Record<string, unknown> = {
      userId: session.sub,
      platform: "youtube",
      accountName: channel?.title || "Connected YouTube Channel",
      handle: channel?.handle || "@youtube-channel",
      channelId: ytChannelId,
      description: channel?.description || "",
      avatarUrl: channel?.avatarUrl || "",
      bannerUrl: channel?.bannerUrl || "",
      uploadsPlaylistId: channel?.uploadsPlaylistId || "",
      connected: true,
      mode: "direct_post",
      subscriberCount: channel?.subscriberCount ?? 0,
      videoCount: channel?.videoCount ?? 0,
      viewCount: channel?.viewCount ?? 0,
      accessToken: encryptSecret(tokens.access_token),
      tokenExpiresAt: new Date(Date.now() + (tokens.expires_in || 3600) * 1000),
      tokenRefreshFailures: 0,
      scope: tokens.scope || "",
      lastSyncedAt: new Date(),
    };

    if (tokens.refresh_token) {
      updateDoc.refreshToken = encryptSecret(tokens.refresh_token);
    }

    // Strict per-user multi-channel binding: `{ userId, platform: "youtube", channelId }`
    const saved = await PlatformAccount.findOneAndUpdate(
      { userId: session.sub, platform: "youtube", channelId: ytChannelId },
      {
        $set: updateDoc,
        $setOnInsert: {
          language: inferredLang,
          isDefault: existingCount === 0,
          settings: {
            ...DEFAULT_CHANNEL_SETTINGS,
            defaultLanguage: inferredLang,
            timezone: inferredLang === "ur" ? "Asia/Karachi" : "Europe/London",
          },
        },
      },
      { upsert: true, new: true },
    );

    void syncUserDriveChannelsIfConnected(session.sub);

    return redirectWith({ connected: "1", channelId: saved._id.toString() }, saved._id.toString());
  } catch (error) {
    console.error("[auth/youtube/callback] error:", error);
    const msg = error instanceof Error ? error.message : "Failed to complete YouTube connection.";
    return redirectWith({ error: msg.slice(0, 180) });
  }
}
