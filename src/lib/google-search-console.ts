import { importPKCS8, SignJWT } from "jose";
import { SITE_CONFIG } from "@/config/siteConfig";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { getYouTubeOAuthConfig } from "@/lib/youtube";
import { GscConnection } from "@/models";

const GOOGLE_AUTH_URI = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URI = "https://oauth2.googleapis.com/token";
const GSC_SCOPE = "https://www.googleapis.com/auth/webmasters";
const GSC_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/webmasters",
  "https://www.googleapis.com/auth/userinfo.email",
];
const GSC_WEBMASTERS_BASE = "https://www.googleapis.com/webmasters/v3";
const GSC_INSPECTION_BASE = "https://searchconsole.googleapis.com/v1";

export const GSC_OAUTH_STATE_COOKIE = "vidbrix_gsc_oauth_state";
export const GSC_OAUTH_CALLBACK_PATH = "/api/admin/search-console/oauth/callback";

let cachedServiceToken: { token: string; expiresAtMs: number } | null = null;

export interface GscConfigStatus {
  configured: boolean;
  authMode: "oauth" | "service_account" | "none";
  siteUrl: string;
  defaultSitemapUrl: string;
  clientEmailConfigured: boolean;
  privateKeyConfigured: boolean;
  oauthReady: boolean;
  connectedEmail?: string;
}

export function getGscSiteUrl(): string {
  return process.env.GSC_SITE_URL?.trim() || `sc-domain:${SITE_CONFIG.domain}`;
}

export function getDefaultSitemapUrl(): string {
  return `${SITE_CONFIG.siteUrl.replace(/\/+$/, "")}/sitemap.xml`;
}

export function getGscOAuthClientConfig(origin?: string) {
  const ytCfg = getYouTubeOAuthConfig(origin);
  const clientId = process.env.GSC_OAUTH_CLIENT_ID?.trim() || ytCfg.clientId;
  const clientSecret = process.env.GSC_OAUTH_CLIENT_SECRET?.trim() || ytCfg.clientSecret;
  // Reuse the already-whitelisted YouTube Google OAuth callback URI by default
  // so connecting Search Console works immediately with zero redirect_uri_mismatch errors.
  const redirectUri = process.env.GSC_OAUTH_REDIRECT_URI?.trim() || ytCfg.redirectUri;
  return {
    configured: Boolean(clientId && clientSecret),
    clientId,
    clientSecret,
    redirectUri,
  };
}

export function buildGscOAuthUrl(state: string, origin?: string): string {
  const cfg = getGscOAuthClientConfig(origin);
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: "code",
    scope: GSC_OAUTH_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `${GOOGLE_AUTH_URI}?${params.toString()}`;
}

export async function exchangeGscOAuthCode(code: string, origin?: string) {
  const cfg = getGscOAuthClientConfig(origin);
  const res = await fetch(GOOGLE_TOKEN_URI, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
      grant_type: "authorization_code",
    }).toString(),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token) {
    throw new Error(
      json.error_description || json.error || `Google OAuth token exchange failed (HTTP ${res.status}).`,
    );
  }
  return json as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };
}

export async function fetchGoogleUserEmail(accessToken: string): Promise<string> {
  try {
    const res = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (!res.ok) return "";
    const json = (await res.json().catch(() => ({}))) as { email?: string };
    return json.email || "";
  } catch {
    return "";
  }
}

export async function listVerifiedGscSites(
  accessToken: string,
): Promise<Array<{ siteUrl: string; permissionLevel: string }>> {
  const res = await fetch(`${GSC_WEBMASTERS_BASE}/sites`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!res.ok) return [];
  const json = (await res.json().catch(() => ({}))) as {
    siteEntry?: Array<{ siteUrl?: string; permissionLevel?: string }>;
  };
  return (json.siteEntry || [])
    .filter((s): s is { siteUrl: string; permissionLevel?: string } => Boolean(s.siteUrl))
    .map((s) => ({
      siteUrl: s.siteUrl,
      permissionLevel: s.permissionLevel || "siteFullUser",
    }));
}

