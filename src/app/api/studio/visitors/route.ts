import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { resolveUserChannelsAndActive } from "@/lib/public-platform";
import { ChannelSubscription, ProfileVisitor, PublicVideo, User } from "@/models";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  }

  await connectDB();
  const user = await User.findById(session.sub).select("_id name email avatarUrl").lean();
  if (!user) {
    return NextResponse.json({ error: "User not found." }, { status: 401 });
  }

  const requestedChannelId = request.nextUrl.searchParams.get("channelId") || "";
  const { channels, activeChannel: profile } = await resolveUserChannelsAndActive(
    {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
    },
    requestedChannelId,
  );

  if (requestedChannelId && !channels.some((c) => c._id.toString() === requestedChannelId)) {
    return NextResponse.json({ error: "Channel not found." }, { status: 403 });
  }

  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setUTCHours(0, 0, 0, 0);
  const fourteenDaysAgo = new Date(startOfToday.getTime() - 13 * 86400 * 1000);

  const [
    profilePageVisitors,
    videoPageVisitors,
    todayProfileVisitors,
    todayVideoVisitors,
    uniqueSessionsAgg,
    dailyAgg,
    perVideoAgg,
    referrerAgg,
    ownedVideos,
    subscribersCount,
    newSubscribers14d,
  ] = await Promise.all([
    ProfileVisitor.countDocuments({ profileId: profile._id, pageType: "profile" }),
    ProfileVisitor.countDocuments({ profileId: profile._id, pageType: "video" }),
    ProfileVisitor.countDocuments({
      profileId: profile._id,
      pageType: "profile",
      createdAt: { $gte: startOfToday },
    }),
    ProfileVisitor.countDocuments({
      profileId: profile._id,
      pageType: "video",
      createdAt: { $gte: startOfToday },
    }),
    ProfileVisitor.distinct("visitorSessionId", { profileId: profile._id }),
    ProfileVisitor.aggregate<{
      _id: { day: string; pageType: "profile" | "video" };
      count: number;
    }>([
      {
        $match: {
          profileId: profile._id,
          createdAt: { $gte: fourteenDaysAgo },
        },
      },
      {
        $group: {
          _id: {
            day: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
            pageType: "$pageType",
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { "_id.day": 1 } },
    ]),
    ProfileVisitor.aggregate<{ _id: string; visitors: number }>([
      {
        $match: {
          profileId: profile._id,
          pageType: "video",
          videoId: { $ne: null },
        },
      },
      {
        $group: {
          _id: { $toString: "$videoId" },
          visitors: { $sum: 1 },
        },
      },
      { $sort: { visitors: -1 } },
      { $limit: 15 },
    ]),
    ProfileVisitor.aggregate<{ _id: string; count: number }>([
      { $match: { profileId: profile._id } },
      { $group: { _id: { $ifNull: ["$referrer", "direct"] }, count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 8 },
    ]),
    PublicVideo.find({ userId: session.sub, profileId: profile._id })
      .select("_id slug title videoType viewsCount likesCount commentsCount status")
      .sort({ viewsCount: -1 })
      .lean(),
    ChannelSubscription.countDocuments({ channelId: profile._id }),
    ChannelSubscription.countDocuments({
      channelId: profile._id,
      createdAt: { $gte: fourteenDaysAgo },
    }),
  ]);

  const dailyMap = new Map<
    string,
    { date: string; profileVisitors: number; videoVisitors: number; total: number }
  >();
  for (let i = 0; i < 14; i += 1) {
    const d = new Date(fourteenDaysAgo.getTime() + i * 86400 * 1000);
    const key = d.toISOString().slice(0, 10);
    dailyMap.set(key, { date: key, profileVisitors: 0, videoVisitors: 0, total: 0 });
  }
  for (const row of dailyAgg) {
    const bucket = dailyMap.get(row._id.day);
    if (!bucket) continue;
    if (row._id.pageType === "profile") bucket.profileVisitors += row.count;
    else bucket.videoVisitors += row.count;
    bucket.total = bucket.profileVisitors + bucket.videoVisitors;
  }

  const visitorsByVideo = new Map(perVideoAgg.map((r) => [r._id, r.visitors]));
  const totalViews = ownedVideos.reduce((s, v) => s + Number(v.viewsCount || 0), 0);
  const totalLikes = ownedVideos.reduce((s, v) => s + Number(v.likesCount || 0), 0);
  const totalComments = ownedVideos.reduce((s, v) => s + Number(v.commentsCount || 0), 0);

  const topVideos = ownedVideos.slice(0, 15).map((v) => {
    const id = v._id.toString();
    return {
      id,
      slug: v.slug,
      title: v.title,
      videoType: v.videoType === "short" ? ("short" as const) : ("video" as const),
      status: v.status,
      viewsCount: Number(v.viewsCount || 0),
      likesCount: Number(v.likesCount || 0),
      commentsCount: Number(v.commentsCount || 0),
      visitorsCount: visitorsByVideo.get(id) || 0,
    };
  });

  return NextResponse.json({
    profileId: profile._id.toString(),
    handle: profile.handle,
    summary: {
      totalVisitors: profilePageVisitors + videoPageVisitors,
      profilePageVisitors,
      videoPageVisitors,
      todayTotal: todayProfileVisitors + todayVideoVisitors,
      todayProfileVisitors,
      todayVideoVisitors,
      uniqueVisitors: uniqueSessionsAgg.length,
      subscribersCount,
      newSubscribers14d,
      totalViews,
      totalLikes,
      totalComments,
    },
    daily: Array.from(dailyMap.values()),
    topVideos,
    referrers: referrerAgg.map((r) => ({
      source: r._id || "direct",
      count: r.count,
    })),
  });
}
