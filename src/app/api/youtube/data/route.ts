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