function getServiceAccountCreds(): { clientEmail: string; privateKey: string } {
  const rawJson = process.env.GSC_SERVICE_ACCOUNT_JSON?.trim() || "";
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson) as { client_email?: string; private_key?: string };
      if (parsed.client_email && parsed.private_key) {
        return {
          clientEmail: parsed.client_email.trim(),
          privateKey: parsed.private_key.trim(),
        };
      }
    } catch {
      // Fallback to individual env vars
    }
  }
  return {
    clientEmail: process.env.GSC_CLIENT_EMAIL?.trim() || "",
    privateKey: process.env.GSC_PRIVATE_KEY?.trim() || "",
  };
}

export function getGscConfigStatus(): GscConfigStatus {
  const sa = getServiceAccountCreds();
  const saConfigured = Boolean(sa.clientEmail && sa.privateKey);
  const oauthReady = getGscOAuthClientConfig().configured;
  return {
    configured: saConfigured,
    authMode: saConfigured ? "service_account" : "none",
    siteUrl: getGscSiteUrl(),
    defaultSitemapUrl: getDefaultSitemapUrl(),
    clientEmailConfigured: Boolean(sa.clientEmail),
    privateKeyConfigured: Boolean(sa.privateKey),
    oauthReady,
  };
}

export async function getGscConfigStatusAsync(): Promise<GscConfigStatus> {
  const base = getGscConfigStatus();
  if (base.configured) return base;

  if (isDatabaseConfigured()) {
    try {
      await connectDB();
      const conn = await GscConnection.findOne({
        provider: "google_search_console",
        connected: true,
      })
        .select("email accessToken refreshToken")
        .lean();
      if (conn && (conn.accessToken || conn.refreshToken)) {
        return {
          ...base,
          configured: true,
          authMode: "oauth",
          connectedEmail: conn.email || "Google Account",
        };
      }
    } catch {
      // Ignore lookup warning
    }
  }

  return base;
}

async function getOAuthAccessToken(): Promise<string | null> {
  if (!isDatabaseConfigured()) return null;
  await connectDB();
  const conn = await GscConnection.findOne({
    provider: "google_search_console",
    connected: true,
  });
  if (!conn) return null;

  const access = conn.accessToken ? decryptSecret(conn.accessToken) : "";
  if (access && conn.tokenExpiresAt && conn.tokenExpiresAt.getTime() > Date.now() + 60_000) {
    return access;
  }

  const refresh = conn.refreshToken ? decryptSecret(conn.refreshToken) : "";
  if (!refresh) return access || null;

  const cfg = getGscOAuthClientConfig();
  if (!cfg.configured) return access || null;

  const res = await fetch(GOOGLE_TOKEN_URI, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: refresh,
      grant_type: "refresh_token",
    }).toString(),
    cache: "no-store",
  });

  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error_description?: string;
    error?: string;
  };
  if (!res.ok || !json.access_token) {
    throw new Error(
      json.error_description ||
        json.error ||
        "Google Search Console OAuth token expired. Please reconnect your Google account.",
    );
  }

  conn.accessToken = encryptSecret(json.access_token);
  conn.tokenExpiresAt = new Date(Date.now() + Number(json.expires_in || 3500) * 1000);
  await conn.save();

  return json.access_token;
}

