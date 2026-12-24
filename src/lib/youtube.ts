import { getAppUrl } from "@/lib/app-url";

/**
 * YouTube Data API v3 OAuth 2.0 + Live Channel / Video / Playlist helper.
 * Reads credentials strictly from server environment variables (.env.local).
 */

export const YOUTUBE_OAUTH_STATE_COOKIE = "agent_yt_oauth_state";

const GOOGLE_AUTH_URI = "https://accounts.google.com/o/oauth2/auth";
const GOOGLE_TOKEN_URI = "https://oauth2.googleapis.com/token";
const YT_API_BASE = "https://www.googleapis.com/youtube/v3";
const YT_ANALYTICS_BASE = "https://youtubeanalytics.googleapis.com/v2/reports";

export const YOUTUBE_SCOPES = [
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.force-ssl",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
];

export function getPublicOrigin(request: {
  headers: Headers;
  nextUrl: { origin: string };
}): string {
  return getAppUrl(request);
}

export function getYouTubeOAuthConfig(origin?: string) {
  const clientId = process.env.YOUTUBE_CLIENT_ID?.trim() || "";
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim() || "";
  const configuredRedirect = process.env.YOUTUBE_REDIRECT_URI?.trim() || "";
  const resolvedOrigin = origin?.trim() || getAppUrl();
  const redirectUri =
    configuredRedirect ||
    (resolvedOrigin
      ? `${resolvedOrigin.replace(/\/$/, "")}/api/auth/youtube/callback`
      : "/api/auth/youtube/callback");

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
    prompt: "select_account consent",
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
  publishAt?: string;
  durationSec: number;
  privacyStatus: string;
  madeForKids: boolean;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  tags: string[];
  url: string;
  channelTitle?: string;
  channelHandle?: string;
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
      status?: {
        privacyStatus?: string;
        publishAt?: string;
        selfDeclaredMadeForKids?: boolean;
      };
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
    publishAt: v.status?.publishAt || "",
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

export interface YouTubePerVideoAnalytics {
  views: number | null;
  estimatedMinutesWatched: number | null;
  averageViewDurationSec: number | null;
  averageViewPercentage: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  subscribersGained: number | null;
  impressions: number | null;
  ctr: number | null;
}

export interface YouTubeDailyTrendPoint {
  date: string;
  views: number;
  watchTimeMin: number;
  subsGained: number;
}

export interface YouTubeTrafficSource {
  source: string;
  label: string;
  views: number;
  watchTimeMin: number;
  sharePct: number;
}

export interface YouTubeAnalyticsBundle {
  available: boolean;
  scopeMissing: boolean;
  rangeDays: number;
  totals: {
    views: number | null;
    estimatedMinutesWatched: number | null;
    averageViewDurationSec: number | null;
    averageViewPercentage: number | null;
    likes: number | null;
    comments: number | null;
    shares: number | null;
    subscribersGained: number | null;
    subscribersLost: number | null;
    impressions: number | null;
    ctr: number | null;
  };
  dailyTrend: YouTubeDailyTrendPoint[];
  trafficSources: YouTubeTrafficSource[];
  perVideo: Record<string, YouTubePerVideoAnalytics>;
  note?: string | null;
}

export function createEmptyYouTubeAnalytics(
  options: { scopeMissing?: boolean; note?: string | null } = {},
): YouTubeAnalyticsBundle {
  return {
    available: false,
    scopeMissing: Boolean(options.scopeMissing),
    rangeDays: 28,
    totals: {
      views: null,
      estimatedMinutesWatched: null,
      averageViewDurationSec: null,
      averageViewPercentage: null,
      likes: null,
      comments: null,
      shares: null,
      subscribersGained: null,
      subscribersLost: null,
      impressions: null,
      ctr: null,
    },
    dailyTrend: [],
    trafficSources: [],
    perVideo: {},
    note: options.note ?? null,
  };
}

const TRAFFIC_SOURCE_LABELS: Record<string, string> = {
  SHORTS: "Shorts Feed",
  SUBSCRIBER: "Browse Features",
  RELATED_VIDEO: "Suggested Videos",
  YT_SEARCH: "YouTube Search",
  EXT_URL: "External",
  YT_CHANNEL: "Channel Pages",
  PLAYLIST: "Playlists",
  NO_LINK_OTHER: "Direct / Unknown",
  NOTIFICATION: "Notifications",
  YT_OTHER_PAGE: "Other YouTube Features",
  END_SCREEN: "End Screens",
  ADVERTISING: "YouTube Ads",
};

function formatYmd(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

async function queryAnalyticsReport(
  accessToken: string,
  params: Record<string, string>,
): Promise<{
  ok: boolean;
  status: number;
  rows: Array<Array<string | number>>;
  errorMessage?: string;
}> {
  const qs = new URLSearchParams({
    ids: "channel==MINE",
    ...params,
  });

  const res = await fetch(`${YT_ANALYTICS_BASE}?${qs.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return {
      ok: false,
      status: res.status,
      rows: [],
      errorMessage: errText.slice(0, 220),
    };
  }

  const json = (await res.json().catch(() => ({}))) as {
    rows?: Array<Array<string | number>>;
  };

  return {
    ok: true,
    status: res.status,
    rows: Array.isArray(json.rows) ? json.rows : [],
  };
}

export async function fetchYouTubeAnalytics(
  accessToken: string,
  videoIds: string[],
  rangeDays = 28,
): Promise<YouTubeAnalyticsBundle> {
  const end = new Date();
  const start = new Date(end.getTime() - rangeDays * 24 * 60 * 60 * 1000);
  const startDate = formatYmd(start);
  const endDate = formatYmd(end);

  try {
    // 1. Daily channel trend + totals
    const dailyRes = await queryAnalyticsReport(accessToken, {
      startDate,
      endDate,
      dimensions: "day",
      metrics:
        "views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,comments,shares,subscribersGained,subscribersLost",
      sort: "day",
    });

    if (!dailyRes.ok) {
      const isScopeIssue =
        dailyRes.status === 401 ||
        dailyRes.status === 403 ||
        /insufficient|scope|forbidden|permission/i.test(dailyRes.errorMessage || "");
      return createEmptyYouTubeAnalytics({
        scopeMissing: isScopeIssue,
        note: isScopeIssue
          ? "Reconnect channel to grant YouTube Analytics (yt-analytics.readonly) for Watch Time, Retention, Impressions, CTR & Traffic Sources."
          : "YouTube Analytics metrics are still processing.",
      });
    }

    const dailyTrend: YouTubeDailyTrendPoint[] = [];
    let totalViews = 0;
    let totalWatchMin = 0;
    let weightedAvdNum = 0;
    let weightedAvpNum = 0;
    let totalLikes = 0;
    let totalComments = 0;
    let totalShares = 0;
    let totalSubsGained = 0;
    let totalSubsLost = 0;

    for (const row of dailyRes.rows) {
      const date = String(row[0] || "");
      const views = Number(row[1] || 0);
      const watchMin = Number(row[2] || 0);
      const avd = Number(row[3] || 0);
      const avp = Number(row[4] || 0);
      const likes = Number(row[5] || 0);
      const comments = Number(row[6] || 0);
      const shares = Number(row[7] || 0);
      const subsGained = Number(row[8] || 0);
      const subsLost = Number(row[9] || 0);

      dailyTrend.push({
        date,
        views,
        watchTimeMin: Math.round(watchMin * 10) / 10,
        subsGained,
      });

      totalViews += views;
      totalWatchMin += watchMin;
      weightedAvdNum += avd * Math.max(views, 1);
      weightedAvpNum += avp * Math.max(views, 1);
      totalLikes += likes;
      totalComments += comments;
      totalShares += shares;
      totalSubsGained += subsGained;
      totalSubsLost += subsLost;
    }

    const weightDenom = dailyRes.rows.reduce(
      (sum, row) => sum + Math.max(Number(row[1] || 0), 1),
      0,
    );

    // 2. Traffic sources + 3. Per-video metrics in parallel
    const cleanVideoIds = videoIds.filter(Boolean).slice(0, 25);
    const [trafficRes, perVideoRes, channelImpRes, perVideoImpRes] = await Promise.all([
      queryAnalyticsReport(accessToken, {
        startDate,
        endDate,
        dimensions: "insightTrafficSourceType",
        metrics: "views,estimatedMinutesWatched",
        sort: "-views",
        maxResults: "10",
      }),
      cleanVideoIds.length > 0
        ? queryAnalyticsReport(accessToken, {
            startDate: "2020-01-01",
            endDate,
            dimensions: "video",
            filters: `video==${cleanVideoIds.join(",")}`,
            metrics:
              "views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,comments,shares,subscribersGained",
            maxResults: "25",
          })
        : Promise.resolve({ ok: true, status: 200, rows: [] }),
      // Optional Thumbnail Impressions & CTR (gracefully null if YouTube does not expose on this channel/endpoint)
      queryAnalyticsReport(accessToken, {
        startDate,
        endDate,
        metrics: "videoThumbnailImpressions,videoThumbnailImpressionsClickRate",
      }).catch(() => ({ ok: false, status: 400, rows: [] })),
      cleanVideoIds.length > 0
        ? queryAnalyticsReport(accessToken, {
            startDate: "2020-01-01",
            endDate,
            dimensions: "video",
            filters: `video==${cleanVideoIds.join(",")}`,
            metrics: "videoThumbnailImpressions,videoThumbnailImpressionsClickRate",
            maxResults: "25",
          }).catch(() => ({ ok: false, status: 400, rows: [] }))
        : Promise.resolve({ ok: false, status: 200, rows: [] }),
    ]);

    const rawTraffic = trafficRes.ok
      ? trafficRes.rows.map((r) => ({
          source: String(r[0] || "OTHER"),
          views: Number(r[1] || 0),
          watchTimeMin: Math.round(Number(r[2] || 0) * 10) / 10,
        }))
      : [];
    const trafficTotalViews = rawTraffic.reduce((acc, t) => acc + t.views, 0);
    const trafficSources: YouTubeTrafficSource[] = rawTraffic.map((t) => ({
      source: t.source,
      label:
        TRAFFIC_SOURCE_LABELS[t.source] ||
        t.source
          .toLowerCase()
          .replace(/_/g, " ")
          .replace(/\b\w/g, (ch) => ch.toUpperCase()),
      views: t.views,
      watchTimeMin: t.watchTimeMin,
      sharePct:
        trafficTotalViews > 0 ? Number(((t.views / trafficTotalViews) * 100).toFixed(1)) : 0,
    }));

    const perVideo: Record<string, YouTubePerVideoAnalytics> = {};
    if (perVideoRes.ok) {
      for (const r of perVideoRes.rows) {
        const vid = String(r[0] || "");
        if (!vid) continue;
        perVideo[vid] = {
          views: Number(r[1] || 0),
          estimatedMinutesWatched: Math.round(Number(r[2] || 0) * 10) / 10,
          averageViewDurationSec: Math.round(Number(r[3] || 0)),
          averageViewPercentage: Number(Number(r[4] || 0).toFixed(1)),
          likes: Number(r[5] || 0),
          comments: Number(r[6] || 0),
          shares: Number(r[7] || 0),
          subscribersGained: Number(r[8] || 0),
          impressions: null,
          ctr: null,
        };
      }
    }

    if (perVideoImpRes.ok) {
      for (const r of perVideoImpRes.rows) {
        const vid = String(r[0] || "");
        if (!vid) continue;
        const imp = Number(r[1] || 0);
        const rawCtr = Number(r[2] || 0);
        // YouTube returns CTR as either 0..1 ratio or 0..100 percentage depending on endpoint version
        const ctrPct = rawCtr > 0 && rawCtr <= 1 ? Number((rawCtr * 100).toFixed(2)) : Number(rawCtr.toFixed(2));
        if (!perVideo[vid]) {
          perVideo[vid] = {
            views: null,
            estimatedMinutesWatched: null,
            averageViewDurationSec: null,
            averageViewPercentage: null,
            likes: null,
            comments: null,
            shares: null,
            subscribersGained: null,
            impressions: imp,
            ctr: ctrPct,
          };
        } else {
          perVideo[vid].impressions = imp;
          perVideo[vid].ctr = ctrPct;
        }
      }
    }

    let channelImpressions: number | null = null;
    let channelCtr: number | null = null;
    if (channelImpRes.ok && channelImpRes.rows.length > 0) {
      const row = channelImpRes.rows[0];
      channelImpressions = Number(row[0] || 0);
      const rawCtr = Number(row[1] || 0);
      channelCtr =
        rawCtr > 0 && rawCtr <= 1 ? Number((rawCtr * 100).toFixed(2)) : Number(rawCtr.toFixed(2));
    }

    return {
      available: true,
      scopeMissing: false,
      rangeDays,
      totals: {
        views: totalViews,
        estimatedMinutesWatched: Math.round(totalWatchMin * 10) / 10,
        averageViewDurationSec: weightDenom > 0 ? Math.round(weightedAvdNum / weightDenom) : null,
        averageViewPercentage:
          weightDenom > 0 ? Number((weightedAvpNum / weightDenom).toFixed(1)) : null,
        likes: totalLikes,
        comments: totalComments,
        shares: totalShares,
        subscribersGained: totalSubsGained,
        subscribersLost: totalSubsLost,
        impressions: channelImpressions,
        ctr: channelCtr,
      },
      dailyTrend,
      trafficSources,
      perVideo,
      note:
        channelImpressions === null
          ? "Impressions & CTR are processing or available via YouTube Studio / Reporting API."
          : null,
    };
  } catch {
    return createEmptyYouTubeAnalytics({
      note: "YouTube Analytics data is currently unavailable or processing.",
    });
  }
}

export function mergeYouTubeAnalytics(bundles: YouTubeAnalyticsBundle[]): YouTubeAnalyticsBundle {
  const valid = bundles.filter((b) => b.available);
  if (valid.length === 0) {
    const anyScopeMissing = bundles.some((b) => b.scopeMissing);
    return createEmptyYouTubeAnalytics({
      scopeMissing: anyScopeMissing,
      note: bundles.find((b) => b.note)?.note ?? null,
    });
  }

  const dailyMap = new Map<string, YouTubeDailyTrendPoint>();
  const trafficMap = new Map<string, { label: string; views: number; watchTimeMin: number }>();
  const perVideo: Record<string, YouTubePerVideoAnalytics> = {};

  let views = 0;
  let watchMin = 0;
  let likes = 0;
  let comments = 0;
  let shares = 0;
  let subsGained = 0;
  let subsLost = 0;
  let avdWeighted = 0;
  let avpWeighted = 0;
  let weightSum = 0;
  let impressionsSum = 0;
  let hasImpressions = false;
  let ctrWeighted = 0;
  let ctrWeight = 0;

  for (const b of valid) {
    const bv = b.totals.views ?? 0;
    views += bv;
    watchMin += b.totals.estimatedMinutesWatched ?? 0;
    likes += b.totals.likes ?? 0;
    comments += b.totals.comments ?? 0;
    shares += b.totals.shares ?? 0;
    subsGained += b.totals.subscribersGained ?? 0;
    subsLost += b.totals.subscribersLost ?? 0;
    if (b.totals.averageViewDurationSec !== null) {
      avdWeighted += b.totals.averageViewDurationSec * Math.max(bv, 1);
      weightSum += Math.max(bv, 1);
    }
    if (b.totals.averageViewPercentage !== null) {
      avpWeighted += b.totals.averageViewPercentage * Math.max(bv, 1);
    }
    if (b.totals.impressions !== null) {
      hasImpressions = true;
      impressionsSum += b.totals.impressions;
      if (b.totals.ctr !== null) {
        ctrWeighted += b.totals.ctr * Math.max(b.totals.impressions, 1);
        ctrWeight += Math.max(b.totals.impressions, 1);
      }
    }

    for (const pt of b.dailyTrend) {
      const prev = dailyMap.get(pt.date);
      if (prev) {
        prev.views += pt.views;
        prev.watchTimeMin = Math.round((prev.watchTimeMin + pt.watchTimeMin) * 10) / 10;
        prev.subsGained += pt.subsGained;
      } else {
        dailyMap.set(pt.date, { ...pt });
      }
    }

    for (const ts of b.trafficSources) {
      const prev = trafficMap.get(ts.source);
      if (prev) {
        prev.views += ts.views;
        prev.watchTimeMin = Math.round((prev.watchTimeMin + ts.watchTimeMin) * 10) / 10;
      } else {
        trafficMap.set(ts.source, {
          label: ts.label,
          views: ts.views,
          watchTimeMin: ts.watchTimeMin,
        });
      }
    }

    Object.assign(perVideo, b.perVideo);
  }

  const dailyTrend = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));
  const trafficRaw = Array.from(trafficMap.entries())
    .map(([source, v]) => ({ source, ...v }))
    .sort((a, b) => b.views - a.views);
  const tViews = trafficRaw.reduce((s, r) => s + r.views, 0);
  const trafficSources: YouTubeTrafficSource[] = trafficRaw.map((t) => ({
    ...t,
    sharePct: tViews > 0 ? Number(((t.views / tViews) * 100).toFixed(1)) : 0,
  }));

  return {
    available: true,
    scopeMissing: bundles.some((b) => b.scopeMissing),
    rangeDays: 28,
    totals: {
      views,
      estimatedMinutesWatched: Math.round(watchMin * 10) / 10,
      averageViewDurationSec: weightSum > 0 ? Math.round(avdWeighted / weightSum) : null,
      averageViewPercentage: weightSum > 0 ? Number((avpWeighted / weightSum).toFixed(1)) : null,
      likes,
      comments,
      shares,
      subscribersGained: subsGained,
      subscribersLost: subsLost,
      impressions: hasImpressions ? impressionsSum : null,
      ctr: ctrWeight > 0 ? Number((ctrWeighted / ctrWeight).toFixed(2)) : null,
    },
    dailyTrend,
    trafficSources,
    perVideo,
    note: !hasImpressions
      ? "Impressions & CTR are processing or available via YouTube Studio."
      : null,
  };
}
