import { NextResponse, type NextRequest } from "next/server";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  exchangeFacebookCode,
  FACEBOOK_OAUTH_STATE_COOKIE,
  getFacebookConfig,
} from "@/lib/facebook";
import { PlatformAccount } from "@/models";

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const oauthError = url.searchParams.get("error_description") || url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const storedState = request.cookies.get(FACEBOOK_OAUTH_STATE_COOKIE)?.value;

  const redirectWith = (params: Record<string, string>) => {
    const dest = new URL("/dashboard/facebook", request.url);
    for (const [k, v] of Object.entries(params)) {
      dest.searchParams.set(k, v);
    }
    const res = NextResponse.redirect(dest);
    res.cookies.set(FACEBOOK_OAUTH_STATE_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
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

  const origin = request.nextUrl.origin;
  if (!getFacebookConfig(origin).hasOAuthApp) {
    return redirectWith({ error: "Facebook App credentials missing in .env.local." });
  }

  try {
    const page = await exchangeFacebookCode(code, origin);

    if (!isDatabaseConfigured()) {
      return redirectWith({ error: "MONGODB_URI is not configured." });
    }

    await connectDB();

    await PlatformAccount.findOneAndUpdate(
      { platform: "facebook" },
      {
        $set: {
          platform: "facebook",
          accountName: page.name,
          handle: page.handle,
          channelId: page.pageId,
          avatarUrl: page.avatarUrl,
          subscriberCount: page.followersCount,
          connected: true,
          mode: "direct_post",
          accessToken: page.pageAccessToken,
          tokenExpiresAt: new Date(Date.now() + page.expiresIn * 1000),
          lastSyncedAt: new Date(),
        },
      },
      { upsert: true, new: true },
    );

    return redirectWith({ connected: "1" });
  } catch (error) {
    console.error("[auth/facebook/callback] error:", error);
    const msg = error instanceof Error ? error.message : "Failed to connect Facebook Page.";
    return redirectWith({ error: msg.slice(0, 180) });
  }
}
