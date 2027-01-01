import { NextResponse, type NextRequest } from "next/server";
import { getAppUrl } from "@/lib/app-url";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  fetchFacebookPageVideos,
  getFacebookConfig,
  verifyFacebookPageToken,
  type RealFacebookVideo,
} from "@/lib/facebook";
import { ensureFreshChannelToken } from "@/lib/token-queue";
import {
  fetchMyYouTubeChannel,
  fetchMyYouTubeVideos,
  type RealYouTubeVideo,
} from "@/lib/youtube";
import { PlatformAccount, UploadJob, User, VideoAsset } from "@/models";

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

export interface OverviewChecklistEntry {
  assetId: string;
  title: string;
  mode: "short" | "video";
  channelName: string;
  youtubeVideoId: string;
  studioUrl: string;
  relatedVideoTitle: string;
  playlistTitle: string;
  infoCards: Array<{ type: string; label: string; timestamp: string }>;
  endScreenNotes: string;
  completed: boolean;
  updatedAt: string;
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

  const requestedChannelId = request.nextUrl.searchParams.get("channelId")?.trim() || "all";
  const fbCfg = getFacebookConfig(getAppUrl(request));

  // Resolve live role for strict per-user Media Library isolation
  const dbUser = await User.findById(session.sub).select("role").lean();
  const isAdmin = dbUser?.role === "admin";
  const assetOwnerFilter = isAdmin
    ? { $or: [{ userId: session.sub }, { userId: null }, { userId: { $exists: false } }] }
    : { userId: session.sub };

  // 1. Real Media Library metrics + owned connected accounts strictly for THIS user
  const [assets, allAccounts] = await Promise.all([
    VideoAsset.find(assetOwnerFilter).sort({ updatedAt: -1 }).lean(),
    PlatformAccount.find({ userId: session.sub, connected: true })
      .select("+accessToken +refreshToken")
      .sort({ isDefault: -1, updatedAt: -1 }),
  ]);

  const ownedChannelObjectIds = allAccounts.map((a) => a._id);
  const pendingJobs =
    ownedChannelObjectIds.length > 0
      ? await UploadJob.find({
          channelId: { $in: ownedChannelObjectIds },
          status: { $in: ["queued", "processing", "scheduled"] },
        })
          .sort({ scheduledFor: 1, createdAt: -1 })
          .limit(40)
          .lean()
      : [];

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
  const checklists: OverviewChecklistEntry[] = [];

