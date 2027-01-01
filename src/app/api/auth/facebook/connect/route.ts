import { NextResponse, type NextRequest } from "next/server";
import { buildAppUrl, getAppUrl, isSecureOrigin } from "@/lib/app-url";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  buildFacebookAuthUrl,
  FACEBOOK_OAUTH_STATE_COOKIE,
  getFacebookConfig,
  verifyFacebookPageToken,
} from "@/lib/facebook";
import { PlatformAccount, User } from "@/models";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.redirect(buildAppUrl("/", request));
  }

  const origin = getAppUrl(request);
  const cfg = getFacebookConfig(origin);

  if (!cfg.configured) {
    const target = buildAppUrl("/dashboard/facebook", request);
    target.searchParams.set(
      "error",
      "Add FACEBOOK_PAGE_ID & FACEBOOK_PAGE_ACCESS_TOKEN (or FACEBOOK_APP_ID & FACEBOOK_APP_SECRET) in environment variables to connect.",
    );
    return NextResponse.redirect(target);
  }

  // Path A: Direct Page Token verification ONLY for admin owner when FACEBOOK_PAGE_ID + FACEBOOK_PAGE_ACCESS_TOKEN are set
  if (cfg.hasDirectPageToken && isDatabaseConfigured()) {
    await connectDB();
    const dbUser = await User.findById(session.sub).select("role").lean();
    if (dbUser?.role === "admin") {
      try {
        const page = await verifyFacebookPageToken(cfg.pageId, cfg.pageAccessToken);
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
              accessToken: encryptSecret(cfg.pageAccessToken),
              lastSyncedAt: new Date(),
            },
          },
          { upsert: true, new: true },
        );

        const dest = buildAppUrl("/dashboard/facebook", request);
        dest.searchParams.set("connected", "1");
        return NextResponse.redirect(dest);
      } catch (error) {
        const msg = error instanceof Error ? error.message : "Failed to verify Facebook Page token.";
        const dest = buildAppUrl("/dashboard/facebook", request);
        dest.searchParams.set("error", msg.slice(0, 180));
        return NextResponse.redirect(dest);
      }
    }
  }

  // Path B: Meta OAuth 2.0 dialog redirect
  const state = crypto.randomUUID();
  const authUrl = buildFacebookAuthUrl(state, origin);

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(FACEBOOK_OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureOrigin(request),
    path: "/",
    maxAge: 600,
  });

  return response;
}
