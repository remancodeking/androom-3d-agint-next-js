import { getAppUrl } from "@/lib/app-url";
import { getServerEnv } from "@/lib/env";

/**
 * Facebook / Meta Graph API helper (Facebook Pages ONLY — not personal profiles).
 * Reads credentials strictly from server environment variables (.env.local).
 * Fetches live Page profiles, previously uploaded Videos, Reels (9:16), Scheduled Posts, and Analytics.
 */

export const FACEBOOK_OAUTH_STATE_COOKIE = "agent_fb_oauth_state";

const FB_GRAPH_BASE = "https://graph.facebook.com/v21.0";
const FB_OAUTH_DIALOG = "https://www.facebook.com/v21.0/dialog/oauth";

export const FACEBOOK_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_read_user_content",
  "pages_manage_posts",
  "read_insights",
];

export function getFacebookConfig(origin?: string) {
  const appId = getServerEnv("FACEBOOK_APP_ID");
  const appSecret = getServerEnv("FACEBOOK_APP_SECRET");
  const pageId = getServerEnv("FACEBOOK_PAGE_ID");
  const pageAccessToken = getServerEnv("FACEBOOK_PAGE_ACCESS_TOKEN");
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
    auth_type: "rerequest",
  });
  return `${FB_OAUTH_DIALOG}?${params.toString()}`;
}

export interface FacebookPageProfile {
  pageId: string;
  name: string;
  handle: string;
  about: string;
  link: string;
  avatarUrl: string;
  bannerUrl: string;
  followersCount: number;
  fanCount: number;
}

export interface FacebookConnectedPage extends FacebookPageProfile {
  pageAccessToken: string;
  expiresIn: number;
}

export interface RealFacebookVideo {
  id: string;
  pageId: string;
  pageName?: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  permalinkUrl: string;
  durationSec: number;
  aspectRatio: "9:16" | "16:9";
  isReel: boolean;
  status: "published" | "scheduled" | "processing" | "draft";
  publishedAt: string;
  scheduledFor: string | null;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  shareCount: number;
  source: "facebook_live";
}

export interface FacebookCommentItem {
  id: string;
  authorName: string;
  authorAvatar: string;
  text: string;
  likeCount: number;
  replyCount: number;
  publishedAt: string;
  replies: Array<{
    id: string;
    authorName: string;
    authorAvatar: string;
    text: string;
    likeCount: number;
    publishedAt: string;
  }>;
}

export interface FacebookPageInsightsSummary {
  pageImpressions28d: number | null;
  pageVideoViews28d: number | null;
  pagePostEngagements28d: number | null;
  pageFollows28d?: number | null;
}

export async function verifyFacebookPageToken(
  pageId: string,
  pageAccessToken: string,
): Promise<FacebookPageProfile> {
  const fields =
    "id,name,username,about,link,followers_count,fan_count,picture.type(large),cover{source}";
  const url = `${FB_GRAPH_BASE}/${encodeURIComponent(pageId)}?fields=${encodeURIComponent(
    fields,
  )}&access_token=${encodeURIComponent(pageAccessToken)}`;

  const res = await fetch(url, { cache: "no-store" });
  const json = (await res.json().catch(() => ({}))) as {
    id?: string;
    name?: string;
    username?: string;
    about?: string;
    link?: string;
    followers_count?: number;
    fan_count?: number;
    picture?: { data?: { url?: string } };
    cover?: { source?: string };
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
    about: json.about || "",
    link: json.link || `https://www.facebook.com/${json.username || json.id}`,
    avatarUrl: json.picture?.data?.url || "",
    bannerUrl: json.cover?.source || "",
    followersCount: Number(json.followers_count ?? json.fan_count ?? 0),
    fanCount: Number(json.fan_count ?? json.followers_count ?? 0),
  };
}

