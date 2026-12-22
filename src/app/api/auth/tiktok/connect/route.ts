import { NextResponse, type NextRequest } from "next/server";
import { buildAppUrl, getAppUrl, isSecureOrigin } from "@/lib/app-url";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import {
  buildTikTokAuthUrl,
  generateTikTokPkce,
  getTikTokOAuthConfig,
  TIKTOK_OAUTH_STATE_COOKIE,
  TIKTOK_OAUTH_VERIFIER_COOKIE,
} from "@/lib/tiktok";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.redirect(buildAppUrl("/", request));
  }

  const origin = getAppUrl(request);
  const cfg = getTikTokOAuthConfig(origin);
  if (!cfg.configured) {
    const target = buildAppUrl("/dashboard/tiktok", request);
    target.searchParams.set(
      "error",
      "Add TIKTOK_CLIENT_KEY & TIKTOK_CLIENT_SECRET in environment variables to connect TikTok.",
    );
    return NextResponse.redirect(target);
  }

  const state = crypto.randomUUID();
  const { codeVerifier, codeChallenge } = generateTikTokPkce();
  const authUrl = buildTikTokAuthUrl(state, origin, codeChallenge);
  const secure = isSecureOrigin(request);

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(TIKTOK_OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 600,
  });
  response.cookies.set(TIKTOK_OAUTH_VERIFIER_COOKIE, codeVerifier, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 600,
  });

  return response;
}
