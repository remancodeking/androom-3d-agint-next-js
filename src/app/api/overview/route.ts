import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { ensureFreshChannelToken } from "@/lib/token-queue";
import {
  fetchMyYouTubeChannel,
  fetchMyYouTubeVideos,
  type RealYouTubeVideo,
} from "@/lib/youtube";
import { PlatformAccount, UploadJob, VideoAsset } from "@/models";

export interface OverviewScheduledEntry {
  id: string;
  title: string;
  platform: "youtube" | "tiktok" | "facebook";
  status: string;
  scheduledFor: string;
  channelName: string;
  aspectRatio: string;
  durationSec: number;
  url?: string;
}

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

  // Optional explicit channel filter ("all" by default so Overview aggregates every connected channel accurately!)
  const requestedChannelId = request.nextUrl.searchParams.get("channelId")?.trim() || "all";

  // 1. Real Media Library metrics + scheduled items from MongoDB
  const [assets, allAccounts, pendingJobs] = await Promise.all([
    VideoAsset.find({}).sort({ updatedAt: -1 }).lean(),
    PlatformAccount.find({ connected: true })
      .select("+accessToken +refreshToken")
      .sort({ isDefault: -1, updatedAt: -1 }),
    UploadJob.find({ status: { $in: ["queued", "processing", "scheduled"] } })
      .sort({ scheduledFor: 1, createdAt: -1 })
      .limit(20)
      .lean(),
  ]);

  const accountNameById = new Map<string, string>();
  for (const acc of allAccounts) {
    accountNameById.set(acc._id.toString(), acc.accountName || acc.handle || acc.platform);
  }

  const libraryTotal = assets.length;
  let uploadedCount = 0;
  let scheduledCount = 0;
  let notUploadedCount = 0;
  let deletedCount = 0;
  const scheduledItems: OverviewScheduledEntry[] = [];

  for (const a of assets) {
    const yt = a.platformStatus?.youtube?.status || "not_uploaded";
    const tt = a.platformStatus?.tiktok?.status || "not_uploaded";
    const fb = a.platformStatus?.facebook?.status || "not_uploaded";
    const all = [yt, tt, fb];

    if (all.includes("uploaded")) uploadedCount += 1;
    else if (all.includes("scheduled")) scheduledCount += 1;
    else if (all.includes("deleted")) deletedCount += 1;
    else notUploadedCount += 1;

    // Collect every scheduled entry across platforms for full visibility
    const channelLabel = a.channelId ? accountNameById.get(a.channelId.toString()) || "" : "";
    if (yt === "scheduled") {
      scheduledItems.push({
        id: `${a._id.toString()}-yt`,
        title: a.title,
        platform: "youtube",
        status: "scheduled",
        scheduledFor: a.platformStatus?.youtube?.scheduledFor
          ? new Date(a.platformStatus.youtube.scheduledFor).toISOString()
          : a.updatedAt
            ? new Date(a.updatedAt).toISOString()
            : "",
        channelName: channelLabel || "YouTube",
        aspectRatio: a.aspectRatio || "9:16",
        durationSec: Number(a.durationSec || 0),
        url: a.platformStatus?.youtube?.url || "",
      });
    }
    if (fb === "scheduled") {
      scheduledItems.push({
        id: `${a._id.toString()}-fb`,
        title: a.title,
        platform: "facebook",
        status: "scheduled",
        scheduledFor: a.updatedAt ? new Date(a.updatedAt).toISOString() : "",
        channelName: channelLabel || "Facebook",
        aspectRatio: a.aspectRatio || "9:16",
        durationSec: Number(a.durationSec || 0),
      });
    }
    if (tt === "draft_sent") {
      scheduledItems.push({
        id: `${a._id.toString()}-tt`,
        title: a.title,
        platform: "tiktok",
        status: "draft_sent",
        scheduledFor: a.updatedAt ? new Date(a.updatedAt).toISOString() : "",
        channelName: channelLabel || "TikTok",
        aspectRatio: a.aspectRatio || "9:16",
        durationSec: Number(a.durationSec || 0),
      });
    }
  }

  for (const job of pendingJobs) {
    const plat = job.platform === "facebook" || job.platform === "tiktok" ? job.platform : "youtube";
    const exists = scheduledItems.some((s) => s.id === job.jobId);
    if (!exists && job.scheduledFor) {
      scheduledItems.push({
        id: job.jobId,
        title:
          (job.resultMeta && typeof job.resultMeta === "object" && "resolvedTitle" in job.resultMeta
            ? String((job.resultMeta as Record<string, unknown>).resolvedTitle || "")
            : "") || `Scheduled ${plat.toUpperCase()} Job`,
        platform: plat,
        status: job.status,
        scheduledFor: new Date(job.scheduledFor).toISOString(),
        channelName: job.channelId ? accountNameById.get(job.channelId.toString()) || plat : plat,
        aspectRatio: "9:16",
        durationSec: 0,
      });
    }
  }

  // 2. Group connected accounts per platform
  const ytDocs = allAccounts.filter((a) => a.platform === "youtube");
  const ttDocs = allAccounts.filter((a) => a.platform === "tiktok");
  const fbDocs = allAccounts.filter((a) => a.platform === "facebook");

  const activeYtDocs =
    requestedChannelId && requestedChannelId !== "all"
      ? ytDocs.filter((d) => d._id.toString() === requestedChannelId)
      : ytDocs;
  const targetYtDocs = activeYtDocs.length > 0 ? activeYtDocs : ytDocs;

  let totalYouTubeViews = 0;
  let totalSubscribers = 0;
  let totalLikes = 0;
  let totalComments = 0;
  const youtubeVideos: RealYouTubeVideo[] = [];
  const syncErrors: string[] = [];

  // 3. Aggregate live YouTube channel + video stats across all target YouTube channels
  for (const ytDoc of targetYtDocs) {
    if (!ytDoc.accessToken && !ytDoc.refreshToken) {
      totalSubscribers += Number(ytDoc.subscriberCount || 0);
      totalYouTubeViews += Number(ytDoc.viewCount || 0);
      continue;
    }

    const tokenRes = await ensureFreshChannelToken(ytDoc);
    if (!tokenRes.ok) {
      syncErrors.push(`${ytDoc.accountName}: ${tokenRes.error}`);
      totalSubscribers += Number(ytDoc.subscriberCount || 0);
      totalYouTubeViews += Number(ytDoc.viewCount || 0);
      continue;
    }

    try {
      const channel = await fetchMyYouTubeChannel(tokenRes.accessToken);
      if (channel) {
        ytDoc.accountName = channel.title;
        ytDoc.handle = channel.handle;
        ytDoc.subscriberCount = channel.subscriberCount;
        ytDoc.viewCount = channel.viewCount;
        ytDoc.videoCount = channel.videoCount;
        ytDoc.lastSyncedAt = new Date();
        await ytDoc.save();

        const vids = await fetchMyYouTubeVideos(tokenRes.accessToken, channel.uploadsPlaylistId);
        const videoViewsSum = vids.reduce((acc, v) => acc + Number(v.viewCount || 0), 0);
        totalSubscribers += Number(channel.subscriberCount || 0);
        totalYouTubeViews += Math.max(Number(channel.viewCount || 0), videoViewsSum);

        for (const v of vids) {
          totalLikes += Number(v.likeCount || 0);
          totalComments += Number(v.commentCount || 0);
          youtubeVideos.push({
            ...v,
            channelTitle: channel.title,
            channelHandle: channel.handle,
          });

          if (v.publishAt && new Date(v.publishAt).getTime() > Date.now()) {
            scheduledItems.push({
              id: `yt-live-${v.id}`,
              title: v.title,
              platform: "youtube",
              status: "scheduled",
              scheduledFor: v.publishAt,
              channelName: channel.title,
              aspectRatio: v.durationSec > 0 && v.durationSec <= 61 ? "9:16" : "16:9",
              durationSec: v.durationSec,
              url: v.url,
            });
          }
        }
      } else {
        totalSubscribers += Number(ytDoc.subscriberCount || 0);
        totalYouTubeViews += Number(ytDoc.viewCount || 0);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to sync live YouTube analytics.";
      syncErrors.push(`${ytDoc.accountName}: ${msg}`);
      totalSubscribers += Number(ytDoc.subscriberCount || 0);
      totalYouTubeViews += Number(ytDoc.viewCount || 0);
    }
  }

  // Deduplicate videos by ID just in case
  const dedupedVideos = Array.from(new Map(youtubeVideos.map((v) => [v.id, v])).values());

  const rankedVideos = dedupedVideos.map((v) => {
    const viewCount = Number(v.viewCount || 0);
    const likeCount = Number(v.likeCount || 0);
    const commentCount = Number(v.commentCount || 0);
    const engagementRate =
      viewCount > 0 ? Number((((likeCount + commentCount) / viewCount) * 100).toFixed(2)) : 0;
    return {
      ...v,
      viewCount,
      likeCount,
      commentCount,
      isShort: v.durationSec > 0 && v.durationSec <= 61,
      engagementRate,
    };
  });

  // Sort scheduled items chronologically
  scheduledItems.sort((a, b) => {
    const ta = a.scheduledFor ? new Date(a.scheduledFor).getTime() : 0;
    const tb = b.scheduledFor ? new Date(b.scheduledFor).getTime() : 0;
    return ta - tb;
  });

  const totalFacebookFollowers = fbDocs.reduce((s, d) => s + Number(d.subscriberCount || 0), 0);
  const totalFacebookViews = fbDocs.reduce((s, d) => s + Number(d.viewCount || 0), 0);

  return NextResponse.json({
    ok: true,
    syncedAt: new Date().toISOString(),
    activeChannelId: requestedChannelId,
    youtubeChannels: ytDocs.map((d) => ({
      id: d._id.toString(),
      accountName: d.accountName || "YouTube Channel",
      handle: d.handle || "",
      subscriberCount: Number(d.subscriberCount || 0),
      viewCount: Number(d.viewCount || 0),
      videoCount: Number(d.videoCount || 0),
    })),
    kpis: {
      libraryTotal,
      totalYouTubeViews,
      totalSubscribers,
      totalLikes,
      totalComments,
      totalFacebookViews,
      totalFacebookFollowers,
      published: uploadedCount,
      scheduled: Math.max(scheduledCount, scheduledItems.length),
      pending: notUploadedCount,
      deleted: deletedCount,
    },
    statusBreakdown: [
      { name: "Uploaded", key: "uploaded", value: uploadedCount },
      { name: "Scheduled", key: "scheduled", value: Math.max(scheduledCount, scheduledItems.length) },
      { name: "Not Uploaded", key: "not_uploaded", value: notUploadedCount },
      { name: "Deleted", key: "deleted", value: deletedCount },
    ],
    platforms: {
      youtube: {
        connected: ytDocs.length > 0,
        count: ytDocs.length,
        accountName:
          ytDocs.length > 1
            ? `${ytDocs.length} Channels`
            : ytDocs[0]?.accountName || "",
        handle:
          ytDocs.length > 1
            ? ytDocs.map((d) => d.handle || d.accountName).join(" · ")
            : ytDocs[0]?.handle || "",
      },
      tiktok: {
        connected: ttDocs.length > 0,
        count: ttDocs.length,
        accountName: ttDocs[0]?.accountName || "",
        handle: ttDocs[0]?.handle || "",
      },
      facebook: {
        connected: fbDocs.length > 0,
        count: fbDocs.length,
        accountName:
          fbDocs.length > 1
            ? `${fbDocs.length} Pages`
            : fbDocs[0]?.accountName || "",
        handle: fbDocs[0]?.handle || "",
      },
    },
    videos: rankedVideos,
    scheduledItems,
    youtubeError: syncErrors.length > 0 ? syncErrors.join(" | ") : null,
  });
}