export async function exchangeFacebookCode(
  code: string,
  origin?: string,
): Promise<{ pages: FacebookConnectedPage[] }> {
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

  // Exchange for a long-lived user token when possible so Page tokens don't expire in 1 hour
  let userToken = tokenJson.access_token;
  let expiresIn = tokenJson.expires_in || 5184000;
  try {
    const llParams = new URLSearchParams({
      grant_type: "fb_exchange_token",
      client_id: appId,
      client_secret: appSecret,
      fb_exchange_token: userToken,
    });
    const llRes = await fetch(`${FB_GRAPH_BASE}/oauth/access_token?${llParams.toString()}`, {
      cache: "no-store",
    });
    const llJson = (await llRes.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
    };
    if (llRes.ok && llJson.access_token) {
      userToken = llJson.access_token;
      expiresIn = llJson.expires_in || 5184000;
    }
  } catch {
    // Keep short-lived token if long-lived exchange isn't available
  }

  // Fetch ALL managed Facebook Pages the user granted access to
  const pageFields =
    "id,name,username,about,link,access_token,followers_count,fan_count,picture.type(large),cover{source}";
  const pagesRes = await fetch(
    `${FB_GRAPH_BASE}/me/accounts?fields=${encodeURIComponent(
      pageFields,
    )}&limit=50&access_token=${encodeURIComponent(userToken)}`,
    { cache: "no-store" },
  );
  const pagesJson = (await pagesRes.json().catch(() => ({}))) as {
    data?: Array<{
      id: string;
      name: string;
      username?: string;
      about?: string;
      link?: string;
      access_token: string;
      followers_count?: number;
      fan_count?: number;
      picture?: { data?: { url?: string } };
      cover?: { source?: string };
    }>;
    error?: { message?: string };
  };

  if (!pagesRes.ok) {
    throw new Error(
      pagesJson.error?.message || `Failed to list managed Facebook Pages (HTTP ${pagesRes.status}).`,
    );
  }

  const rawPages = pagesJson.data ?? [];
  if (rawPages.length === 0) {
    throw new Error(
      "No Facebook Pages were returned for this account. Meta Graph API requires a Facebook Page.",
    );
  }

  const pages: FacebookConnectedPage[] = rawPages
    .filter((p) => Boolean(p.id && p.access_token))
    .map((p) => ({
      pageId: p.id,
      name: p.name || "Facebook Page",
      handle: p.username ? `fb.com/${p.username}` : `Page ID: ${p.id}`,
      about: p.about || "",
      link: p.link || `https://www.facebook.com/${p.username || p.id}`,
      avatarUrl: p.picture?.data?.url || "",
      bannerUrl: p.cover?.source || "",
      followersCount: Number(p.followers_count ?? p.fan_count ?? 0),
      fanCount: Number(p.fan_count ?? p.followers_count ?? 0),
      pageAccessToken: p.access_token,
      expiresIn,
    }));

  return { pages };
}

interface RawGraphVideoNode {
  id?: string;
  title?: string;
  description?: string;
  length?: number;
  created_time?: string;
  updated_time?: string;
  permalink_url?: string;
  picture?: string;
  published?: boolean;
  scheduled_publish_time?: number | string;
  views?: number;
  status?: { video_status?: string };
  format?: Array<{ width?: number; height?: number; picture?: string }>;
  thumbnails?: { data?: Array<{ uri?: string; is_preferred?: boolean; width?: number; height?: number }> };
  likes?: { summary?: { total_count?: number } };
  comments?: { summary?: { total_count?: number } };
  shares?: { count?: number };
  video_insights?: { data?: Array<{ name?: string; values?: Array<{ value?: number }> }> };
}

