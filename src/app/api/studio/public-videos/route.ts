import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { hasMeaningfulArticleContent, sanitizeArticleHtml } from "@/lib/html-sanitizer";
import {
  estimateReadingMinutes,
  extractArticleSnippet,
  generateUniqueVideoSlug,
  resolvePublicMediaUrl,
  resolveUserChannelsAndActive,
} from "@/lib/public-platform";
import { extractR2Key, isR2AssetUrlOrKey } from "@/lib/r2Storage";
import {
  ProfileVisitor,
  PublicPlaylist,
  PublicVideo,
  type PublicAspectRatio,
  type PublicVideoStatus,
  type PublicVideoType,
  User,
} from "@/models";

async function requireStudioChannel(request: NextRequest, bodyChannelId?: string) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session?.sub) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (!isDatabaseConfigured()) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: "Database is not configured." }, { status: 503 }),
    };
  }

  await connectDB();
  const user = await User.findById(session.sub).select("_id name email avatarUrl").lean();
  if (!user) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: "User not found." }, { status: 401 }),
    };
  }

  const requestedChannelId =
    (bodyChannelId || "").trim() || request.nextUrl.searchParams.get("channelId") || "";

  const { channels, activeChannel } = await resolveUserChannelsAndActive(
    {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
    },
    requestedChannelId,
  );

  if (requestedChannelId && !channels.some((c) => c._id.toString() === requestedChannelId)) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: "Selected channel does not belong to your account." },
        { status: 403 },
      ),
    };
  }

  return { ok: true as const, session, user, channels, profile: activeChannel };
}

