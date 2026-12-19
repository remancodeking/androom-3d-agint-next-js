import { NextResponse, type NextRequest } from "next/server";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  exchangeTikTokCode,
  fetchTikTokUserProfile,
  getTikTokOAuthConfig,
  TIKTOK_OAUTH_STATE_COOKIE,
} from "@/lib/tiktok";
import { PlatformAccount } from "@/models";

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const oauthError = url.searchParams.get("error");
  const oauthDesc = url.searchParams.get("error_description");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const storedState = request.cookies.get(TIKTOK_OAUTH_STATE_COOKIE)?.value;

  const redirectWith = (params: Record<string, string>) => {
    const dest = new URL("/dashboard/tiktok", request.url);
    for (const [k, v] of Object.entries(params)) {
      dest.searchParams.set(k, v);
    }
    const res = NextResponse.redirect(dest);
    res.cookies.set(TIKTOK_OAUTH_STATE_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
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

  const origin = request.nextUrl.origin;
  if (!getTikTokOAuthConfig(origin).configured) {
    return redirectWith({ error: "TikTok credentials missing in .env.local." });
  }

  try {
    const tokens = await exchangeTikTokCode(code, origin);
    const profile = await fetchTikTokUserProfile(tokens.access_token);

    if (!isDatabaseConfigured()) {
      return redirectWith({ error: "MONGODB_URI is not configured." });
    }

    await connectDB();

    await PlatformAccount.findOneAndUpdate(
      { platform: "tiktok" },
      {
        $set: {
          platform: "tiktok",
          accountName: profile?.displayName || "TikTok Account",
          handle: profile?.handle || "@tiktok",
          channelId: profile?.openId || tokens.open_id || "",
          avatarUrl: profile?.avatarUrl || "",
          connected: true,
          mode: "draft_inbox",
          accessToken: tokens.access_token,
          ...(tokens.refresh_token ? { refreshToken: tokens.refresh_token } : {}),
          tokenExpiresAt: new Date(Date.now() + (tokens.expires_in || 86400) * 1000),
          scope: tokens.scope || "",
          lastSyncedAt: new Date(),
        },
      },
      { upsert: true, new: true },
    );

    return redirectWith({ connected: "1" });
  } catch (error) {
    console.error("[auth/tiktok/callback] error:", error);
    const msg = error instanceof Error ? error.message : "Failed to connect TikTok account.";
    return redirectWith({ error: msg.slice(0, 180) });
  }
}
