import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { resolvePublicMediaUrl } from "@/lib/public-platform";
import {
  ChannelSubscription,
  CreatorProfile,
  ProfileVisitor,
  PublicVideo,
  User,
} from "@/models";

export async function GET(request: NextRequest) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  }

  await connectDB();

  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setUTCHours(0, 0, 0, 0);
  const fourteenDaysAgo = new Date(startOfToday.getTime() - 13 * 86400 * 1000);

  const [
    totalUsers,
    adminUsers,
    suspendedUsers,
    totalChannels,
    totalPublicVideos,
    totalShorts,
    totalProfileVisitors,
    pendingSitemapApprovals,
    approvedInSitemap,
    rejectedSitemap,
    viewsAgg,
    dailySignupsAgg,
    dailyUploadsAgg,
    dailyVisitorsAgg,
    topVideosRaw,
    channelsRaw,
    videoStatsByChannelAgg,
    subsByChannelAgg,
  ] = await Promise.all([
    User.countDocuments({}),
    User.countDocuments({ role: "admin" }),
    User.countDocuments({ accountStatus: "suspended" }),
    CreatorProfile.countDocuments({}),
    PublicVideo.countDocuments({}),
    PublicVideo.countDocuments({ videoType: "short" }),
    ProfileVisitor.countDocuments({}),
    PublicVideo.countDocuments({
      $or: [{ sitemapStatus: "pending_approval" }, { sitemapStatus: { $exists: false } }],
    }),
    PublicVideo.countDocuments({ sitemapStatus: "approved", inSitemap: true }),
    PublicVideo.countDocuments({ sitemapStatus: "rejected" }),
    PublicVideo.aggregate<{ _id: null; totalViews: number; totalLikes: number; totalComments: number }>([
      {
        $group: {
          _id: null,
          totalViews: { $sum: { $ifNull: ["$viewsCount", 0] } },
          totalLikes: { $sum: { $ifNull: ["$likesCount", 0] } },
          totalComments: { $sum: { $ifNull: ["$commentsCount", 0] } },
        },
      },
    ]),
    User.aggregate<{ _id: string; count: number }>([
      { $match: { createdAt: { $gte: fourteenDaysAgo } } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
          count: { $sum: 1 },
        },
      },
    ]),
    PublicVideo.aggregate<{ _id: string; count: number }>([
      { $match: { createdAt: { $gte: fourteenDaysAgo } } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
          count: { $sum: 1 },
        },
      },
    ]),
    ProfileVisitor.aggregate<{ _id: string; count: number }>([
      { $match: { createdAt: { $gte: fourteenDaysAgo } } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
          count: { $sum: 1 },
        },
      },
    ]),
    PublicVideo.find({})
      .sort({ viewsCount: -1, createdAt: -1 })
      .limit(12)
      .lean(),
    CreatorProfile.find({}).lean(),
    PublicVideo.aggregate<{
      _id: string;
      videoCount: number;
      totalViews: number;
      totalLikes: number;
    }>([
      {
        $group: {
          _id: { $toString: "$profileId" },
          videoCount: { $sum: 1 },
          totalViews: { $sum: { $ifNull: ["$viewsCount", 0] } },
          totalLikes: { $sum: { $ifNull: ["$likesCount", 0] } },
        },
      },
    ]),
    ChannelSubscription.aggregate<{ _id: string; subs: number }>([
      { $group: { _id: { $toString: "$channelId" }, subs: { $sum: 1 } } },
    ]),
  ]);

  const dailyMap = new Map<
    string,
    { date: string; signups: number; uploads: number; visitors: number }
  >();
  for (let i = 0; i < 14; i += 1) {
    const d = new Date(fourteenDaysAgo.getTime() + i * 86400 * 1000);
    const key = d.toISOString().slice(0, 10);
    dailyMap.set(key, { date: key, signups: 0, uploads: 0, visitors: 0 });
  }
  for (const r of dailySignupsAgg) {
    const b = dailyMap.get(r._id);
    if (b) b.signups = r.count;
  }
  for (const r of dailyUploadsAgg) {
    const b = dailyMap.get(r._id);
    if (b) b.uploads = r.count;
  }
  for (const r of dailyVisitorsAgg) {
    const b = dailyMap.get(r._id);
    if (b) b.visitors = r.count;
  }

  const userIds = Array.from(
    new Set([
      ...channelsRaw.map((c) => c.userId.toString()),
      ...topVideosRaw.map((v) => v.userId.toString()),
    ]),
  );
  const usersRaw = userIds.length
    ? await User.find({ _id: { $in: userIds } }).select("_id name email").lean()
    : [];
  const userMap = new Map(usersRaw.map((u) => [u._id.toString(), u]));
  const channelMap = new Map(channelsRaw.map((c) => [c._id.toString(), c]));
  const statsByCh = new Map(videoStatsByChannelAgg.map((s) => [s._id, s]));
  const subsByCh = new Map(subsByChannelAgg.map((s) => [s._id, s.subs]));

  const topChannels = channelsRaw
    .map((ch) => {
      const id = ch._id.toString();
      const st = statsByCh.get(id);
      const owner = userMap.get(ch.userId.toString());
      return {
        id,
        handle: ch.handle,
        displayName: ch.displayName,
        avatarUrl: resolvePublicMediaUrl(ch.avatarUrl || "", ch.avatarR2Key || ""),
        ownerName: owner?.name || "Unknown",
        ownerEmail: owner?.email || "",
        subscribersCount: Math.max(Number(ch.subscribersCount || 0), subsByCh.get(id) || 0),
        videoCount: st?.videoCount || 0,
        totalViews: st?.totalViews || 0,
        totalLikes: st?.totalLikes || 0,
      };
    })
    .sort((a, b) => b.totalViews - a.totalViews || b.subscribersCount - a.subscribersCount)
    .slice(0, 12);

  const topVideos = topVideosRaw.map((v) => {
    const ch = channelMap.get(v.profileId.toString());
    const owner = userMap.get(v.userId.toString());
    return {
      id: v._id.toString(),
      slug: v.slug,
      title: v.title,
      videoType: v.videoType === "short" ? ("short" as const) : ("video" as const),
      status: v.status,
      sitemapStatus: v.sitemapStatus || "pending_approval",
      inSitemap: Boolean(v.inSitemap),
      thumbnailUrl: resolvePublicMediaUrl(v.thumbnailUrl || "", v.thumbnailR2Key || "", v.slug),
      videoUrl: resolvePublicMediaUrl(v.videoUrl || "", v.r2VideoKey || "", v.slug),
      viewsCount: Number(v.viewsCount || 0),
      likesCount: Number(v.likesCount || 0),
      commentsCount: Number(v.commentsCount || 0),
      channelName: ch?.displayName || "Unknown",
      channelHandle: ch?.handle || "",
      uploaderEmail: owner?.email || "",
      createdAt: v.createdAt.toISOString(),
    };
  });

  const totals = viewsAgg[0] || { totalViews: 0, totalLikes: 0, totalComments: 0 };

  return NextResponse.json({
    ok: true,
    kpis: {
      totalUsers,
      adminUsers,
      activeUsers: Math.max(0, totalUsers - suspendedUsers),
      suspendedUsers,
      totalChannels,
      totalPublicVideos,
      totalLongVideos: Math.max(0, totalPublicVideos - totalShorts),
      totalShorts,
      totalViews: totals.totalViews,
      totalLikes: totals.totalLikes,
      totalComments: totals.totalComments,
      totalProfileVisitors,
      pendingSitemapApprovals,
      approvedInSitemap,
      rejectedSitemap,
    },
    dailyTrends: Array.from(dailyMap.values()),
    topChannels,
    topVideos,
  });
}
