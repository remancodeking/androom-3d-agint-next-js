import { NextResponse, type NextRequest } from "next/server";
import { buildAppUrl, getAppUrl, isSecureOrigin } from "@/lib/app-url";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import {
  buildYouTubeAuthUrl,
  getYouTubeOAuthConfig,
  YOUTUBE_OAUTH_STATE_COOKIE,
} from "@/lib/youtube";

export async function GET(request: NextRequest) {
  const origin = getAppUrl(request);
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;

  if (!session) {
    return NextResponse.redirect(buildAppUrl("/", request));
  }

  const cfg = getYouTubeOAuthConfig(origin);
  if (!cfg.configured) {
    const target = buildAppUrl("/dashboard/youtube", request);
    target.searchParams.set("error", "YouTube OAuth credentials are not configured in environment variables.");
    return NextResponse.redirect(target);
  }

  const state = crypto.randomUUID();
  const authUrl = buildYouTubeAuthUrl(state, origin);

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(YOUTUBE_OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureOrigin(request),
    path: "/",
    maxAge: 600,
  });

  return response;
}
