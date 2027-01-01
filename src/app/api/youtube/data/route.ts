import { NextResponse, type NextRequest } from "next/server";
import { getAppUrl } from "@/lib/app-url";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { normalizeChannelSettings } from "@/lib/channel-presets";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { ensureFreshChannelToken } from "@/lib/token-queue";
import {
  createEmptyYouTubeAnalytics,
  fetchMyYouTubeChannel,
  fetchMyYouTubePlaylists,
  fetchMyYouTubeVideos,
  fetchYouTubeAnalytics,
  getYouTubeOAuthConfig,
  mergeYouTubeAnalytics,
  type RealYouTubePlaylist,
  type RealYouTubeVideo,
  type YouTubeAnalyticsBundle,
  type YouTubeChannelSummary,
} from "@/lib/youtube";
import { ACTIVE_CHANNEL_COOKIE_NAME, resolveYouTubeAccount } from "@/lib/youtube-server";
import { PlatformAccount, VideoAsset } from "@/models";

export interface ScheduledYouTubeItem {
  id: string;
  title: string;
  scheduledFor: string;
  thumbnailUrl: string;
  aspectRatio: string;
  durationSec: number;
  source: "youtube" | "library";
  url?: string;
}

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cfg = getYouTubeOAuthConfig(getAppUrl(request));

  if (!isDatabaseConfigured()) {
    return NextResponse.json({
      configured: cfg.configured,
      connected: false,
      redirectUri: cfg.redirectUri,
      channelMongoId: null,
      channel: null,
      videos: [],
      playlists: [],
      scheduledItems: [],
      analytics: createEmptyYouTubeAnalytics(),
      apiError: "MongoDB is not configured.",
    });
  }

  await connectDB();

  const requestedChannelId =
    request.nextUrl.searchParams.get("channelId") ||
    request.headers.get("x-channel-id") ||
    request.cookies.get(ACTIVE_CHANNEL_COOKIE_NAME)?.value ||
    "";

  // Helper to load MongoDB scheduled YouTube assets strictly for THIS user
  const loadScheduledAssets = async (channelMongoId?: string): Promise<ScheduledYouTubeItem[]> => {
    const query: Record<string, unknown> = {
      userId: session.sub,
      "platformStatus.youtube.status": "scheduled",
    };
    if (channelMongoId && channelMongoId !== "all") {
      query.channelId = channelMongoId;
    }
    const docs = await VideoAsset.find(query).sort({ updatedAt: -1 }).limit(30).lean();
    return docs.map((d) => ({
      id: d._id.toString(),
      title: d.title,
      scheduledFor: d.platformStatus?.youtube?.scheduledFor
        ? new Date(d.platformStatus.youtube.scheduledFor).toISOString()
        : d.updatedAt
          ? new Date(d.updatedAt).toISOString()
          : "",
      thumbnailUrl: d.thumbnailUrl || "",
      aspectRatio: d.aspectRatio || "9:16",
      durationSec: d.durationSec || 0,
      source: "library" as const,
      url: d.platformStatus?.youtube?.url || "",
    }));
  };

  // Combined "All YouTube Channels" view strictly scoped to THIS user
  if (requestedChannelId === "all") {
    const allDocs = await PlatformAccount.find({
      userId: session.sub,
      platform: "youtube",
      connected: true,
    })
      .select("+accessToken +refreshToken")
      .sort({ isDefault: -1, updatedAt: -1 });

    if (allDocs.length === 0) {
      return NextResponse.json({
        configured: cfg.configured,
        connected: false,
        redirectUri: cfg.redirectUri,
        channelMongoId: null,
        channel: null,
        videos: [],
        playlists: [],
        scheduledItems: [],
        analytics: createEmptyYouTubeAnalytics(),
        apiError: null,
      });
    }

    const allVideos: RealYouTubeVideo[] = [];
    const allPlaylists: RealYouTubePlaylist[] = [];
    const analyticsBundles: YouTubeAnalyticsBundle[] = [];
    let totalSubs = 0;
    let totalVideos = 0;
    let totalViews = 0;

    for (const d of allDocs) {
      const tok = await ensureFreshChannelToken(d);
      if (tok.ok) {
        try {
          const ytCh = await fetchMyYouTubeChannel(tok.accessToken);
          if (ytCh) {
            totalSubs += ytCh.subscriberCount;
            totalVideos += ytCh.videoCount;
            totalViews += ytCh.viewCount;

            d.accountName = ytCh.title;
            d.handle = ytCh.handle;
            d.subscriberCount = ytCh.subscriberCount;
            d.viewCount = ytCh.viewCount;
            d.videoCount = ytCh.videoCount;
            d.lastSyncedAt = new Date();
            await d.save();

            const [vids, pls] = await Promise.all([
              fetchMyYouTubeVideos(tok.accessToken, ytCh.uploadsPlaylistId),
              fetchMyYouTubePlaylists(tok.accessToken),
            ]);
            const taggedVids = vids.map((v) => ({
              ...v,
              channelTitle: ytCh.title,
              channelHandle: ytCh.handle,
            }));
            allVideos.push(...taggedVids);
            allPlaylists.push(...pls);

            const analytics = await fetchYouTubeAnalytics(
              tok.accessToken,
              vids.map((v) => v.id),
            );
            analyticsBundles.push(analytics);
            continue;
          }
        } catch {
          // Fall back to cached counts for this channel
        }
      }
      totalSubs += d.subscriberCount ?? 0;
      totalVideos += d.videoCount ?? 0;
      totalViews += d.viewCount ?? 0;
    }

    allVideos.sort(
      (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
    );

    const dbScheduled = await loadScheduledAssets();
    const ytScheduled: ScheduledYouTubeItem[] = allVideos
      .filter((v) => Boolean(v.publishAt) && new Date(v.publishAt!).getTime() > Date.now())
      .map((v) => ({
        id: v.id,
        title: v.title,
        scheduledFor: v.publishAt || v.publishedAt,
        thumbnailUrl: v.thumbnailUrl,
        aspectRatio: v.durationSec > 0 && v.durationSec <= 61 ? "9:16" : "16:9",
        durationSec: v.durationSec,
        source: "youtube" as const,
        url: v.url,
      }));

    return NextResponse.json({
      configured: cfg.configured,
      connected: true,
      redirectUri: cfg.redirectUri,
      channelMongoId: "all",
      channel: {
        channelId: "all",
        title: `All YouTube Channels (${allDocs.length})`,
        handle: allDocs.map((d) => d.handle || d.accountName).join(" · "),
        description: `Combined view across ${allDocs.length} connected YouTube channels.`,
        avatarUrl: allDocs[0]?.avatarUrl || "",
        bannerUrl: allDocs[0]?.bannerUrl || "",
        subscriberCount: totalSubs,
        videoCount: totalVideos,
        viewCount: totalViews,
        uploadsPlaylistId: "",
      },
      videos: allVideos,
      playlists: allPlaylists,
      scheduledItems: [...ytScheduled, ...dbScheduled],
      analytics: mergeYouTubeAnalytics(analyticsBundles),
      lastSyncedAt: new Date().toISOString(),
      apiError: null,
    });
  }

  const explicitChannelId =
    request.nextUrl.searchParams.get("channelId") || request.headers.get("x-channel-id") || "";
  let doc = await resolveYouTubeAccount(session.sub, requestedChannelId);

  if (explicitChannelId && explicitChannelId !== "all" && !doc) {
    return NextResponse.json(
      { error: "Requested YouTube channel not found or does not belong to your account." },
      { status: 403 },
    );
  }
  if (!doc && !explicitChannelId) {
    doc = await resolveYouTubeAccount(session.sub, "");
  }

  if (!doc || !doc.connected || (!doc.accessToken && !doc.refreshToken)) {
    return NextResponse.json({
      configured: cfg.configured,
      connected: false,
      redirectUri: cfg.redirectUri,
      channelMongoId: null,
      channel: null,
      videos: [],
      playlists: [],
      scheduledItems: [],
      analytics: createEmptyYouTubeAnalytics(),
      apiError: null,
    });
  }

  const tokenRes = await ensureFreshChannelToken(doc);
  if (!tokenRes.ok) {
    const dbScheduled = await loadScheduledAssets(doc._id.toString());
    return NextResponse.json({
      configured: cfg.configured,
      connected: true,
      redirectUri: cfg.redirectUri,
      channelMongoId: doc._id.toString(),
      language: doc.language || "ur",
      settings: normalizeChannelSettings(doc.settings),
      channel: {
        channelId: doc.channelId || "",
        title: doc.accountName,
        handle: doc.handle,
        description: doc.description || "",
        avatarUrl: doc.avatarUrl || "",
        bannerUrl: doc.bannerUrl || "",
        subscriberCount: doc.subscriberCount ?? 0,
        videoCount: doc.videoCount ?? 0,
        viewCount: doc.viewCount ?? 0,
        uploadsPlaylistId: doc.uploadsPlaylistId || "",
      },
      videos: [],
      playlists: [],
      scheduledItems: dbScheduled,
      analytics: createEmptyYouTubeAnalytics({ scopeMissing: true }),
      apiError: `${tokenRes.error} Please click Reconnect Channel.`,
    });
  }

  const accessToken = tokenRes.accessToken;
  let channel: YouTubeChannelSummary | null = null;
  let videos: RealYouTubeVideo[] = [];
  let playlists: RealYouTubePlaylist[] = [];
  let analytics: YouTubeAnalyticsBundle = createEmptyYouTubeAnalytics();
  let apiError: string | null = null;

  try {
    channel = await fetchMyYouTubeChannel(accessToken);

    if (channel) {
      doc.accountName = channel.title;
      doc.handle = channel.handle;
      doc.channelId = channel.channelId;
      doc.description = channel.description;
      doc.avatarUrl = channel.avatarUrl;
      doc.bannerUrl = channel.bannerUrl;
      doc.uploadsPlaylistId = channel.uploadsPlaylistId;
      doc.subscriberCount = channel.subscriberCount;
      doc.videoCount = channel.videoCount;
      doc.viewCount = channel.viewCount;
      doc.lastSyncedAt = new Date();
      await doc.save();

      const [fetchedVideos, fetchedPlaylists] = await Promise.all([
        fetchMyYouTubeVideos(accessToken, channel.uploadsPlaylistId),
        fetchMyYouTubePlaylists(accessToken),
      ]);
      videos = fetchedVideos.map((v) => ({
        ...v,
        channelTitle: channel?.title || doc.accountName,
        channelHandle: channel?.handle || doc.handle,
      }));
      playlists = fetchedPlaylists;

      analytics = await fetchYouTubeAnalytics(
        accessToken,
        videos.map((v) => v.id),
      );
    } else {
      apiError = "No YouTube channel was found on this Google account.";
    }
  } catch (error) {
    apiError =
      error instanceof Error ? error.message : "Failed to load live data from YouTube Data API v3.";
    channel = {
      channelId: doc.channelId || "",
      title: doc.accountName,
      handle: doc.handle,
      description: doc.description || "",
      avatarUrl: doc.avatarUrl || "",
      bannerUrl: doc.bannerUrl || "",
      subscriberCount: doc.subscriberCount ?? 0,
      videoCount: doc.videoCount ?? 0,
      viewCount: doc.viewCount ?? 0,
      uploadsPlaylistId: doc.uploadsPlaylistId || "",
    };
  }

  const dbScheduled = await loadScheduledAssets(doc._id.toString());
  const ytScheduled: ScheduledYouTubeItem[] = videos
    .filter((v) => Boolean(v.publishAt) && new Date(v.publishAt!).getTime() > Date.now())
    .map((v) => ({
      id: v.id,
      title: v.title,
      scheduledFor: v.publishAt || v.publishedAt,
      thumbnailUrl: v.thumbnailUrl,
      aspectRatio: v.durationSec > 0 && v.durationSec <= 61 ? "9:16" : "16:9",
      durationSec: v.durationSec,
      source: "youtube" as const,
      url: v.url,
    }));

  return NextResponse.json({
    configured: cfg.configured,
    connected: true,
    redirectUri: cfg.redirectUri,
    channelMongoId: doc._id.toString(),
    language: doc.language || "ur",
    settings: normalizeChannelSettings(doc.settings),
    channel,
    videos,
    playlists,
    scheduledItems: [...ytScheduled, ...dbScheduled],
    analytics,
    lastSyncedAt: doc.lastSyncedAt ? doc.lastSyncedAt.toISOString() : new Date().toISOString(),
    apiError,
  });
}
