import { getAppUrl } from "@/lib/app-url";

/**
 * Facebook / Meta Graph API helper (Facebook Pages ONLY — not personal profiles).
 * Reads credentials strictly from server environment variables (.env.local).
 */

export const FACEBOOK_OAUTH_STATE_COOKIE = "agent_fb_oauth_state";

const FB_GRAPH_BASE = "https://graph.facebook.com/v21.0";
const FB_OAUTH_DIALOG = "https://www.facebook.com/v21.0/dialog/oauth";

export const FACEBOOK_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
];

export function getFacebookConfig(origin?: string) {
  const appId = process.env.FACEBOOK_APP_ID?.trim() || "";
  const appSecret = process.env.FACEBOOK_APP_SECRET?.trim() || "";
  const pageId = process.env.FACEBOOK_PAGE_ID?.trim() || "";
  const pageAccessToken = process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim() || "";
  const resolvedOrigin = origin?.trim() || getAppUrl();
  const redirectUri = resolvedOrigin
    ? `${resolvedOrigin.replace(/\/$/, "")}/api/auth/facebook/callback`
    : "/api/auth/facebook/callback";

  const hasDirectPageToken = Boolean(pageId && pageAccessToken);
  const hasOAuthApp = Boolean(appId && appSecret);

  return {
    configured: hasDirectPageToken || hasOAuthApp,
    hasDirectPageToken,
    hasOAuthApp,
    envCheck: {
      appId: Boolean(appId),
      appSecret: Boolean(appSecret),
      pageId: Boolean(pageId),
      pageAccessToken: Boolean(pageAccessToken),
    },
    appId,
    appSecret,
    pageId,
    pageAccessToken,
    redirectUri,
  };
}

export function buildFacebookAuthUrl(state: string, origin?: string): string {
  const { appId, redirectUri } = getFacebookConfig(origin);
  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: redirectUri,
    state,
    scope: FACEBOOK_SCOPES.join(","),
    response_type: "code",
  });
  return `${FB_OAUTH_DIALOG}?${params.toString()}`;
}

export interface FacebookPageProfile {
  pageId: string;
  name: string;
  handle: string;
  avatarUrl: string;
  followersCount: number;
}

export async function verifyFacebookPageToken(
  pageId: string,
  pageAccessToken: string,
): Promise<FacebookPageProfile> {
  const url = `${FB_GRAPH_BASE}/${encodeURIComponent(
    pageId,
  )}?fields=id,name,username,followers_count,fan_count,picture.type(large)&access_token=${encodeURIComponent(
    pageAccessToken,
  )}`;

  const res = await fetch(url, { cache: "no-store" });
  const json = (await res.json().catch(() => ({}))) as {
    id?: string;
    name?: string;
    username?: string;
    followers_count?: number;
    fan_count?: number;
    picture?: { data?: { url?: string } };
    error?: { message?: string };
  };

  if (!res.ok || !json.id) {
    throw new Error(
      json.error?.message || `Meta Graph API verification failed (HTTP ${res.status}).`,
    );
  }

  return {
    pageId: json.id,
    name: json.name || "Facebook Page",
    handle: json.username ? `fb.com/${json.username}` : `Page ID: ${json.id}`,
    avatarUrl: json.picture?.data?.url || "",
    followersCount: Number(json.followers_count ?? json.fan_count ?? 0),
  };
}

export async function exchangeFacebookCode(code: string, origin?: string) {
  const { appId, appSecret, redirectUri } = getFacebookConfig(origin);
  const params = new URLSearchParams({
    client_id: appId,
    client_secret: appSecret,
    redirect_uri: redirectUri,
    code,
  });

  const tokenRes = await fetch(`${FB_GRAPH_BASE}/oauth/access_token?${params.toString()}`, {
    cache: "no-store",
  });
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: { message?: string };
  };

  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(
      tokenJson.error?.message || `Facebook token exchange failed (HTTP ${tokenRes.status}).`,
    );
  }

  // Fetch the user's managed Facebook Pages
  const pagesRes = await fetch(
    `${FB_GRAPH_BASE}/me/accounts?fields=id,name,username,access_token,followers_count,picture.type(large)&access_token=${encodeURIComponent(
      tokenJson.access_token,
    )}`,
    { cache: "no-store" },
  );
  const pagesJson = (await pagesRes.json().catch(() => ({}))) as {
    data?: Array<{
      id: string;
      name: string;
      username?: string;
      access_token: string;
      followers_count?: number;
      picture?: { data?: { url?: string } };
    }>;
    error?: { message?: string };
  };

  if (!pagesRes.ok) {
    throw new Error(
      pagesJson.error?.message || `Failed to list managed Facebook Pages (HTTP ${pagesRes.status}).`,
    );
  }

  const firstPage = pagesJson.data?.[0];
  if (!firstPage) {
    throw new Error(
      "No Facebook Pages were returned for this account. Meta Graph API requires a Facebook Page.",
    );
  }

  return {
    pageId: firstPage.id,
    name: firstPage.name,
    handle: firstPage.username ? `fb.com/${firstPage.username}` : `Page ID: ${firstPage.id}`,
    avatarUrl: firstPage.picture?.data?.url || "",
    followersCount: Number(firstPage.followers_count ?? 0),
    pageAccessToken: firstPage.access_token,
    expiresIn: tokenJson.expires_in || 5184000,
  };
}
