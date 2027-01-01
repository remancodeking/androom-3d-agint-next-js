import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { resolvePublicMediaUrl } from "@/lib/public-platform";
import { CreatorProfile, PublicVideo, type SitemapStatus } from "@/models";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ items: [], counts: { pending: 0, approved: 0, rejected: 0, total: 0 } });
  }

  await connectDB();

  // STRICTLY SCOPED TO THE LOGGED-IN USER ONLY
  const [videos, channels] = await Promise.all([
    PublicVideo.find({ userId: session.sub })
      .sort({ sitemapRequestedAt: -1, createdAt: -1 })
      .limit(200)
      .lean(),
    CreatorProfile.find({ userId: session.sub }).select("_id displayName handle").lean(),
  ]);

  const channelMap = new Map(channels.map((c) => [c._id.toString(), c]));

  const items = videos.map((v) => {
    const ch = channelMap.get(v.profileId.toString());
    const sitemapStatus: SitemapStatus =
      v.sitemapStatus === "approved" || v.sitemapStatus === "rejected"
        ? v.sitemapStatus
        : "pending_approval";
    return {
      id: v._id.toString(),
      slug: v.slug,
      title: v.title,
      videoType: v.videoType === "short" ? ("short" as const) : ("video" as const),
      status: v.status,
      thumbnailUrl: resolvePublicMediaUrl(v.thumbnailUrl || "", v.thumbnailR2Key || "", v.slug),
      videoUrl: resolvePublicMediaUrl(v.videoUrl || "", v.r2VideoKey || "", v.slug),
      channelName: ch?.displayName || "My Channel",
      channelHandle: ch?.handle || "",
      sitemapStatus,
      inSitemap: Boolean(v.inSitemap && sitemapStatus === "approved" && v.status === "published"),
      sitemapRequestedAt: (v.sitemapRequestedAt || v.createdAt).toISOString(),
      sitemapReviewedAt: v.sitemapReviewedAt ? v.sitemapReviewedAt.toISOString() : null,
      sitemapAdminNote: v.sitemapAdminNote || "",
      createdAt: v.createdAt.toISOString(),
    };
  });

  const counts = {
    pending: items.filter((i) => i.sitemapStatus === "pending_approval").length,
    approved: items.filter((i) => i.sitemapStatus === "approved").length,
    rejected: items.filter((i) => i.sitemapStatus === "rejected").length,
    total: items.length,
  };

  return NextResponse.json({ ok: true, counts, items });
}

export async function POST(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  const body = (await request.json().catch(() => null)) as { videoId?: string } | null;
  const videoId = (body?.videoId || "").trim();
  if (!videoId || !/^[a-f\d]{24}$/i.test(videoId)) {
    return NextResponse.json({ error: "Valid videoId is required." }, { status: 400 });
  }

  await connectDB();

  // STRICT MULTI-TENANT OWNERSHIP CHECK
  const video = await PublicVideo.findOne({ _id: videoId, userId: session.sub });
  if (!video) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }

  video.sitemapStatus = "pending_approval";
  video.inSitemap = false;
  video.sitemapRequestedAt = new Date();
  video.sitemapReviewedAt = null;
  await video.save();

  return NextResponse.json({
    ok: true,
    video: {
      id: video._id.toString(),
      sitemapStatus: video.sitemapStatus,
      inSitemap: video.inSitemap,
      sitemapRequestedAt: video.sitemapRequestedAt.toISOString(),
    },
  });
}
