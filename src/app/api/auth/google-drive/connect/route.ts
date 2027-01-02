import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { buildAppUrl, getAppUrl, isSecureOrigin } from "@/lib/app-url";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import {
  buildDriveOAuthUrl,
  getDriveOAuthConfig,
  GOOGLE_DRIVE_OAUTH_STATE_COOKIE,
} from "@/lib/google-drive";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session?.sub) {
    return NextResponse.redirect(buildAppUrl("/login?from=/dashboard/google-drive", request));
  }

  const origin = getAppUrl(request);
  const cfg = getDriveOAuthConfig(origin);
  if (!cfg.configured) {
    const dest = buildAppUrl("/dashboard/google-drive", request);
    dest.searchParams.set(
      "error",
      "Google OAuth credentials are missing. Configure YOUTUBE_CLIENT_ID & YOUTUBE_CLIENT_SECRET (or GOOGLE_DRIVE_CLIENT_ID & GOOGLE_DRIVE_CLIENT_SECRET).",
    );
    return NextResponse.redirect(dest);
  }

  const state = `drive:${crypto.randomUUID()}`;
  const authUrl = buildDriveOAuthUrl(state, origin);

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(GOOGLE_DRIVE_OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureOrigin(request),
    path: "/",
    maxAge: 600,
  });

  return response;
}