async function getGscAccessToken(): Promise<string> {
  // 1. Prefer Service Account if configured in environment variables
  const sa = getServiceAccountCreds();
  if (sa.clientEmail && sa.privateKey) {
    if (cachedServiceToken && cachedServiceToken.expiresAtMs > Date.now() + 60_000) {
      return cachedServiceToken.token;
    }

    const normalizedPem = sa.privateKey.replace(/\\n/g, "\n");
    const privateKey = await importPKCS8(normalizedPem, "RS256");

    const nowSec = Math.floor(Date.now() / 1000);
    const assertion = await new SignJWT({
      scope: GSC_SCOPE,
    })
      .setProtectedHeader({ alg: "RS256", typ: "JWT" })
      .setIssuer(sa.clientEmail)
      .setSubject(sa.clientEmail)
      .setAudience(GOOGLE_TOKEN_URI)
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + 3600)
      .sign(privateKey);

    const tokenRes = await fetch(GOOGLE_TOKEN_URI, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }).toString(),
      cache: "no-store",
    });

    const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error_description?: string;
      error?: string;
    };

    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error(
        tokenJson.error_description ||
          tokenJson.error ||
          `Google Service Account token exchange failed (HTTP ${tokenRes.status}).`,
      );
    }

    cachedServiceToken = {
      token: tokenJson.access_token,
      expiresAtMs: Date.now() + Number(tokenJson.expires_in || 3500) * 1000,
    };

    return cachedServiceToken.token;
  }

  // 2. Otherwise use Admin-connected Google OAuth token (reusing existing Google Cloud credentials)
  const oauthToken = await getOAuthAccessToken();
  if (oauthToken) return oauthToken;

  throw new Error(
    "Google Search Console is not connected yet. Click 'Connect with Google' or set GSC_CLIENT_EMAIL & GSC_PRIVATE_KEY in .env.local.",
  );
}

export async function listGscSitemaps(siteUrlOverride?: string): Promise<{
  siteUrl: string;
  sitemaps: Array<{
    path: string;
    lastSubmitted?: string;
    lastDownloaded?: string;
    isPending?: boolean;
    warnings?: string;
    errors?: string;
  }>;
}> {
  const token = await getGscAccessToken();
  const siteUrl = (siteUrlOverride || "").trim() || getGscSiteUrl();
  const res = await fetch(
    `${GSC_WEBMASTERS_BASE}/sites/${encodeURIComponent(siteUrl)}/sitemaps`,
    {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    },
  );
  const json = (await res.json().catch(() => ({}))) as {
    sitemap?: Array<{
      path: string;
      lastSubmitted?: string;
      lastDownloaded?: string;
      isPending?: boolean;
      warnings?: string;
      errors?: string;
    }>;
    error?: { message?: string };
  };

  if (!res.ok) {
    throw new Error(json.error?.message || `GSC sitemaps list failed (HTTP ${res.status}).`);
  }

  return {
    siteUrl,
    sitemaps: json.sitemap || [],
  };
}

export async function submitGscSitemap(
  feedpath: string,
  siteUrlOverride?: string,
): Promise<{ ok: true; feedpath: string; siteUrl: string }> {
  const token = await getGscAccessToken();
  const siteUrl = (siteUrlOverride || "").trim() || getGscSiteUrl();
  const cleanFeed = feedpath.trim() || getDefaultSitemapUrl();

  const res = await fetch(
    `${GSC_WEBMASTERS_BASE}/sites/${encodeURIComponent(siteUrl)}/sitemaps/${encodeURIComponent(cleanFeed)}`,
    {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    },
  );

  if (!res.ok) {
    const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(json.error?.message || `GSC sitemap submit failed (HTTP ${res.status}).`);
  }

  return { ok: true, feedpath: cleanFeed, siteUrl };
}

export async function inspectGscUrl(inspectionUrl: string, siteUrlOverride?: string) {
  const token = await getGscAccessToken();
  const siteUrl = (siteUrlOverride || "").trim() || getGscSiteUrl();

  const res = await fetch(`${GSC_INSPECTION_BASE}/urlInspection/index:inspect`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      inspectionUrl: inspectionUrl.trim(),
      siteUrl,
      languageCode: "en-US",
    }),
    cache: "no-store",
  });

  const json = (await res.json().catch(() => ({}))) as {
    inspectionResult?: {
      inspectionResultLink?: string;
      indexStatusResult?: {
        verdict?: string;
        coverageState?: string;
        indexingState?: string;
        lastCrawlTime?: string;
        pageFetchState?: string;
        googleCanonical?: string;
        userCanonical?: string;
        crawledAs?: string;
        robotsTxtState?: string;
      };
    };
    error?: { message?: string };
  };

  if (!res.ok) {
    throw new Error(json.error?.message || `URL inspection failed (HTTP ${res.status}).`);
  }

  return {
    siteUrl,
    inspectionUrl: inspectionUrl.trim(),
    resultLink: json.inspectionResult?.inspectionResultLink || "",
    indexStatus: json.inspectionResult?.indexStatusResult || null,
  };
}

