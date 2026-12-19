import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  fetchMyYouTubeChannel,
  fetchMyYouTubeVideos,
  refreshYouTubeAccessToken,
  type RealYouTubeVideo,
} from "@/lib/youtube";
import { PlatformAccount, VideoAsset } from "@/models";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "MongoDB is not configured." }, { status: 503 });
  }

  await connectDB();

  // 1. Real Media Library metrics from MongoDB
  const assets = await VideoAsset.find({}).lean();
  const libraryTotal = assets.length;

  let uploadedCount = 0;
  let scheduledCount = 0;
  let notUploadedCount = 0;
  let deletedCount = 0;

  for (const a of assets) {
    const yt = a.platformStatus?.youtube?.status || "not_uploaded";
    const tt = a.platformStatus?.tiktok?.status || "not_uploaded";
    const fb = a.platformStatus?.facebook?.status || "not_uploaded";
    const all = [yt, tt, fb];

    if (all.includes("uploaded")) uploadedCount += 1;
    else if (all.includes("scheduled")) scheduledCount += 1;
    else if (all.includes("deleted")) deletedCount += 1;
    else notUploadedCount += 1;
  }

  // 2. Real Platform Connection Statuses from MongoDB
  const [ytDoc, ttDoc, fbDoc] = await Promise.all([
    PlatformAccount.findOne({ platform: "youtube" }).select("+accessToken +refreshToken"),
    PlatformAccount.findOne({ platform: "tiktok" }).lean(),
    PlatformAccount.findOne({ platform: "facebook" }).lean(),
  ]);

  let totalYouTubeViews = 0;
  let totalSubscribers = 0;
  let youtubeVideos: RealYouTubeVideo[] = [];
  let youtubeError: string | null = null;

  // 3. Live YouTube channel + videos statistics if connected
  if (ytDoc?.connected && (ytDoc.accessToken || ytDoc.refreshToken)) {
    let accessToken = ytDoc.accessToken || "";
    const isExpiring = !ytDoc.tokenExpiresAt || ytDoc.tokenExpiresAt.getTime() <= Date.now() + 60_000;

    if ((!accessToken || isExpiring) && ytDoc.refreshToken) {
      try {
        const refreshed = await refreshYouTubeAccessToken(ytDoc.refreshToken);
        accessToken = refreshed.access_token;
        ytDoc.accessToken = refreshed.access_token;
        ytDoc.tokenExpiresAt = new Date(Date.now() + (refreshed.expires_in || 3600) * 1000);
        await ytDoc.save();
      } catch (err) {
        youtubeError = err instanceof Error ? err.message : "Failed to refresh YouTube token.";
      }
    }

    if (accessToken && !youtubeError) {
      try {
        const channel = await fetchMyYouTubeChannel(accessToken);
        if (channel) {
          totalSubscribers = channel.subscriberCount;
          totalYouTubeViews = channel.viewCount;

          ytDoc.accountName = channel.title;
          ytDoc.handle = channel.handle;
          ytDoc.subscriberCount = channel.subscriberCount;
          ytDoc.viewCount = channel.viewCount;
          ytDoc.videoCount = channel.videoCount;
          ytDoc.lastSyncedAt = new Date();
          await ytDoc.save();

          youtubeVideos = await fetchMyYouTubeVideos(accessToken, channel.uploadsPlaylistId);
          // If channel viewCount is 0 while videos have views, sum video views cleanly
          const videoViewsSum = youtubeVideos.reduce((acc, v) => acc + v.viewCount, 0);
          if (videoViewsSum > totalYouTubeViews) {
            totalYouTubeViews = videoViewsSum;
          }
        }
      } catch (err) {
        youtubeError = err instanceof Error ? err.message : "Unable to sync live YouTube analytics.";
        totalSubscribers = ytDoc.subscriberCount ?? 0;
        totalYouTubeViews = ytDoc.viewCount ?? 0;
      }
    } else {
      totalSubscribers = ytDoc.subscriberCount ?? 0;
      totalYouTubeViews = ytDoc.viewCount ?? 0;
    }
  }

  const rankedVideos = youtubeVideos.map((v) => {
    const engagementRate =
      v.viewCount > 0 ? Number((((v.likeCount + v.commentCount) / v.viewCount) * 100).toFixed(2)) : 0;
    return {
      ...v,
      isShort: v.durationSec > 0 && v.durationSec <= 61,
      engagementRate,
    };
  });

  return NextResponse.json({
    ok: true,
    syncedAt: new Date().toISOString(),
    kpis: {
      libraryTotal,
      totalYouTubeViews,
      totalSubscribers,
      published: uploadedCount,
      scheduled: scheduledCount,
      pending: notUploadedCount,
      deleted: deletedCount,
    },
    statusBreakdown: [
      { name: "Uploaded", key: "uploaded", value: uploadedCount },
      { name: "Scheduled", key: "scheduled", value: scheduledCount },
      { name: "Not Uploaded", key: "not_uploaded", value: notUploadedCount },
      { name: "Deleted", key: "deleted", value: deletedCount },
    ],
    platforms: {
      youtube: {
        connected: Boolean(ytDoc?.connected),
        accountName: ytDoc?.connected ? ytDoc.accountName : "",
        handle: ytDoc?.connected ? ytDoc.handle : "",
      },
      tiktok: {
        connected: Boolean(ttDoc?.connected),
        accountName: ttDoc?.connected ? ttDoc.accountName : "",
        handle: ttDoc?.connected ? ttDoc.handle : "",
      },
      facebook: {
        connected: Boolean(fbDoc?.connected),
        accountName: fbDoc?.connected ? fbDoc.accountName : "",
        handle: fbDoc?.connected ? fbDoc.handle : "",
      },
    },
    videos: rankedVideos,
    youtubeError,
  });
}
