import { getAppUrl } from "@/lib/app-url";
import { getServerEnv } from "@/lib/env";

/**
 * TikTok OAuth v2 & Content Posting API helper.
 * Reads credentials strictly from server environment variables (.env.local).
 */

export const TIKTOK_OAUTH_STATE_COOKIE = "agent_tt_oauth_state";

const TIKTOK_AUTH_URI = "https://www.tiktok.com/v2/auth/authorize/";
const TIKTOK_TOKEN_URI = "https://open.tiktokapis.com/v2/oauth/token/";
const TIKTOK_USER_INFO_BASE = "https://open.tiktokapis.com/v2/user/info/";

export const TIKTOK_SCOPES = ["user.info.basic", "video.upload", "video.publish"];

export function getTikTokOAuthConfig(origin?: string) {
  const clientKey = getServerEnv("TIKTOK_CLIENT_KEY");
  const clientSecret = getServerEnv("TIKTOK_CLIENT_SECRET");
  const envRedirect = getServerEnv("TIKTOK_REDIRECT_URI");
  const resolvedOrigin = origin?.trim() || getAppUrl();
  const redirectUri =
    envRedirect ||
    (resolvedOrigin
      ? `${resolvedOrigin.replace(/\/$/, "")}/api/auth/tiktok/callback`
      : "/api/auth/tiktok/callback");

  return {
    configured: Boolean(clientKey && clientSecret && redirectUri),
    envCheck: {
      clientKey: Boolean(clientKey),
      clientSecret: Boolean(clientSecret),
      redirectUri: Boolean(envRedirect),
    },
    clientKey,
    clientSecret,
    redirectUri,
  };
}

export function buildTikTokAuthUrl(state: string, origin?: string): string {
  const { clientKey, redirectUri } = getTikTokOAuthConfig(origin);
  const params = new URLSearchParams({
    client_key: clientKey,
    scope: TIKTOK_SCOPES.join(","),
    response_type: "code",
    redirect_uri: redirectUri,
    state,
  });
  return `${TIKTOK_AUTH_URI}?${params.toString()}`;
}

export interface TikTokTokenResponse {
  access_token: string;
  expires_in: number;
  open_id: string;
  refresh_token?: string;
  refresh_expires_in?: number;
  scope?: string;
  token_type?: string;
}

export async function exchangeTikTokCode(
  code: string,
  origin?: string,
): Promise<TikTokTokenResponse> {
  const { clientKey, clientSecret, redirectUri } = getTikTokOAuthConfig(origin);

  const body = new URLSearchParams({
    client_key: clientKey,
    client_secret: clientSecret,
    code,
    grant_type: "authorization_code",
    redirect_uri: redirectUri,
  });

  const res = await fetch(TIKTOK_TOKEN_URI, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  const json = (await res.json().catch(() => ({}))) as TikTokTokenResponse & {
    error?: string;
    error_description?: string;
  };

  if (!res.ok || !json.access_token) {
    throw new Error(
      json.error_description || json.error || `TikTok token exchange failed (HTTP ${res.status}).`,
    );
  }

  return json;
}

/**
 * Fetches TikTok user profile using `user.info.basic` safe fields first,
 * falling back cleanly so missing `user.info.profile` scope never breaks sign-in.
 */
export async function fetchTikTokUserProfile(accessToken: string) {
  const fieldSets = [
    "open_id,union_id,avatar_url,display_name,username",
    "open_id,union_id,avatar_url,display_name",
  ];

  for (const fields of fieldSets) {
    const res = await fetch(`${TIKTOK_USER_INFO_BASE}?fields=${encodeURIComponent(fields)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (!res.ok) continue;

    const json = (await res.json().catch(() => ({}))) as {
      data?: {
        user?: {
          open_id?: string;
          display_name?: string;
          username?: string;
          avatar_url?: string;
        };
      };
      error?: { code?: string };
    };

    const user = json.data?.user;
    if (user && (user.open_id || user.display_name)) {
      const displayName = user.display_name || "TikTok Creator";
      const handle = user.username
        ? `@${user.username.replace(/^@/, "")}`
        : `@${displayName.toLowerCase().replace(/[^a-z0-9_]+/g, "") || "tiktok"}`;
      return {
        openId: user.open_id || "",
        displayName,
        handle,
        avatarUrl: user.avatar_url || "",
      };
    }
  }

  return null;
}
