/**
 * YouTube Data API v3 OAuth 2.0 + Live Channel / Video / Playlist helper.
 * Reads credentials strictly from server environment variables (.env.local).
 */

export const YOUTUBE_OAUTH_STATE_COOKIE = "agent_yt_oauth_state";

const GOOGLE_AUTH_URI = "https://accounts.google.com/o/oauth2/auth";
const GOOGLE_TOKEN_URI = "https://oauth2.googleapis.com/token";
const YT_API_BASE = "https://www.googleapis.com/youtube/v3";

export const YOUTUBE_SCOPES = [
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.force-ssl",
];

export function getPublicOrigin(request: {
  headers: Headers;
  nextUrl: { origin: string };
}): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`;
  }

  const host = request.headers.get("host")?.trim();
  if (host && !host.startsWith("0.0.0.0")) {
    const isLocal = host.startsWith("localhost") || host.startsWith("127.0.0.1");
    return `${isLocal ? "http" : "https"}://${host}`;
  }

  return request.nextUrl.origin;
}

export function getYouTubeOAuthConfig(origin?: string) {
  const clientId = process.env.YOUTUBE_CLIENT_ID?.trim() || "";
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim() || "";
  const configuredRedirect = process.env.YOUTUBE_REDIRECT_URI?.trim() || "";
  const redirectUri =
    configuredRedirect ||
    (origin
      ? `${origin.replace(/\/$/, "")}/api/auth/youtube/callback`
      : "http://localhost:3000/api/auth/youtube/callback");

  return {
    configured: Boolean(clientId && clientSecret && redirectUri),
    clientId,
    clientSecret,
    redirectUri,
  };
}

export function buildYouTubeAuthUrl(state: string, origin?: string): string {
  const { clientId, redirectUri } = getYouTubeOAuthConfig(origin);
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: YOUTUBE_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `${GOOGLE_AUTH_URI}?${params.toString()}`;
}

export interface YouTubeTokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  token_type: string;
}

export async function exchangeYouTubeCode(
  code: string,
  origin?: string,
): Promise<YouTubeTokenResponse> {
  const { clientId, clientSecret, redirectUri } = getYouTubeOAuthConfig(origin);

  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });

  const res = await fetch(GOOGLE_TOKEN_URI, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Google token exchange failed (HTTP ${res.status}): ${errText.slice(0, 240)}`);
  }

  return (await res.json()) as YouTubeTokenResponse;
}

export async function refreshYouTubeAccessToken(refreshToken: string): Promise<YouTubeTokenResponse> {
  const { clientId, clientSecret } = getYouTubeOAuthConfig();

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });

  const res = await fetch(GOOGLE_TOKEN_URI, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Google token refresh failed (HTTP ${res.status}): ${errText.slice(0, 240)}`);
  }

  return (await res.json()) as YouTubeTokenResponse;
}

export interface YouTubeChannelSummary {
  channelId: string;
  title: string;
  handle: string;
  description: string;
  country?: string;
  defaultLanguage?: string;
  avatarUrl: string;
  bannerUrl: string;
  subscriberCount: number;
  videoCount: number;
  viewCount: number;
  uploadsPlaylistId: string;
}

export async function fetchMyYouTubeChannel(
  accessToken: string,
): Promise<YouTubeChannelSummary | null> {
  const url = `${YT_API_BASE}/channels?part=snippet,statistics,brandingSettings,contentDetails&mine=true`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`YouTube channel fetch failed (HTTP ${res.status}): ${errText.slice(0, 240)}`);
  }

  const data = (await res.json()) as {
    items?: Array<{
      id?: string;
      snippet?: {
        title?: string;
        customUrl?: string;
        description?: string;
        thumbnails?: {
          high?: { url?: string };
          medium?: { url?: string };
          default?: { url?: string };
        };
      };
      statistics?: {
        subscriberCount?: string;
        videoCount?: string;
        viewCount?: string;
      };
      brandingSettings?: {
        channel?: {
          description?: string;
          country?: string;
          defaultLanguage?: string;
        };
        image?: { bannerExternalUrl?: string };
      };
      contentDetails?: {
        relatedPlaylists?: { uploads?: string };
      };
    }>;
  };

  const first = data.items?.[0];
  if (!first?.id) return null;

  const avatarUrl =
    first.snippet?.thumbnails?.high?.url ||
    first.snippet?.thumbnails?.medium?.url ||
    first.snippet?.thumbnails?.default?.url ||
    "";

  // Append =w1707-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj style sizing if bare lh3 URL
  const rawBanner = first.brandingSettings?.image?.bannerExternalUrl || "";
  const bannerUrl = rawBanner
    ? rawBanner.includes("=")
      ? rawBanner
      : `${rawBanner}=w1707-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj`
    : "";

  return {
    channelId: first.id,
    title: first.snippet?.title || "YouTube Channel",
    handle: first.snippet?.customUrl || first.id,
    description: first.brandingSettings?.channel?.description ?? first.snippet?.description ?? "",
    country: first.brandingSettings?.channel?.country || "",
    defaultLanguage: first.brandingSettings?.channel?.defaultLanguage || "",
    avatarUrl,
    bannerUrl,
    subscriberCount: Number(first.statistics?.subscriberCount || 0),
    videoCount: Number(first.statistics?.videoCount || 0),
    viewCount: Number(first.statistics?.viewCount || 0),
    uploadsPlaylistId: first.contentDetails?.relatedPlaylists?.uploads || "",
  };
}

