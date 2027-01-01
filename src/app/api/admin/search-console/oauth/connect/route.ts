import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";
import { buildAppUrl, getAppUrl, isSecureOrigin } from "@/lib/app-url";
import {
  buildGscOAuthUrl,
  getGscOAuthClientConfig,
  GSC_OAUTH_STATE_COOKIE,
} from "@/lib/google-search-console";

export async function GET(request: NextRequest) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;

  const origin = getAppUrl(request);
  const cfg = getGscOAuthClientConfig(origin);
  if (!cfg.configured) {
    const target = buildAppUrl("/admin", request);
    target.searchParams.set(
      "gsc_error",
      "Google OAuth client credentials (YOUTUBE_CLIENT_ID / YOUTUBE_CLIENT_SECRET) are missing.",
    );
    return NextResponse.redirect(target);
  }

  // Prefix with `gsc:` so the shared Google OAuth callback routes this cleanly to GSC
  const state = `gsc:${crypto.randomUUID()}`;
  const authUrl = buildGscOAuthUrl(state, origin);

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(GSC_OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureOrigin(request),
    path: "/",
    maxAge: 600,
  });

  return response;
}
