import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import {
  buildTikTokAuthUrl,
  getTikTokOAuthConfig,
  TIKTOK_OAUTH_STATE_COOKIE,
} from "@/lib/tiktok";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  const origin = request.nextUrl.origin;
  const cfg = getTikTokOAuthConfig(origin);
  if (!cfg.configured) {
    const target = new URL("/dashboard/tiktok", request.url);
    target.searchParams.set(
      "error",
      "Add TIKTOK_CLIENT_KEY & TIKTOK_CLIENT_SECRET in .env.local to connect TikTok.",
    );
    return NextResponse.redirect(target);
  }

  const state = crypto.randomUUID();
  const authUrl = buildTikTokAuthUrl(state, origin);

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(TIKTOK_OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });

  return response;
}