export function parseIso8601Duration(iso?: string): number {
  if (!iso) return 0;
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!match) return 0;
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  return h * 3600 + m * 60 + s;
}

export interface RealYouTubeVideo {
  id: string;
  title: string;
  description: string;
  categoryId: string;
  thumbnailUrl: string;
  publishedAt: string;
  durationSec: number;
  privacyStatus: string;
  madeForKids: boolean;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  tags: string[];
  url: string;
}

export async function fetchMyYouTubeVideos(
  accessToken: string,
  uploadsPlaylistId: string,
): Promise<RealYouTubeVideo[]> {
  if (!uploadsPlaylistId) return [];

  const listUrl = `${YT_API_BASE}/playlistItems?part=contentDetails&playlistId=${encodeURIComponent(
    uploadsPlaylistId,
  )}&maxResults=25`;

  const listRes = await fetch(listUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });

  if (!listRes.ok) {
    // 404 can happen on brand-new channels with 0 uploads
    if (listRes.status === 404) return [];
    const errText = await listRes.text().catch(() => "");
    throw new Error(`YouTube uploads fetch failed (HTTP ${listRes.status}): ${errText.slice(0, 200)}`);
  }

  const listJson = (await listRes.json()) as {
    items?: Array<{ contentDetails?: { videoId?: string } }>;
  };

  const videoIds = (listJson.items || [])
    .map((item) => item.contentDetails?.videoId)
    .filter((id): id is string => Boolean(id));

  if (videoIds.length === 0) return [];

  const detailsUrl = `${YT_API_BASE}/videos?part=snippet,contentDetails,status,statistics&id=${encodeURIComponent(
    videoIds.join(","),
  )}`;

  const detailsRes = await fetch(detailsUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });

  if (!detailsRes.ok) {
    const errText = await detailsRes.text().catch(() => "");
    throw new Error(`YouTube video details failed (HTTP ${detailsRes.status}): ${errText.slice(0, 200)}`);
  }

  const detailsJson = (await detailsRes.json()) as {
    items?: Array<{
      id: string;
      snippet?: {
        title?: string;
        description?: string;
        categoryId?: string;
        publishedAt?: string;
        tags?: string[];
        thumbnails?: {
          medium?: { url?: string };
          high?: { url?: string };
          default?: { url?: string };
        };
      };
      contentDetails?: { duration?: string };
      status?: { privacyStatus?: string; selfDeclaredMadeForKids?: boolean };
      statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
    }>;
  };

  return (detailsJson.items || []).map((v) => ({
    id: v.id,
    title: v.snippet?.title || "Untitled Video",
    description: v.snippet?.description || "",
    categoryId: v.snippet?.categoryId || "28",
    thumbnailUrl:
      v.snippet?.thumbnails?.medium?.url ||
      v.snippet?.thumbnails?.high?.url ||
      v.snippet?.thumbnails?.default?.url ||
      "",
    publishedAt: v.snippet?.publishedAt || "",
    durationSec: parseIso8601Duration(v.contentDetails?.duration),
    privacyStatus: v.status?.privacyStatus || "private",
    madeForKids: Boolean(v.status?.selfDeclaredMadeForKids),
    viewCount: Number(v.statistics?.viewCount || 0),
    likeCount: Number(v.statistics?.likeCount || 0),
    commentCount: Number(v.statistics?.commentCount || 0),
    tags: v.snippet?.tags || [],
    url: `https://www.youtube.com/watch?v=${v.id}`,
  }));
}

export interface RealYouTubePlaylist {
  id: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  privacyStatus: string;
  itemCount: number;
  publishedAt: string;
  url: string;
}

export async function fetchMyYouTubePlaylists(
  accessToken: string,
): Promise<RealYouTubePlaylist[]> {
  const url = `${YT_API_BASE}/playlists?part=snippet,status,contentDetails&mine=true&maxResults=25`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });

  if (!res.ok) {
    if (res.status === 404) return [];
    const errText = await res.text().catch(() => "");
    throw new Error(`YouTube playlists fetch failed (HTTP ${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    items?: Array<{
      id: string;
      snippet?: {
        title?: string;
        description?: string;
        publishedAt?: string;
        thumbnails?: {
          medium?: { url?: string };
          default?: { url?: string };
        };
      };
      status?: { privacyStatus?: string };
      contentDetails?: { itemCount?: number };
    }>;
  };

  return (data.items || []).map((p) => ({
    id: p.id,
    title: p.snippet?.title || "Untitled Playlist",
    description: p.snippet?.description || "",
    thumbnailUrl: p.snippet?.thumbnails?.medium?.url || p.snippet?.thumbnails?.default?.url || "",
    privacyStatus: p.status?.privacyStatus || "private",
    itemCount: p.contentDetails?.itemCount ?? 0,
    publishedAt: p.snippet?.publishedAt || "",
    url: `https://www.youtube.com/playlist?list=${p.id}`,
  }));
}