export async function GET(request: NextRequest) {
  const auth = await requireStudioChannel(request);
  if (!auth.ok) return auth.response;

  const { session, channels, profile } = auth;
  const startOfToday = new Date();
  startOfToday.setUTCHours(0, 0, 0, 0);

  // STRICT MULTI-TENANT & PER-CHANNEL ISOLATION
  const [videos, playlists, videoVisitorAgg, totalProfileVisitors, todayVisitors] =
    await Promise.all([
      PublicVideo.find({ userId: session.sub, profileId: profile._id })
        .sort({ updatedAt: -1 })
        .lean(),
      PublicPlaylist.find({ userId: session.sub, profileId: profile._id })
        .sort({ createdAt: -1 })
        .lean(),
      ProfileVisitor.aggregate<{ _id: string; count: number }>([
        { $match: { profileId: profile._id, pageType: "video", videoId: { $ne: null } } },
        { $group: { _id: { $toString: "$videoId" }, count: { $sum: 1 } } },
      ]),
      ProfileVisitor.countDocuments({ profileId: profile._id }),
      ProfileVisitor.countDocuments({
        profileId: profile._id,
        createdAt: { $gte: startOfToday },
      }),
    ]);

  const playlistMap = new Map(playlists.map((p) => [p._id.toString(), p]));
  const visitorCountByVideo = new Map(videoVisitorAgg.map((r) => [r._id, r.count]));

  const serializedVideos = videos.map((v) => {
    const id = v._id.toString();
    const pl = v.playlistId ? playlistMap.get(v.playlistId.toString()) : null;
    const videoType: PublicVideoType = v.videoType === "short" ? "short" : "video";
    return {
      id,
      slug: v.slug,
      title: v.title,
      articleContent: v.articleContent || "",
      articleSnippet: extractArticleSnippet(v.articleContent || ""),
      readingMinutes: estimateReadingMinutes(v.articleContent || ""),
      videoType,
      aspectRatio: v.aspectRatio || (videoType === "short" ? "9:16" : "16:9"),
      r2VideoKey: v.r2VideoKey || "",
      videoUrl: v.videoUrl || "",
      publicStreamUrl: resolvePublicMediaUrl(v.videoUrl || "", v.r2VideoKey || "", v.slug),
      thumbnailUrl: v.thumbnailUrl || "",
      publicThumbnailUrl: resolvePublicMediaUrl(
        v.thumbnailUrl || "",
        v.thumbnailR2Key || "",
        v.slug,
      ),
      thumbnailR2Key: v.thumbnailR2Key || "",
      durationSec: Number(v.durationSec || 0),
      playlistId: v.playlistId ? v.playlistId.toString() : null,
      playlistTitle: pl?.title || null,
      playlistOrder: Number(v.playlistOrder || 0),
      status: v.status,
      isPublic: Boolean(v.isPublic),
      viewsCount: Number(v.viewsCount || 0),
      likesCount: Number(v.likesCount || 0),
      commentsCount: Number(v.commentsCount || 0),
      visitorCount: visitorCountByVideo.get(id) || 0,
      createdAt: v.createdAt.toISOString(),
      updatedAt: v.updatedAt.toISOString(),
    };
  });

  const totalViews = videos.reduce((sum, v) => sum + Number(v.viewsCount || 0), 0);
  const publishedCount = videos.filter((v) => v.status === "published").length;
  const draftCount = videos.filter((v) => v.status === "draft").length;
  const unlistedCount = videos.filter((v) => v.status === "unlisted").length;
  const shortsCount = videos.filter((v) => v.videoType === "short").length;

  return NextResponse.json({
    channels: channels.map((c) => ({
      id: c._id.toString(),
      handle: c.handle,
      r2Folder: c.r2Folder,
      displayName: c.displayName,
      bio: c.bio || "",
      category: c.category || "Education",
      avatarUrl: resolvePublicMediaUrl(c.avatarUrl || "", c.avatarR2Key || ""),
      avatarR2Key: c.avatarR2Key || "",
      bannerUrl: resolvePublicMediaUrl(c.bannerUrl || "", c.bannerR2Key || ""),
      bannerR2Key: c.bannerR2Key || "",
      isDefault: Boolean(c.isDefault),
    })),
    profile: {
      id: profile._id.toString(),
      handle: profile.handle,
      r2Folder: profile.r2Folder,
      displayName: profile.displayName,
      bio: profile.bio || "",
      category: profile.category || "Education",
      avatarUrl: resolvePublicMediaUrl(profile.avatarUrl || "", profile.avatarR2Key || ""),
      avatarR2Key: profile.avatarR2Key || "",
      bannerUrl: resolvePublicMediaUrl(profile.bannerUrl || "", profile.bannerR2Key || ""),
      bannerR2Key: profile.bannerR2Key || "",
    },
    kpis: {
      totalPublicVideos: videos.length,
      publishedCount,
      draftCount,
      unlistedCount,
      shortsCount,
      totalVideoViews: totalViews,
      totalProfileVisitors,
      todayVisitors,
    },
    videos: serializedVideos,
    playlists: playlists.map((p) => ({
      id: p._id.toString(),
      title: p.title,
      description: p.description || "",
      isPublic: Boolean(p.isPublic),
      videoCount: videos.filter((v) => v.playlistId?.toString() === p._id.toString()).length,
      createdAt: p.createdAt.toISOString(),
    })),
  });
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as {
    channelId?: string;
    title?: string;
    articleContent?: string;
    videoType?: PublicVideoType;
    aspectRatio?: PublicAspectRatio;
    r2VideoKey?: string;
    videoUrl?: string;
    thumbnailUrl?: string;
    thumbnailR2Key?: string;
    durationSec?: number;
    playlistId?: string | null;
    playlistOrder?: number;
    status?: PublicVideoStatus;
  } | null;

  const auth = await requireStudioChannel(request, body?.channelId);
  if (!auth.ok) return auth.response;

  const { session, profile } = auth;
  const title = (body?.title || "").trim();
  if (!title) {
    return NextResponse.json({ error: "Video title is required." }, { status: 400 });
  }

  const videoUrl = (body?.videoUrl || "").trim();
  const isExternalNonR2Video =
    /^https?:\/\//i.test(videoUrl) && !isR2AssetUrlOrKey(videoUrl);
  const rawVideoKey = (body?.r2VideoKey || "").trim();
  const r2VideoKey =
    isExternalNonR2Video && !rawVideoKey.startsWith("channels/")
      ? ""
      : rawVideoKey || (isR2AssetUrlOrKey(videoUrl) ? extractR2Key(videoUrl) || "" : "");

  if (!videoUrl && !r2VideoKey) {
    return NextResponse.json(
      { error: "Please attach or upload a video (Cloudflare R2 or MP4 URL)." },
      { status: 400 },
    );
  }

  const thumbnailUrl = (body?.thumbnailUrl || "").trim();
  const isExternalNonR2Thumb =
    /^https?:\/\//i.test(thumbnailUrl) && !isR2AssetUrlOrKey(thumbnailUrl);
  const rawThumbKey = (body?.thumbnailR2Key || "").trim();
  const thumbnailR2Key =
    isExternalNonR2Thumb && !rawThumbKey.startsWith("channels/")
      ? ""
      : rawThumbKey || (isR2AssetUrlOrKey(thumbnailUrl) ? extractR2Key(thumbnailUrl) || "" : "");

  const status: PublicVideoStatus =
    body?.status === "published" || body?.status === "unlisted" ? body.status : "draft";
  const sanitizedArticle = sanitizeArticleHtml(body?.articleContent || "");
  if (status === "published" && !hasMeaningfulArticleContent(sanitizedArticle)) {
    return NextResponse.json(
      { error: "Companion article content is required before publishing a public video." },
      { status: 400 },
    );
  }
  const videoType: PublicVideoType = body?.videoType === "short" ? "short" : "video";
  const aspectRatio: PublicAspectRatio =
    body?.aspectRatio === "9:16" || body?.aspectRatio === "1:1" || body?.aspectRatio === "16:9"
      ? body.aspectRatio
      : videoType === "short"
        ? "9:16"
        : "16:9";

  // Verify playlist ownership strictly within THIS channel & user
  let verifiedPlaylistId: string | null = null;
  if (body?.playlistId && /^[a-f\d]{24}$/i.test(body.playlistId)) {
    const ownedPlaylist = await PublicPlaylist.findOne({
      _id: body.playlistId,
      userId: session.sub,
      profileId: profile._id,
    })
      .select("_id")
      .lean();
    if (!ownedPlaylist) {
      return NextResponse.json(
        { error: "Selected playlist does not belong to this channel." },
        { status: 403 },
      );
    }
    verifiedPlaylistId = ownedPlaylist._id.toString();
  }

  const slug = await generateUniqueVideoSlug(title);
  const resolvedStreamUrl = r2VideoKey
    ? `/api/public/media?key=${encodeURIComponent(r2VideoKey)}`
    : videoUrl;
  const resolvedThumbUrl = thumbnailR2Key
    ? `/api/public/media?key=${encodeURIComponent(thumbnailR2Key)}`
    : thumbnailUrl;

  const created = await PublicVideo.create({
    userId: session.sub,
    profileId: profile._id,
    slug,
    title,
    articleContent: sanitizedArticle,
    videoType,
    aspectRatio,
    r2VideoKey,
    videoUrl: resolvedStreamUrl,
    thumbnailUrl: resolvedThumbUrl,
    thumbnailR2Key,
    durationSec: Math.max(0, Number(body?.durationSec || 0)),
    playlistId: verifiedPlaylistId,
    playlistOrder: Number(body?.playlistOrder || 0),
    status,
    isPublic: status === "published",
    sitemapStatus: "pending_approval",
    inSitemap: false,
    sitemapRequestedAt: new Date(),
    sitemapReviewedAt: null,
    sitemapReviewedBy: null,
    sitemapAdminNote: "",
    viewsCount: 0,
    likesCount: 0,
    commentsCount: 0,
  });

  return NextResponse.json(
    {
      ok: true,
      video: {
        id: created._id.toString(),
        slug: created.slug,
        title: created.title,
        videoType: created.videoType,
        status: created.status,
        isPublic: created.isPublic,
        r2VideoKey: created.r2VideoKey,
        thumbnailR2Key: created.thumbnailR2Key,
      },
    },
    { status: 201 },
  );
}