interface GscRow {
  keys?: string[];
  clicks?: number;
  impressions?: number;
  ctr?: number;
  position?: number;
}

async function queryGscDimension(
  token: string,
  siteUrl: string,
  startDate: string,
  endDate: string,
  dimensions: string[],
  rowLimit = 25,
): Promise<GscRow[]> {
  const res = await fetch(
    `${GSC_WEBMASTERS_BASE}/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        startDate,
        endDate,
        dimensions,
        rowLimit,
      }),
      cache: "no-store",
    },
  );
  const json = (await res.json().catch(() => ({}))) as {
    rows?: GscRow[];
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(json.error?.message || `Search Analytics query failed (HTTP ${res.status}).`);
  }
  return json.rows || [];
}

export async function queryGscSearchAnalytics(days = 28, siteUrlOverride?: string) {
  const token = await getGscAccessToken();
  const siteUrl = (siteUrlOverride || "").trim() || getGscSiteUrl();

  const end = new Date();
  end.setUTCDate(end.getUTCDate() - 1);
  const start = new Date(end.getTime() - (Math.max(7, Math.min(90, days)) - 1) * 86400 * 1000);
  const startDate = start.toISOString().slice(0, 10);
  const endDate = end.toISOString().slice(0, 10);

  const [dailyRows, queryRows, pageRows] = await Promise.all([
    queryGscDimension(token, siteUrl, startDate, endDate, ["date"], 90),
    queryGscDimension(token, siteUrl, startDate, endDate, ["query"], 20),
    queryGscDimension(token, siteUrl, startDate, endDate, ["page"], 20),
  ]);

  const daily = dailyRows.map((r) => ({
    date: r.keys?.[0] || "",
    clicks: Math.round(r.clicks || 0),
    impressions: Math.round(r.impressions || 0),
    ctr: Number(((r.ctr || 0) * 100).toFixed(2)),
    position: Number((r.position || 0).toFixed(1)),
  }));

  const totalClicks = daily.reduce((s, d) => s + d.clicks, 0);
  const totalImpressions = daily.reduce((s, d) => s + d.impressions, 0);
  const avgCtr = totalImpressions > 0 ? Number(((totalClicks / totalImpressions) * 100).toFixed(2)) : 0;
  const avgPosition =
    daily.length > 0
      ? Number((daily.reduce((s, d) => s + d.position, 0) / daily.length).toFixed(1))
      : 0;

  return {
    siteUrl,
    range: { startDate, endDate, days },
    summary: {
      clicks: totalClicks,
      impressions: totalImpressions,
      ctr: avgCtr,
      position: avgPosition,
    },
    daily,
    topQueries: queryRows.map((r) => ({
      query: r.keys?.[0] || "",
      clicks: Math.round(r.clicks || 0),
      impressions: Math.round(r.impressions || 0),
      ctr: Number(((r.ctr || 0) * 100).toFixed(2)),
      position: Number((r.position || 0).toFixed(1)),
    })),
    topPages: pageRows.map((r) => ({
      page: r.keys?.[0] || "",
      clicks: Math.round(r.clicks || 0),
      impressions: Math.round(r.impressions || 0),
      ctr: Number(((r.ctr || 0) * 100).toFixed(2)),
      position: Number((r.position || 0).toFixed(1)),
    })),
  };
}
