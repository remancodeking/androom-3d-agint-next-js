import { NextResponse, type NextRequest } from "next/server";
import { authenticateApiKey, resolveExplicitTargetId } from "@/lib/api-auth";
import { decryptSecret } from "@/lib/crypto";
import { fetchFacebookPageVideos, getFacebookConfig } from "@/lib/facebook";
import { ensureFreshChannelToken } from "@/lib/token-queue";
import { fetchMyYouTubeChannel, fetchMyYouTubeVideos } from "@/lib/youtube";
import { VideoAsset } from "@/models";

export async function GET(request: NextRequest) {
  const requestedChannelId = resolveExplicitTargetId({
    platform: request.nextUrl.searchParams.get("platform"),
    youtube_channel_id: request.nextUrl.searchParams.get("youtube_channel_id"),
    facebook_page_id: request.nextUrl.searchParams.get("facebook_page_id"),
    tiktok_account_id: request.nextUrl.searchParams.get("tiktok_account_id"),
    target_id: request.nextUrl.searchParams.get("target_id"),
    channel_id: request.nextUrl.searchParams.get("channel_id"),
  });
  const auth = await authenticateApiKey(request, "analytics:read", requestedChannelId);
  if (!auth.ok) return auth.response;

  const videoIdFilter = request.nextUrl.searchParams.get("video_id")?.trim() || "";
  const assetIdFilter = request.nextUrl.searchParams.get("asset_id")?.trim() || "";
  const channel = auth.channel;

  let liveVideos: Array<{
    video_id: string;
    title: string;
    views: number;
    likes: number;
    comments: number;
    status: string;
    thumbnail_url: string;
    live_url: string;
    published_at: string;
    duration_sec: number;
  }> = [];

  let channelStats = {
    subscribers: channel.subscriberCount ?? 0,
    total_views: channel.viewCount ?? 0,
    total_videos: channel.videoCount ?? 0,
  };

  if (channel.platform === "youtube" && channel.connected) {
    const tok = await ensureFreshChannelToken(channel);
    if (tok.ok) {
      try {
        const ytChannel = await fetchMyYouTubeChannel(tok.accessToken);
        if (ytChannel) {
          channelStats = {
            subscribers: ytChannel.subscriberCount,
            total_views: ytChannel.viewCount,
            total_videos: ytChannel.videoCount,
          };
          const videos = await fetchMyYouTubeVideos(tok.accessToken, ytChannel.uploadsPlaylistId);
          liveVideos = videos.map((v) => ({
            video_id: v.id,
            title: v.title,
            views: v.viewCount,
            likes: v.likeCount,
            comments: v.commentCount,
            status: v.privacyStatus,
            thumbnail_url: v.thumbnailUrl,
            live_url: v.url,
            published_at: v.publishedAt,
            duration_sec: v.durationSec,
          }));
        }
      } catch {
        // Gracefully return DB snapshot if YouTube quota is temporarily reached
      }
    }
  }

  if (channel.platform === "facebook" && channel.connected) {
    const fbCfg = getFacebookConfig();
    const pageId = channel.channelId || fbCfg.pageId || "";
    const storedToken = decryptSecret(channel.accessToken || "");
    const pageToken =
      storedToken ||
      (fbCfg.hasDirectPageToken && (!pageId || pageId === fbCfg.pageId)
        ? fbCfg.pageAccessToken
        : "");
    if (pageId && pageToken) {
      try {
        const fbRes = await fetchFacebookPageVideos(pageId, pageToken, channel.accountName, 50);
        liveVideos = fbRes.videos.map((v) => ({
          video_id: v.id,
          title: v.title,
          views: v.viewCount,
          likes: v.likeCount,
          comments: v.commentCount,
          status: v.status,
          thumbnail_url: v.thumbnailUrl,
          live_url: v.permalinkUrl,
          published_at: v.publishedAt,
          duration_sec: v.durationSec,
        }));
        channelStats = {
          subscribers: channel.subscriberCount ?? 0,
          total_views: liveVideos.reduce((s, v) => s + v.views, 0),
          total_videos: liveVideos.length,
        };
      } catch {
        // Return DB snapshot gracefully if Graph API rate limits
      }
    }
  }

  // Also load Media Library assets bound to this channel (or matching asset_id)
  const assetQuery: Record<string, unknown> = assetIdFilter
    ? { _id: assetIdFilter }
    : { $or: [{ channelId: channel._id }, { language: channel.language }] };
  const assets = await VideoAsset.find(assetQuery).sort({ createdAt: -1 }).limit(30).lean();

  const libraryVideos = assets.map((a) => ({
    asset_id: a._id.toString(),
    title: a.title,
    language: a.language,
    duration_sec: a.durationSec,
    aspect_ratio: a.aspectRatio,
    thumbnail_url: a.thumbnailUrl || "",
    cloudinary_url: a.cloudinaryUrl || "",
    status: a.status,
    youtube: a.platformStatus?.youtube || null,
    tiktok: a.platformStatus?.tiktok || null,
    facebook: a.platformStatus?.facebook || null,
  }));

  if (videoIdFilter) {
    liveVideos = liveVideos.filter((v) => v.video_id === videoIdFilter);
  }

  return NextResponse.json({
    ok: true,
    channel: {
      channel_id: channel._id.toString(),
      platform: channel.platform,
      name: channel.accountName,
      handle: channel.handle,
      language: channel.language,
      ...channelStats,
    },
    videos: liveVideos,
    library_assets: libraryVideos,
  });
}
