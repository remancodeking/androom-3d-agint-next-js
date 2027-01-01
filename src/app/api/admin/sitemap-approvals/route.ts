import { NextResponse, type NextRequest } from "next/server";
import { SITE_CONFIG } from "@/config/siteConfig";
import { requireAdminApi } from "@/lib/admin-guard";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  getDefaultSitemapUrl,
  getGscConfigStatusAsync,
  submitGscSitemap,
} from "@/lib/google-search-console";
import { resolvePublicMediaUrl } from "@/lib/public-platform";
import { CreatorProfile, PublicVideo, User, type SitemapStatus } from "@/models";

export async function GET(request: NextRequest) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  }

  await connectDB();

  const statusParam = (request.nextUrl.searchParams.get("status") || "pending_approval").toLowerCase();
  const q = (request.nextUrl.searchParams.get("q") || "").trim().toLowerCase();

  const [allVideos, pendingCount, approvedCount, rejectedCount] = await Promise.all([
    PublicVideo.find({})
      .sort({ sitemapRequestedAt: -1, createdAt: -1 })
      .limit(300)
      .lean(),
    PublicVideo.countDocuments({
      $or: [{ sitemapStatus: "pending_approval" }, { sitemapStatus: { $exists: false } }],
    }),
    PublicVideo.countDocuments({ sitemapStatus: "approved", inSitemap: true }),
    PublicVideo.countDocuments({ sitemapStatus: "rejected" }),
  ]);

  const profileIds = Array.from(new Set(allVideos.map((v) => v.profileId.toString())));
  const userIds = Array.from(new Set(allVideos.map((v) => v.userId.toString())));

  const [profiles, users] = await Promise.all([
    profileIds.length > 0 ? CreatorProfile.find({ _id: { $in: profileIds } }).lean() : [],
    userIds.length > 0 ? User.find({ _id: { $in: userIds } }).select("_id name email").lean() : [],
  ]);

  const profileMap = new Map(profiles.map((p) => [p._id.toString(), p]));
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  const baseUrl = SITE_CONFIG.siteUrl.replace(/\/+$/, "");

  const rows = allVideos
    .map((v) => {
      const ch = profileMap.get(v.profileId.toString());
      const uploader = userMap.get(v.userId.toString());
      const sitemapStatus: SitemapStatus =
        v.sitemapStatus === "approved" || v.sitemapStatus === "rejected"
          ? v.sitemapStatus
          : "pending_approval";
      const videoType = v.videoType === "short" ? ("short" as const) : ("video" as const);
      const publicPath =
        videoType === "short" ? `/shorts/${v.slug}` : `/watch/${v.slug}`;

      return {
        id: v._id.toString(),
        slug: v.slug,
        title: v.title,
        videoType,
        status: v.status,
        isPublic: Boolean(v.isPublic),
        publicPath,
        publicUrl: `${baseUrl}${publicPath}`,
        thumbnailUrl: resolvePublicMediaUrl(v.thumbnailUrl || "", v.thumbnailR2Key || "", v.slug),
        videoUrl: resolvePublicMediaUrl(v.videoUrl || "", v.r2VideoKey || "", v.slug),
        channelName: ch?.displayName || "Unknown",
        channelHandle: ch?.handle || "",
        uploaderName: uploader?.name || "Unknown",
        uploaderEmail: uploader?.email || "",
        sitemapStatus,
        inSitemap: Boolean(v.inSitemap && sitemapStatus === "approved"),
        sitemapRequestedAt: (v.sitemapRequestedAt || v.createdAt).toISOString(),
        sitemapReviewedAt: v.sitemapReviewedAt ? v.sitemapReviewedAt.toISOString() : null,
        sitemapAdminNote: v.sitemapAdminNote || "",
        viewsCount: Number(v.viewsCount || 0),
        createdAt: v.createdAt.toISOString(),
      };
    })
    .filter((row) => {
      if (statusParam !== "all" && row.sitemapStatus !== statusParam) return false;
      if (q) {
        const hay = `${row.title} ${row.channelName} ${row.channelHandle} ${row.uploaderEmail} ${row.slug}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

  return NextResponse.json({
    ok: true,
    gscConfigured: (await getGscConfigStatusAsync()).configured,
    counts: {
      pending_approval: pendingCount,
      approved: approvedCount,
      rejected: rejectedCount,
      all: allVideos.length,
    },
    items: rows,
  });
}

export async function PATCH(request: NextRequest) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  }

  const body = (await request.json().catch(() => null)) as {
    videoId?: string;
    action?: "approve" | "reject";
    adminNote?: string;
    resubmitSitemap?: boolean;
    siteUrl?: string;
  } | null;

  const videoId = (body?.videoId || "").trim();
  if (!videoId || !/^[a-f\d]{24}$/i.test(videoId)) {
    return NextResponse.json({ error: "Valid videoId is required." }, { status: 400 });
  }
  if (body?.action !== "approve" && body?.action !== "reject") {
    return NextResponse.json({ error: "Action must be 'approve' or 'reject'." }, { status: 400 });
  }

  await connectDB();

  const video = await PublicVideo.findById(videoId);
  if (!video) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }

  const approved = body.action === "approve";
  video.sitemapStatus = approved ? "approved" : "rejected";
  video.inSitemap = approved;
  video.sitemapReviewedAt = new Date();
  video.sitemapReviewedBy = guard.session.sub as unknown as typeof video.sitemapReviewedBy;
  video.sitemapAdminNote = (body.adminNote || "").trim().slice(0, 600);
  await video.save();

  let gscPing: { attempted: boolean; ok: boolean; message: string } = {
    attempted: false,
    ok: false,
    message: "",
  };

  if (approved && body.resubmitSitemap) {
    gscPing.attempted = true;
    const gscConfig = await getGscConfigStatusAsync();
    if (!gscConfig.configured) {
      gscPing.message = "Approved in /sitemap.xml (GSC credentials not configured for auto-submit).";
    } else {
      try {
        const res = await submitGscSitemap(getDefaultSitemapUrl(), body.siteUrl);
        gscPing.ok = true;
        gscPing.message = `Resubmitted ${res.feedpath} to Google Search Console.`;
      } catch (err) {
        gscPing.message =
          err instanceof Error ? err.message : "Approved in /sitemap.xml, but GSC ping failed.";
      }
    }
  }

  return NextResponse.json({
    ok: true,
    video: {
      id: video._id.toString(),
      slug: video.slug,
      sitemapStatus: video.sitemapStatus,
      inSitemap: video.inSitemap,
      sitemapReviewedAt: video.sitemapReviewedAt.toISOString(),
      sitemapAdminNote: video.sitemapAdminNote,
    },
    gscPing,
  });
}