function normalizeGraphVideo(
  raw: RawGraphVideoNode,
  pageId: string,
  pageName: string | undefined,
  forceReel: boolean,
): RealFacebookVideo | null {
  if (!raw.id) return null;

  // Pick sharpest available thumbnail
  const preferredThumb =
    raw.thumbnails?.data?.find((t) => t.is_preferred)?.uri ||
    raw.thumbnails?.data?.[0]?.uri ||
    raw.format?.[raw.format.length - 1]?.picture ||
    raw.picture ||
    "";

  // Infer aspect ratio from highest-resolution format or Reel endpoint
  const bestFmt = raw.format?.[raw.format.length - 1];
  const isVertical =
    forceReel ||
    Boolean(bestFmt?.width && bestFmt?.height && bestFmt.height > bestFmt.width) ||
    (raw.permalink_url || "").includes("/reel/");

  const desc = (raw.description || "").trim();
  const firstLine = desc.split(/\r?\n/)[0]?.trim() || "";
  const title = (raw.title || "").trim() || firstLine || (isVertical ? "Facebook Reel" : "Facebook Video");

  // Resolve view count from `views` or `video_insights`
  let viewCount = Number(raw.views ?? 0);
  if (!viewCount && raw.video_insights?.data?.length) {
    const viewsMetric = raw.video_insights.data.find(
      (m) => m.name === "total_video_views" || m.name === "blue_reels_play_count",
    );
    const val = viewsMetric?.values?.[0]?.value;
    if (typeof val === "number") viewCount = val;
  }

  let scheduledFor: string | null = null;
  if (raw.scheduled_publish_time) {
    const num = Number(raw.scheduled_publish_time);
    const d = Number.isFinite(num)
      ? new Date(num > 1e12 ? num : num * 1000)
      : new Date(String(raw.scheduled_publish_time));
    if (!Number.isNaN(d.getTime())) {
      scheduledFor = d.toISOString();
    }
  }

  const rawVideoStatus = (raw.status?.video_status || "").toLowerCase();
  let status: RealFacebookVideo["status"] = "published";
  if (scheduledFor && raw.published === false) {
    status = "scheduled";
  } else if (rawVideoStatus === "processing" || rawVideoStatus === "encoding") {
    status = "processing";
  } else if (raw.published === false) {
    status = "draft";
  }

  const permalink = raw.permalink_url
    ? raw.permalink_url.startsWith("http")
      ? raw.permalink_url
      : `https://www.facebook.com${raw.permalink_url}`
    : isVertical
      ? `https://www.facebook.com/reel/${raw.id}`
      : `https://www.facebook.com/${pageId}/videos/${raw.id}`;

  return {
    id: raw.id,
    pageId,
    pageName,
    title,
    description: desc,
    thumbnailUrl: preferredThumb,
    permalinkUrl: permalink,
    durationSec: Math.round(Number(raw.length ?? 0)),
    aspectRatio: isVertical ? "9:16" : "16:9",
    isReel: isVertical,
    status,
    publishedAt: raw.created_time || raw.updated_time || new Date().toISOString(),
    scheduledFor,
    viewCount,
    likeCount: Number(raw.likes?.summary?.total_count ?? 0),
    commentCount: Number(raw.comments?.summary?.total_count ?? 0),
    shareCount: Number(raw.shares?.count ?? 0),
    source: "facebook_live",
  };
}