  for (const a of assets) {
    const yt = a.platformStatus?.youtube?.status || "not_uploaded";
    const tt = a.platformStatus?.tiktok?.status || "not_uploaded";
    const fb = a.platformStatus?.facebook?.status || "not_uploaded";
    const all = [yt, tt, fb];

    if (all.includes("uploaded")) uploadedCount += 1;
    else if (all.includes("scheduled")) scheduledCount += 1;
    else if (all.includes("deleted")) deletedCount += 1;
    else notUploadedCount += 1;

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

    if (a.postUploadChecklist && a.postUploadChecklist.youtubeVideoId) {
      checklists.push({
        assetId: a._id.toString(),
        title: a.title,
        mode: a.postUploadChecklist.mode || "video",
        channelName: a.postUploadChecklist.channelName || channelLabel || "YouTube",
        youtubeVideoId: a.postUploadChecklist.youtubeVideoId,
        studioUrl:
          a.postUploadChecklist.studioUrl ||
          `https://studio.youtube.com/video/${a.postUploadChecklist.youtubeVideoId}/edit`,
        relatedVideoTitle: a.postUploadChecklist.relatedVideoTitle || "",
        playlistTitle: a.postUploadChecklist.playlistTitle || "",
        infoCards: (a.postUploadChecklist.infoCards || []).map((c) => ({
          type: c.type || "video",
          label: c.label || "",
          timestamp: c.timestamp || "",
        })),
        endScreenNotes: a.postUploadChecklist.endScreenNotes || "",
        completed: Boolean(a.postUploadChecklist.completed),
        updatedAt: a.postUploadChecklist.updatedAt
          ? new Date(a.postUploadChecklist.updatedAt).toISOString()
          : a.updatedAt
            ? new Date(a.updatedAt).toISOString()
            : new Date().toISOString(),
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
  const ytSyncErrors: string[] = [];

  // 3. Aggregate ALL live YouTube videos across all target YouTube channels (full pagination)
  for (const ytDoc of targetYtDocs) {
    if (!ytDoc.accessToken && !ytDoc.refreshToken) {
      totalSubscribers += Number(ytDoc.subscriberCount || 0);
      totalYouTubeViews += Number(ytDoc.viewCount || 0);
      continue;
    }

    const tokenRes = await ensureFreshChannelToken(ytDoc);
    if (!tokenRes.ok) {
      ytSyncErrors.push(`${ytDoc.accountName}: ${tokenRes.error}`);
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
      ytSyncErrors.push(`${ytDoc.accountName}: ${msg}`);
      totalSubscribers += Number(ytDoc.subscriberCount || 0);
      totalYouTubeViews += Number(ytDoc.viewCount || 0);
    }
  }

  // 4. Aggregate ALL live Facebook Page videos & Reels across connected Facebook Pages
  const facebookVideos: RealFacebookVideo[] = [];
  const fbSyncErrors: string[] = [];
  let totalFacebookFollowers = 0;
  let totalFacebookViews = 0;
  let totalFacebookLikes = 0;
  let totalFacebookComments = 0;
  let totalFacebookShares = 0;

  for (const fbDoc of fbDocs) {
    const pageId = fbDoc.channelId || "";
    const pageToken = decryptSecret(fbDoc.accessToken || "");

    if (!pageId || !pageToken) {
      totalFacebookFollowers += Number(fbDoc.subscriberCount || 0);
      totalFacebookViews += Number(fbDoc.viewCount || 0);
      continue;
    }

    try {
      const [profile, vidsRes] = await Promise.all([
        verifyFacebookPageToken(pageId, pageToken).catch(() => null),
        fetchFacebookPageVideos(pageId, pageToken, fbDoc.accountName, 50),
      ]);

      if (vidsRes.apiError) {
        fbSyncErrors.push(`${fbDoc.accountName}: ${vidsRes.apiError}`);
      }

      if (profile) {
        fbDoc.accountName = profile.name;
        fbDoc.subscriberCount = profile.followersCount;
        totalFacebookFollowers += profile.followersCount;
      } else {
        totalFacebookFollowers += Number(fbDoc.subscriberCount || 0);
      }

      const pageViews = vidsRes.videos.reduce((s, v) => s + Number(v.viewCount || 0), 0);
      fbDoc.videoCount = vidsRes.videos.length;
      fbDoc.viewCount = pageViews;
      fbDoc.lastSyncedAt = new Date();
      await fbDoc.save().catch(() => undefined);

      for (const v of vidsRes.videos) {
        totalFacebookViews += Number(v.viewCount || 0);
        totalFacebookLikes += Number(v.likeCount || 0);
        totalFacebookComments += Number(v.commentCount || 0);
        totalFacebookShares += Number(v.shareCount || 0);
        facebookVideos.push(v);

        if (v.status === "scheduled") {
          scheduledItems.push({
            id: `fb-live-${v.id}`,
            title: v.title,
            platform: "facebook",
            status: "scheduled",
            scheduledFor: v.scheduledFor || v.publishedAt,
            channelName: v.pageName || fbDoc.accountName,
            aspectRatio: v.aspectRatio,
            durationSec: v.durationSec,
            url: v.permalinkUrl,
          });
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to sync Facebook Page.";
      fbSyncErrors.push(`${fbDoc.accountName}: ${msg}`);
      totalFacebookFollowers += Number(fbDoc.subscriberCount || 0);
      totalFacebookViews += Number(fbDoc.viewCount || 0);
    }
  }

  // Deduplicate YouTube videos by ID
  const dedupedYtVideos = Array.from(new Map(youtubeVideos.map((v) => [v.id, v])).values());

  const rankedYouTubeVideos = dedupedYtVideos.map((v) => {
    const viewCount = Number(v.viewCount || 0);
    const likeCount = Number(v.likeCount || 0);
    const commentCount = Number(v.commentCount || 0);
    const engagementRate =
      viewCount > 0 ? Number((((likeCount + commentCount) / viewCount) * 100).toFixed(2)) : 0;
    return {
      ...v,
      platform: "youtube" as const,
      shareCount: 0,
      isShort: v.durationSec > 0 && v.durationSec <= 61,
      engagementRate,
    };
  });

  const rankedFacebookVideos = facebookVideos.map((v) => {
    const viewCount = Number(v.viewCount || 0);
    const likeCount = Number(v.likeCount || 0);
    const commentCount = Number(v.commentCount || 0);
    const shareCount = Number(v.shareCount || 0);
    const engagementRate =
      viewCount > 0
        ? Number((((likeCount + commentCount + shareCount) / viewCount) * 100).toFixed(2))
        : 0;
    return {
      id: v.id,
      pageId: v.pageId,
      platform: "facebook" as const,
      title: v.title,
      thumbnailUrl: v.thumbnailUrl,
      publishedAt: v.publishedAt,
      durationSec: v.durationSec,
      isShort: v.isReel,
      privacyStatus: v.status,
      viewCount,
      likeCount,
      commentCount,
      shareCount,
      engagementRate,
      url: v.permalinkUrl,
      channelTitle: v.pageName || "Facebook Page",
      channelHandle: v.pageId,
    };
  });

  const allVideos = [...rankedYouTubeVideos, ...rankedFacebookVideos].sort(
    (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
  );

  scheduledItems.sort((a, b) => {
    const ta = a.scheduledFor ? new Date(a.scheduledFor).getTime() : 0;
    const tb = b.scheduledFor ? new Date(b.scheduledFor).getTime() : 0;
    return ta - tb;
  });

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
    facebookPages: fbDocs.map((d) => ({
      id: d._id.toString(),
      pageId: d.channelId || "",
      accountName: d.accountName || "Facebook Page",
      handle: d.handle || "",
      followersCount: Number(d.subscriberCount || 0),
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
      totalFacebookLikes,
      totalFacebookComments,
      totalFacebookShares,
      combinedViews: totalYouTubeViews + totalFacebookViews,
      combinedVideos: rankedYouTubeVideos.length + rankedFacebookVideos.length,
      published: uploadedCount,
      scheduled: Math.max(scheduledCount, scheduledItems.length),
      pending: notUploadedCount,
      deleted: deletedCount,
      pendingChecklists: checklists.filter((c) => !c.completed).length,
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
          ytDocs.length > 1 ? `${ytDocs.length} Channels` : ytDocs[0]?.accountName || "",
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
          fbDocs.length > 1 ? `${fbDocs.length} Pages` : fbDocs[0]?.accountName || "",
        handle: fbDocs[0]?.handle || "",
      },
    },
    videos: rankedYouTubeVideos,
    facebookVideos: rankedFacebookVideos,
    allVideos,
    scheduledItems,
    checklists,
    youtubeError: ytSyncErrors.length > 0 ? ytSyncErrors.join(" | ") : null,
    facebookError: fbSyncErrors.length > 0 ? fbSyncErrors.join(" | ") : null,
  });
}
