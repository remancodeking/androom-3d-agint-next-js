import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  buildFacebookAuthUrl,
  FACEBOOK_OAUTH_STATE_COOKIE,
  getFacebookConfig,
  verifyFacebookPageToken,
} from "@/lib/facebook";
import { PlatformAccount } from "@/models";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  const origin = request.nextUrl.origin;
  const cfg = getFacebookConfig(origin);

  if (!cfg.configured) {
    const target = new URL("/dashboard/facebook", request.url);
    target.searchParams.set(
      "error",
      "Add FACEBOOK_PAGE_ID & FACEBOOK_PAGE_ACCESS_TOKEN (or FACEBOOK_APP_ID & FACEBOOK_APP_SECRET) in .env.local to connect.",
    );
    return NextResponse.redirect(target);
  }

  // Path A: Direct Page Token verification when FACEBOOK_PAGE_ID + FACEBOOK_PAGE_ACCESS_TOKEN are set
  if (cfg.hasDirectPageToken) {
    try {
      const page = await verifyFacebookPageToken(cfg.pageId, cfg.pageAccessToken);
      if (!isDatabaseConfigured()) {
        const target = new URL("/dashboard/facebook", request.url);
        target.searchParams.set("error", "MONGODB_URI is not configured.");
        return NextResponse.redirect(target);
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
            accessToken: cfg.pageAccessToken,
            lastSyncedAt: new Date(),
          },
        },
        { upsert: true, new: true },
      );

      const dest = new URL("/dashboard/facebook", request.url);
      dest.searchParams.set("connected", "1");
      return NextResponse.redirect(dest);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Failed to verify Facebook Page token.";
      const dest = new URL("/dashboard/facebook", request.url);
      dest.searchParams.set("error", msg.slice(0, 180));
      return NextResponse.redirect(dest);
    }
  }

  // Path B: Meta OAuth 2.0 dialog redirect
  const state = crypto.randomUUID();
  const authUrl = buildFacebookAuthUrl(state, origin);

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(FACEBOOK_OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });

  return response;
}
