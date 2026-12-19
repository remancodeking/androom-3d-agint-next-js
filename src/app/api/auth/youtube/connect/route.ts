import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import {
  buildYouTubeAuthUrl,
  getYouTubeOAuthConfig,
  YOUTUBE_OAUTH_STATE_COOKIE,
} from "@/lib/youtube";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;

  if (!session) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  const origin = request.nextUrl.origin;
  const cfg = getYouTubeOAuthConfig(origin);
  if (!cfg.configured) {
    const target = new URL("/dashboard/youtube", request.url);
    target.searchParams.set("error", "YouTube OAuth credentials are not configured in .env.local.");
    return NextResponse.redirect(target);
  }

  const state = crypto.randomUUID();
  const authUrl = buildYouTubeAuthUrl(state, origin);

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(YOUTUBE_OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });

  return response;
}
