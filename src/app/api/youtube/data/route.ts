import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  fetchMyYouTubeChannel,
  fetchMyYouTubePlaylists,
  fetchMyYouTubeVideos,
  getYouTubeOAuthConfig,
  refreshYouTubeAccessToken,
  type RealYouTubePlaylist,
  type RealYouTubeVideo,
  type YouTubeChannelSummary,
} from "@/lib/youtube";
import { PlatformAccount } from "@/models";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cfg = getYouTubeOAuthConfig(request.nextUrl.origin);

  if (!isDatabaseConfigured()) {
    return NextResponse.json({
      configured: cfg.configured,
      connected: false,
      redirectUri: cfg.redirectUri,
      channel: null,
      videos: [],
      playlists: [],
      apiError: "MongoDB is not configured.",
    });
  }

  await connectDB();

  const doc = await PlatformAccount.findOne({ platform: "youtube" }).select(
    "+accessToken +refreshToken",
  );

  if (!doc || !doc.connected || (!doc.accessToken && !doc.refreshToken)) {
    return NextResponse.json({
      configured: cfg.configured,
      connected: false,
      redirectUri: cfg.redirectUri,
      channel: null,
      videos: [],
      playlists: [],
      apiError: null,
    });
  }

  // Ensure a fresh access token (auto-refresh if expired or within 60 seconds)
  let accessToken = doc.accessToken || "";
  const isExpiringSoon =
    !doc.tokenExpiresAt || doc.tokenExpiresAt.getTime() <= Date.now() + 60_000;

  if ((!accessToken || isExpiringSoon) && doc.refreshToken) {
    try {
      const refreshed = await refreshYouTubeAccessToken(doc.refreshToken);
      accessToken = refreshed.access_token;
      doc.accessToken = refreshed.access_token;
      doc.tokenExpiresAt = new Date(Date.now() + (refreshed.expires_in || 3600) * 1000);
      await doc.save();
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Failed to refresh Google OAuth token.";
      return NextResponse.json({
        configured: cfg.configured,
        connected: true,
        redirectUri: cfg.redirectUri,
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
        apiError: `${msg} Please click Reconnect Channel.`,
      });
    }
  }

  let channel: YouTubeChannelSummary | null = null;
  let videos: RealYouTubeVideo[] = [];
  let playlists: RealYouTubePlaylist[] = [];
  let apiError: string | null = null;

  try {
    channel = await fetchMyYouTubeChannel(accessToken);

    if (channel) {
      // Keep MongoDB snapshot fresh with real channel name, logo, banner & stats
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
    // Fall back to saved real channel snapshot (never mock data)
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
    channel,
    videos,
    playlists,
    lastSyncedAt: doc.lastSyncedAt ? doc.lastSyncedAt.toISOString() : new Date().toISOString(),
    apiError,
  });
}
