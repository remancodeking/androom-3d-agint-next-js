import { NextResponse, type NextRequest } from "next/server";
import { getAppUrl } from "@/lib/app-url";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { normalizeChannelSettings } from "@/lib/channel-presets";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { ensureFreshChannelToken } from "@/lib/token-queue";
import {
  fetchMyYouTubeChannel,
  fetchMyYouTubePlaylists,
  fetchMyYouTubeVideos,
  getYouTubeOAuthConfig,
  type RealYouTubePlaylist,
  type RealYouTubeVideo,
  type YouTubeChannelSummary,
} from "@/lib/youtube";
import { ACTIVE_CHANNEL_COOKIE_NAME, resolveYouTubeAccount } from "@/lib/youtube-server";
import { PlatformAccount } from "@/models";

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
      apiError: "MongoDB is not configured.",
    });
  }

  await connectDB();

  const requestedChannelId =
    request.nextUrl.searchParams.get("channelId") ||
    request.headers.get("x-channel-id") ||
    request.cookies.get(ACTIVE_CHANNEL_COOKIE_NAME)?.value ||
    "";

  // Combined "All YouTube Channels" view when explicitly requested by the YouTube tab selector
  if (requestedChannelId === "all") {
    const allDocs = await PlatformAccount.find({ platform: "youtube", connected: true })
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
        apiError: null,
      });
    }

    const allVideos: RealYouTubeVideo[] = [];
    const allPlaylists: RealYouTubePlaylist[] = [];
    let totalSubs = 0;
    let totalVideos = 0;
    let totalViews = 0;

    for (const d of allDocs) {
      totalSubs += d.subscriberCount ?? 0;
      totalVideos += d.videoCount ?? 0;
      totalViews += d.viewCount ?? 0;
      const tok = await ensureFreshChannelToken(d);
      if (tok.ok) {
        try {
          const ytCh = await fetchMyYouTubeChannel(tok.accessToken);
          if (ytCh) {
            const [vids, pls] = await Promise.all([
              fetchMyYouTubeVideos(tok.accessToken, ytCh.uploadsPlaylistId),
              fetchMyYouTubePlaylists(tok.accessToken),
            ]);
            allVideos.push(...vids);
            allPlaylists.push(...pls);
          }
        } catch {
          // Skip individual channel errors cleanly in combined view
        }
      }
    }

    allVideos.sort(
      (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
    );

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
      lastSyncedAt: new Date().toISOString(),
      apiError: null,
    });
  }

  const doc = await resolveYouTubeAccount(requestedChannelId);

  if (!doc || !doc.connected || (!doc.accessToken && !doc.refreshToken)) {
    return NextResponse.json({
      configured: cfg.configured,
      connected: false,
      redirectUri: cfg.redirectUri,
      channelMongoId: null,
      channel: null,
      videos: [],
      playlists: [],
      apiError: null,
    });
  }

  const tokenRes = await ensureFreshChannelToken(doc);
  if (!tokenRes.ok) {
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
      apiError: `${tokenRes.error} Please click Reconnect Channel.`,
    });
  }

  const accessToken = tokenRes.accessToken;
  let channel: YouTubeChannelSummary | null = null;
  let videos: RealYouTubeVideo[] = [];
  let playlists: RealYouTubePlaylist[] = [];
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
      videos = fetchedVideos;
      playlists = fetchedPlaylists;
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
    lastSyncedAt: doc.lastSyncedAt ? doc.lastSyncedAt.toISOString() : new Date().toISOString(),
    apiError,
  });
}