async function fetchEdgeVideos(
  edgeUrl: string,
  fieldsList: string[],
  maxPages = 5,
): Promise<{ nodes: RawGraphVideoNode[]; error: string | null; tokenExpired: boolean }> {
  let lastError: string | null = null;
  let tokenExpired = false;

  for (const fields of fieldsList) {
    let nextUrl: string | null = `${edgeUrl}&fields=${encodeURIComponent(fields)}`;
    const collected: RawGraphVideoNode[] = [];
    let page = 0;
    let fieldSucceeded = false;

    while (nextUrl && page < maxPages) {
      const res = await fetch(nextUrl, { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as {
        data?: RawGraphVideoNode[];
        paging?: { next?: string };
        error?: { message?: string; code?: number };
      };
      if (res.ok && Array.isArray(json.data)) {
        fieldSucceeded = true;
        collected.push(...json.data);
        nextUrl = json.paging?.next || null;
        page += 1;
        continue;
      }

      lastError = json.error?.message || `Meta Graph API HTTP ${res.status}`;
      if (json.error?.code === 190) {
        tokenExpired = true;
        return { nodes: collected, error: lastError, tokenExpired: true };
      }
      // If page 1 failed for this field set, try next simpler field set; if page 2+ failed, keep what we have
      break;
    }

    if (fieldSucceeded) {
      return { nodes: collected, error: null, tokenExpired: false };
    }
  }
  return { nodes: [], error: lastError, tokenExpired };
}

/**
 * Fetches ALL live Facebook Page Videos AND Page Reels (paginated across pages)
 * along with thumbnails, duration, views, likes, comments, shares, and scheduled status.
 */
export async function fetchFacebookPageVideos(
  pageId: string,
  pageAccessToken: string,
  pageName?: string,
  limit = 50,
): Promise<{
  videos: RealFacebookVideo[];
  apiError: string | null;
  warnings: string[];
  tokenExpired: boolean;
}> {
  const tokenParam = `limit=${limit}&access_token=${encodeURIComponent(pageAccessToken)}`;

  // Try rich fields first (including views, insights, likes, comments, shares, thumbnails), gracefully fall back if restricted
  const videoFields = [
    "id,title,description,length,created_time,permalink_url,picture,published,scheduled_publish_time,views,status,format,thumbnails{uri,is_preferred},likes.summary(true).limit(0),comments.summary(true).limit(0),shares,video_insights.metric(total_video_views)",
    "id,title,description,length,created_time,permalink_url,picture,published,scheduled_publish_time,views,status,format,thumbnails{uri,is_preferred},likes.summary(true).limit(0),comments.summary(true).limit(0),video_insights.metric(total_video_views)",
    "id,title,description,length,created_time,permalink_url,picture,published,scheduled_publish_time,views,status,format,thumbnails{uri,is_preferred},likes.summary(true).limit(0),comments.summary(true).limit(0)",
    "id,title,description,length,created_time,permalink_url,picture,published,status,thumbnails{uri,is_preferred}",
  ];

  const reelFields = [
    "id,description,length,created_time,permalink_url,picture,published,views,status,thumbnails{uri,is_preferred},likes.summary(true).limit(0),comments.summary(true).limit(0),shares,video_insights.metric(blue_reels_play_count)",
    "id,description,length,created_time,permalink_url,picture,published,views,status,thumbnails{uri,is_preferred},likes.summary(true).limit(0),comments.summary(true).limit(0),video_insights.metric(blue_reels_play_count)",
    "id,description,length,created_time,permalink_url,picture,published,views,status,thumbnails{uri,is_preferred},likes.summary(true).limit(0),comments.summary(true).limit(0)",
    "id,description,length,created_time,permalink_url,picture,status,thumbnails{uri,is_preferred}",
  ];

  const [standardRes, reelsRes] = await Promise.all([
    fetchEdgeVideos(`${FB_GRAPH_BASE}/${encodeURIComponent(pageId)}/videos?${tokenParam}`, videoFields),
    fetchEdgeVideos(`${FB_GRAPH_BASE}/${encodeURIComponent(pageId)}/video_reels?${tokenParam}`, reelFields),
  ]);

  const byId = new Map<string, RealFacebookVideo>();

  for (const raw of standardRes.nodes) {
    const norm = normalizeGraphVideo(raw, pageId, pageName, false);
    if (norm) byId.set(norm.id, norm);
  }

  for (const raw of reelsRes.nodes) {
    const norm = normalizeGraphVideo(raw, pageId, pageName, true);
    if (!norm) continue;
    const existing = byId.get(norm.id);
    if (existing) {
      byId.set(norm.id, {
        ...existing,
        isReel: true,
        aspectRatio: "9:16",
        thumbnailUrl: norm.thumbnailUrl || existing.thumbnailUrl,
        viewCount: Math.max(existing.viewCount, norm.viewCount),
        likeCount: Math.max(existing.likeCount, norm.likeCount),
        commentCount: Math.max(existing.commentCount, norm.commentCount),
        shareCount: Math.max(existing.shareCount, norm.shareCount),
      });
    } else {
      byId.set(norm.id, norm);
    }
  }

  const videos = Array.from(byId.values()).sort(
    (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
  );

  const warnings: string[] = [];
  if (standardRes.error && !reelsRes.error) {
    warnings.push(`Standard Videos edge note: ${standardRes.error}`);
  }
  if (reelsRes.error && !standardRes.error) {
    warnings.push(`Reels edge note: ${reelsRes.error}`);
  }

  const tokenExpired = standardRes.tokenExpired || reelsRes.tokenExpired;
  const apiError =
    tokenExpired
      ? standardRes.error || reelsRes.error || "Facebook Page access token expired."
      : videos.length === 0 && standardRes.error && reelsRes.error
        ? standardRes.error
        : null;

  return { videos, apiError, warnings, tokenExpired };
}

/**
 * Fetches live comments + inline replies for a Facebook video or Reel.
 */
export async function fetchFacebookVideoComments(
  videoId: string,
  pageAccessToken: string,
  afterCursor?: string,
): Promise<{
  comments: FacebookCommentItem[];
  nextCursor: string | null;
  error: string | null;
}> {
  const fields =
    "id,message,created_time,like_count,comment_count,from{id,name,picture.type(small)},comments.limit(5){id,message,created_time,like_count,from{id,name,picture.type(small)}}";
  const qs = new URLSearchParams({
    fields,
    limit: "50",
    order: "reverse_chronological",
    access_token: pageAccessToken,
  });
  if (afterCursor) qs.set("after", afterCursor);

  const res = await fetch(
    `${FB_GRAPH_BASE}/${encodeURIComponent(videoId)}/comments?${qs.toString()}`,
    { cache: "no-store" },
  );

  const json = (await res.json().catch(() => ({}))) as {
    data?: Array<{
      id: string;
      message?: string;
      created_time?: string;
      like_count?: number;
      comment_count?: number;
      from?: { id?: string; name?: string; picture?: { data?: { url?: string } } };
      comments?: {
        data?: Array<{
          id: string;
          message?: string;
          created_time?: string;
          like_count?: number;
          from?: { id?: string; name?: string; picture?: { data?: { url?: string } } };
        }>;
      };
    }>;
    paging?: { cursors?: { after?: string }; next?: string };
    error?: { message?: string };
  };

  if (!res.ok) {
    return {
      comments: [],
      nextCursor: null,
      error: json.error?.message || `Failed to load Facebook comments (HTTP ${res.status}).`,
    };
  }

  const comments: FacebookCommentItem[] = (json.data || []).map((c) => ({
    id: c.id,
    authorName: c.from?.name || "Facebook User",
    authorAvatar: c.from?.picture?.data?.url || "",
    text: c.message || "",
    likeCount: Number(c.like_count ?? 0),
    replyCount: Number(c.comment_count ?? c.comments?.data?.length ?? 0),
    publishedAt: c.created_time || "",
    replies: (c.comments?.data || []).map((r) => ({
      id: r.id,
      authorName: r.from?.name || "Facebook User",
      authorAvatar: r.from?.picture?.data?.url || "",
      text: r.message || "",
      likeCount: Number(r.like_count ?? 0),
      publishedAt: r.created_time || "",
    })),
  }));

  return {
    comments,
    nextCursor: json.paging?.next ? json.paging?.cursors?.after || null : null,
    error: null,
  };
}

/**
 * Fetches 28-day Page-level insights from Meta Graph API when `read_insights` is granted.
 * Fails gracefully (returns nulls) without breaking the dashboard if token lacks `read_insights`.
 */
export async function fetchFacebookPageInsights(
  pageId: string,
  pageAccessToken: string,
): Promise<FacebookPageInsightsSummary> {
  try {
    const metrics = "page_impressions,page_video_views,page_post_engagements";
    const url = `${FB_GRAPH_BASE}/${encodeURIComponent(pageId)}/insights?metric=${metrics}&period=days_28&access_token=${encodeURIComponent(
      pageAccessToken,
    )}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      return { pageImpressions28d: null, pageVideoViews28d: null, pagePostEngagements28d: null };
    }
    const json = (await res.json().catch(() => ({}))) as {
      data?: Array<{ name?: string; values?: Array<{ value?: number }> }>;
    };
    const pick = (name: string): number | null => {
      const m = json.data?.find((d) => d.name === name);
      const last = m?.values?.[m.values.length - 1]?.value;
      return typeof last === "number" ? last : null;
    };
    return {
      pageImpressions28d: pick("page_impressions"),
      pageVideoViews28d: pick("page_video_views"),
      pagePostEngagements28d: pick("page_post_engagements"),
    };
  } catch {
    return { pageImpressions28d: null, pageVideoViews28d: null, pagePostEngagements28d: null };
  }
}
