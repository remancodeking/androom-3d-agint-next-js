import { NextResponse, type NextRequest } from "next/server";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  exchangeYouTubeCode,
  fetchMyYouTubeChannel,
  getPublicOrigin,
  getYouTubeOAuthConfig,
  YOUTUBE_OAUTH_STATE_COOKIE,
} from "@/lib/youtube";
import { PlatformAccount } from "@/models";

export async function GET(request: NextRequest) {
  const origin = getPublicOrigin(request);
  const url = request.nextUrl;
  const oauthError = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const storedState = request.cookies.get(YOUTUBE_OAUTH_STATE_COOKIE)?.value;

  const redirectWith = (params: Record<string, string>) => {
    const dest = new URL("/dashboard/youtube", origin);
    for (const [k, v] of Object.entries(params)) {
      dest.searchParams.set(k, v);
    }
    const res = NextResponse.redirect(dest);
    res.cookies.set(YOUTUBE_OAUTH_STATE_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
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

  try {
    const tokens = await exchangeYouTubeCode(code, origin);
    const channel = await fetchMyYouTubeChannel(tokens.access_token);

    if (!isDatabaseConfigured()) {
      return redirectWith({
        error: "MONGODB_URI is not configured — could not persist YouTube connection.",
      });
    }

    await connectDB();

    const updateDoc: Record<string, unknown> = {
      platform: "youtube",
      accountName: channel?.title || "Connected YouTube Channel",
      handle: channel?.handle || "@youtube-channel",
      channelId: channel?.channelId || "",
      description: channel?.description || "",
      avatarUrl: channel?.avatarUrl || "",
      bannerUrl: channel?.bannerUrl || "",
      uploadsPlaylistId: channel?.uploadsPlaylistId || "",
      connected: true,
      mode: "direct_post",
      subscriberCount: channel?.subscriberCount ?? 0,
      videoCount: channel?.videoCount ?? 0,
      viewCount: channel?.viewCount ?? 0,
      accessToken: tokens.access_token,
      tokenExpiresAt: new Date(Date.now() + (tokens.expires_in || 3600) * 1000),
      scope: tokens.scope || "",
      lastSyncedAt: new Date(),
    };

    if (tokens.refresh_token) {
      updateDoc.refreshToken = tokens.refresh_token;
    }

    await PlatformAccount.findOneAndUpdate(
      { platform: "youtube" },
      { $set: updateDoc },
      { upsert: true, new: true },
    );

    return redirectWith({ connected: "1" });
  } catch (error) {
    console.error("[auth/youtube/callback] error:", error);
    const msg = error instanceof Error ? error.message : "Failed to complete YouTube connection.";
    return redirectWith({ error: msg.slice(0, 180) });
  }
}
