import { NextResponse, type NextRequest } from "next/server";
import { SITE_CONFIG } from "@/config/siteConfig";
import { authenticateApiKey } from "@/lib/api-auth";
import { hasMeaningfulArticleContent, sanitizeArticleHtml } from "@/lib/html-sanitizer";
import {
  generateUniqueVideoSlug,
  resolvePublicMediaUrl,
  resolveUserChannelsAndActive,
} from "@/lib/public-platform";
import { extractR2Key, getChannelR2Folder, isR2AssetUrlOrKey, r2Storage } from "@/lib/r2Storage";
import {
  ActivityLog,
  PublicPlaylist,
  PublicVideo,
  User,
  VideoAsset,
  type PublicAspectRatio,
  type PublicVideoStatus,
  type PublicVideoType,
} from "@/models";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * GET /api/v1/public-videos
 * Lists Vidbrix Public Videos owned by the API key creator (requires `vidbrix:publish` or `analytics:read`).
 */
export async function GET(request: NextRequest) {
  const auth = await authenticateApiKey(request, "vidbrix:publish");
  if (!auth.ok) return auth.response;

  const ownerId = auth.apiKey.createdBy.toString();
  const handleParam = (request.nextUrl.searchParams.get("handle") || "").trim().toLowerCase();
  const channelIdParam = (
    request.nextUrl.searchParams.get("vidbrix_channel_id") ||
    request.nextUrl.searchParams.get("channel_id") ||
    ""
  ).trim();

  const user = await User.findById(ownerId).select("_id name email avatarUrl").lean();
  if (!user) {
    return NextResponse.json({ error: "API key owner account not found." }, { status: 404 });
  }

  const { channels } = await resolveUserChannelsAndActive(
    {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
    },
    channelIdParam,
  );

  let targetProfileId: string | null = null;
  if (channelIdParam) {
    const found = channels.find((c) => c._id.toString() === channelIdParam);
    if (!found) {
      return NextResponse.json(
        { error: "Selected Vidbrix channel does not belong to this API key owner." },
        { status: 403 },
      );
    }
    targetProfileId = found._id.toString();
  } else if (handleParam) {
    const cleanHandle = handleParam.replace(/^@+/, "");
    const found = channels.find((c) => c.handle.toLowerCase() === cleanHandle);
    if (!found) {
      return NextResponse.json(
        { error: `Vidbrix channel "@${cleanHandle}" does not belong to this API key owner.` },
        { status: 403 },
      );
    }
    targetProfileId = found._id.toString();
  }

  const filter = targetProfileId
    ? { userId: ownerId, profileId: targetProfileId }
    : { userId: ownerId };

  const videos = await PublicVideo.find(filter).sort({ createdAt: -1 }).limit(100).lean();

  return NextResponse.json({
    ok: true,
    channels: channels.map((c) => ({
      vidbrix_channel_id: c._id.toString(),
      handle: c.handle,
      display_name: c.displayName,
      r2_folder: c.r2Folder,
    })),
    videos: videos.map((v) => ({
      id: v._id.toString(),
      slug: v.slug,
      title: v.title,
      video_type: v.videoType,
      status: v.status,
      is_public: v.isPublic,
      sitemap_status: v.sitemapStatus,
      watch_url: `${SITE_CONFIG.siteUrl}/${v.videoType === "short" ? "shorts" : "watch"}/${v.slug}`,
      stream_url: resolvePublicMediaUrl(v.videoUrl || "", v.r2VideoKey || "", v.slug),
      thumbnail_url: resolvePublicMediaUrl(v.thumbnailUrl || "", v.thumbnailR2Key || "", v.slug),
      views: v.viewsCount || 0,
      created_at: v.createdAt ? new Date(v.createdAt).toISOString() : null,
    })),
  });
}

/**
 * POST /api/v1/public-videos
 * Automated upload & publish endpoint for Vidbrix Public Videos & Shorts with XSS-sanitized HTML articles.
 * Requires API key scope: `vidbrix:publish`.
 *
 * Accepts either:
 *  - multipart/form-data (`file`, optional `thumbnail`, `title`, `article_html`, `vidbrix_channel_id` or `vidbrix_handle`, `video_type`, `status`, `duration_sec`, `playlist_id`)
 *  - application/json (`asset_id` or `r2_video_key` or `video_url`, optional `r2_thumbnail_key`/`thumbnail_url`, `title`, `article_html`, `vidbrix_channel_id` or `vidbrix_handle`, `video_type`, `status`, `duration_sec`, `playlist_id`)
 */
export async function POST(request: NextRequest) {
  const auth = await authenticateApiKey(request, "vidbrix:publish");
  if (!auth.ok) return auth.response;

  const ownerId = auth.apiKey.createdBy.toString();
  const user = await User.findById(ownerId).select("_id name email avatarUrl").lean();
  if (!user) {
    return NextResponse.json({ error: "API key owner account not found." }, { status: 404 });
  }

  const contentType = request.headers.get("content-type") || "";

  let title = "";
  let rawArticleHtml = "";
  let videoType: PublicVideoType = "video";
  let aspectRatio: PublicAspectRatio | "" = "";
  let status: PublicVideoStatus = "published";
  let durationSec = 0;
  let playlistId = "";
  let vidbrixChannelId = "";
  let vidbrixHandle = "";
  let assetId = "";
  let videoUrl = "";
  let r2VideoKey = "";
  let thumbnailUrl = "";
  let thumbnailR2Key = "";
  let videoFile: File | null = null;
  let thumbFile: File | null = null;

  if (contentType.includes("multipart/form-data")) {
    const fd = await request.formData();
    title = String(fd.get("title") || "").trim();
    rawArticleHtml = String(fd.get("article_html") || fd.get("articleContent") || fd.get("article") || "");
    const vt = String(fd.get("video_type") || fd.get("videoType") || "video").toLowerCase();
    videoType = vt === "short" ? "short" : "video";
    const ar = String(fd.get("aspect_ratio") || fd.get("aspectRatio") || "");
    if (ar === "16:9" || ar === "9:16" || ar === "1:1") aspectRatio = ar;
    const st = String(fd.get("status") || "published").toLowerCase();
    status = st === "draft" || st === "unlisted" ? st : "published";
    durationSec = Math.max(0, Number(fd.get("duration_sec") || fd.get("durationSec") || 0) || 0);
    playlistId = String(fd.get("playlist_id") || fd.get("playlistId") || "").trim();
    vidbrixChannelId = String(fd.get("vidbrix_channel_id") || fd.get("channelId") || "").trim();
    vidbrixHandle = String(fd.get("vidbrix_handle") || fd.get("handle") || "").trim();
    assetId = String(fd.get("asset_id") || "").trim();
    videoUrl = String(fd.get("video_url") || "").trim();
    r2VideoKey = String(fd.get("r2_video_key") || "").trim();
    thumbnailUrl = String(fd.get("thumbnail_url") || "").trim();
    thumbnailR2Key = String(fd.get("r2_thumbnail_key") || "").trim();
    const f = fd.get("file");
    if (f instanceof File && f.size > 0) videoFile = f;
    const t = fd.get("thumbnail");
    if (t instanceof File && t.size > 0) thumbFile = t;
  } else {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    title = String(body.title || "").trim();
    rawArticleHtml = String(body.article_html || body.articleContent || body.article || "");
    const vt = String(body.video_type || body.videoType || "video").toLowerCase();
    videoType = vt === "short" ? "short" : "video";
    const ar = String(body.aspect_ratio || body.aspectRatio || "");
    if (ar === "16:9" || ar === "9:16" || ar === "1:1") aspectRatio = ar;
    const st = String(body.status || "published").toLowerCase();
    status = st === "draft" || st === "unlisted" ? st : "published";
    durationSec = Math.max(0, Number(body.duration_sec || body.durationSec || 0) || 0);
    playlistId = String(body.playlist_id || body.playlistId || "").trim();
    vidbrixChannelId = String(body.vidbrix_channel_id || body.channelId || "").trim();
    vidbrixHandle = String(body.vidbrix_handle || body.handle || "").trim();
    assetId = String(body.asset_id || "").trim();
    videoUrl = String(body.video_url || "").trim();
    r2VideoKey = String(body.r2_video_key || "").trim();
    thumbnailUrl = String(body.thumbnail_url || "").trim();
    thumbnailR2Key = String(body.r2_thumbnail_key || "").trim();
  }

  if (!title) {
    return NextResponse.json({ error: "Video `title` is required." }, { status: 400 });
  }

  // Strictly sanitize HTML & enforce required article before publishing
  const sanitizedArticle = sanitizeArticleHtml(rawArticleHtml);
  if (status === "published" && !hasMeaningfulArticleContent(sanitizedArticle)) {
    return NextResponse.json(
      {
        error:
          "Non-empty `article_html` companion article content is required when publishing a public video.",
      },
      { status: 400 },
    );
  }

  // Resolve Vidbrix channel strictly owned by the API key creator
  const { channels, activeChannel } = await resolveUserChannelsAndActive(
    {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
    },
    vidbrixChannelId,
  );

  let targetChannel = activeChannel;
  if (vidbrixChannelId) {
    const matched = channels.find((c) => c._id.toString() === vidbrixChannelId);
    if (!matched) {
      return NextResponse.json(
        { error: "Selected `vidbrix_channel_id` does not belong to this API key owner." },
        { status: 403 },
      );
    }
    targetChannel = matched;
  } else if (vidbrixHandle) {
    const cleanHandle = vidbrixHandle.replace(/^@+/, "").toLowerCase();
    const matched = channels.find((c) => c.handle.toLowerCase() === cleanHandle);
    if (!matched) {
      return NextResponse.json(
        { error: `Vidbrix channel "@${cleanHandle}" does not belong to this API key owner.` },
        { status: 403 },
      );
    }
    targetChannel = matched;
  }

  // Optional Media Library asset lookup (strictly owned by API key creator, or legacy unassigned for admin)
  const ownerRole = (await User.findById(ownerId).select("role").lean())?.role;
  const assetOwnerFilter =
    ownerRole === "admin"
      ? { $or: [{ userId: ownerId }, { userId: null }, { userId: { $exists: false } }] }
      : { userId: ownerId };

  if (assetId && /^[a-f\d]{24}$/i.test(assetId)) {
    const asset = await VideoAsset.findOne({ $and: [{ _id: assetId }, assetOwnerFilter] }).lean();
    if (!asset) {
      return NextResponse.json(
        { error: "Specified `asset_id` was not found in your Media Library." },
        { status: 404 },
      );
    }
    if (!r2VideoKey && asset.cloudinaryPublicId) r2VideoKey = asset.cloudinaryPublicId;
    if (!videoUrl && asset.cloudinaryUrl) videoUrl = asset.cloudinaryUrl;
    if (!thumbnailR2Key && asset.thumbnailPublicId) thumbnailR2Key = asset.thumbnailPublicId;
    if (!thumbnailUrl && asset.thumbnailUrl) thumbnailUrl = asset.thumbnailUrl;
    if (!durationSec && asset.durationSec) durationSec = asset.durationSec;
    if (!aspectRatio && (asset.aspectRatio === "9:16" || asset.aspectRatio === "16:9")) {
      aspectRatio = asset.aspectRatio;
    }
  } else if (r2VideoKey && !thumbnailR2Key && !thumbnailUrl && !thumbFile) {
    // Auto-attach thumbnail from matching Media Library asset if one exists
    const matchingAsset = await VideoAsset.findOne({
      $and: [{ cloudinaryPublicId: r2VideoKey }, assetOwnerFilter],
    })
      .select("thumbnailPublicId thumbnailUrl durationSec aspectRatio")
      .lean();
    if (matchingAsset) {
      if (matchingAsset.thumbnailPublicId) thumbnailR2Key = matchingAsset.thumbnailPublicId;
      if (matchingAsset.thumbnailUrl) thumbnailUrl = matchingAsset.thumbnailUrl;
      if (!durationSec && matchingAsset.durationSec) durationSec = matchingAsset.durationSec;
    }
  }

  // Direct multipart MP4 upload to channels/{r2Folder}/{videos|shorts}/
  if (videoFile) {
    if (!r2Storage.isConfigured()) {
      return NextResponse.json(
        { error: "Cloudflare R2 storage is not configured on the server." },
        { status: 503 },
      );
    }
    const kind = videoType === "short" ? "short" : "video";
    const uploaded = await r2Storage.upload({
      buffer: await videoFile.arrayBuffer(),
      filename: videoFile.name || `${title}.mp4`,
      mimeType: videoFile.type || "video/mp4",
      folder: getChannelR2Folder(targetChannel.r2Folder, kind),
      resourceType: "video",
      context: {
        owner_user_id: ownerId,
        channel_id: targetChannel._id.toString(),
        channel_folder: targetChannel.r2Folder,
        asset_kind: kind,
      },
    });
    r2VideoKey = uploaded.key;
    videoUrl = `/api/public/media?key=${encodeURIComponent(uploaded.key)}`;
  }

  // Direct multipart thumbnail upload to channels/{r2Folder}/thumbnails/
  if (thumbFile) {
    if (!r2Storage.isConfigured()) {
      return NextResponse.json(
        { error: "Cloudflare R2 storage is not configured on the server." },
        { status: 503 },
      );
    }
    const uploadedThumb = await r2Storage.upload({
      buffer: await thumbFile.arrayBuffer(),
      filename: thumbFile.name || "thumbnail.jpg",
      mimeType: thumbFile.type || "image/jpeg",
      folder: getChannelR2Folder(targetChannel.r2Folder, "thumbnail"),
      resourceType: "image",
      context: {
        owner_user_id: ownerId,
        channel_id: targetChannel._id.toString(),
        channel_folder: targetChannel.r2Folder,
        asset_kind: "thumbnail",
      },
    });
    thumbnailR2Key = uploadedThumb.key;
    thumbnailUrl = `/api/public/media?key=${encodeURIComponent(uploadedThumb.key)}`;
  }

  if (!r2VideoKey && videoUrl && isR2AssetUrlOrKey(videoUrl)) {
    r2VideoKey = extractR2Key(videoUrl) || "";
  }
  if (!thumbnailR2Key && thumbnailUrl && isR2AssetUrlOrKey(thumbnailUrl)) {
    thumbnailR2Key = extractR2Key(thumbnailUrl) || "";
  }

  if (!videoUrl && !r2VideoKey) {
    return NextResponse.json(
      { error: "Provide an MP4 `file`, `asset_id`, `r2_video_key`, or `video_url`." },
      { status: 400 },
    );
  }

  // Optional playlist ownership verification
  let verifiedPlaylistId: string | null = null;
  if (playlistId && /^[a-f\d]{24}$/i.test(playlistId)) {
    const pl = await PublicPlaylist.findOne({
      _id: playlistId,
      userId: ownerId,
      profileId: targetChannel._id,
    })
      .select("_id")
      .lean();
    if (!pl) {
      return NextResponse.json(
        { error: "Selected `playlist_id` does not belong to this Vidbrix channel." },
        { status: 403 },
      );
    }
    verifiedPlaylistId = pl._id.toString();
  }

  const finalAspect: PublicAspectRatio =
    aspectRatio || (videoType === "short" ? "9:16" : "16:9");
  const slug = await generateUniqueVideoSlug(title);
  const resolvedStreamUrl = r2VideoKey
    ? `/api/public/media?key=${encodeURIComponent(r2VideoKey)}`
    : videoUrl;
  const resolvedThumbUrl = thumbnailR2Key
    ? `/api/public/media?key=${encodeURIComponent(thumbnailR2Key)}`
    : thumbnailUrl;

  const created = await PublicVideo.create({
    userId: ownerId,
    profileId: targetChannel._id,
    slug,
    title,
    articleContent: sanitizedArticle,
    videoType,
    aspectRatio: finalAspect,
    r2VideoKey,
    videoUrl: resolvedStreamUrl,
    thumbnailUrl: resolvedThumbUrl,
    thumbnailR2Key,
    durationSec,
    playlistId: verifiedPlaylistId,
    playlistOrder: 0,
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

  await ActivityLog.create({
    source: "api_key",
    userId: ownerId,
    apiKeyId: auth.apiKey._id,
    apiKeyName: auth.apiKey.name,
    action: "publish",
    platform: "cloudinary",
    channelName: targetChannel.displayName,
    videoTitle: created.title,
    status: "success",
    reason: `Published Vidbrix ${videoType} "${created.title}" (@${targetChannel.handle}) with sanitized HTML article via API key.`,
  }).catch(() => undefined);

  const watchUrl = `${SITE_CONFIG.siteUrl}/${videoType === "short" ? "shorts" : "watch"}/${created.slug}`;

  return NextResponse.json(
    {
      ok: true,
      video: {
        id: created._id.toString(),
        slug: created.slug,
        title: created.title,
        video_type: created.videoType,
        status: created.status,
        is_public: created.isPublic,
        sitemap_status: created.sitemapStatus,
        channel: {
          vidbrix_channel_id: targetChannel._id.toString(),
          handle: targetChannel.handle,
          display_name: targetChannel.displayName,
        },
        r2_video_key: created.r2VideoKey,
        stream_url: created.videoUrl,
        thumbnail_url: created.thumbnailUrl || null,
        watch_url: watchUrl,
      },
    },
    { status: 201 },
  );
}

/**
 * PATCH /api/v1/public-videos
 * Updates an existing owned Vidbrix Public Video (e.g. attach `r2_thumbnail_key`, update `title`, `article_html`, or `status`).
 * Requires API key scope: `vidbrix:publish`.
 */
export async function PATCH(request: NextRequest) {
  const auth = await authenticateApiKey(request, "vidbrix:publish");
  if (!auth.ok) return auth.response;

  const ownerId = auth.apiKey.createdBy.toString();
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const id = String(body.id || body.video_id || "").trim();
  const slug = String(body.slug || "").trim().toLowerCase();

  if (!id && !slug) {
    return NextResponse.json(
      { error: "Provide `id` or `slug` of the Vidbrix public video to update." },
      { status: 400 },
    );
  }

  const query =
    id && /^[a-f\d]{24}$/i.test(id)
      ? { _id: id, userId: ownerId }
      : { slug, userId: ownerId };

  const video = await PublicVideo.findOne(query);
  if (!video) {
    return NextResponse.json(
      { error: "Public video not found or does not belong to this API key owner." },
      { status: 404 },
    );
  }

  if (typeof body.title === "string" && body.title.trim()) {
    video.title = body.title.trim();
  }
  if (typeof body.article_html === "string" || typeof body.articleContent === "string") {
    const raw = String(body.article_html ?? body.articleContent ?? "");
    video.articleContent = sanitizeArticleHtml(raw);
  }
  if (typeof body.r2_thumbnail_key === "string" && body.r2_thumbnail_key.trim()) {
    const key = body.r2_thumbnail_key.trim();
    video.thumbnailR2Key = key;
    video.thumbnailUrl = `/api/public/media?key=${encodeURIComponent(key)}`;
  } else if (typeof body.thumbnail_url === "string" && body.thumbnail_url.trim()) {
    const tUrl = body.thumbnail_url.trim();
    video.thumbnailUrl = tUrl;
    if (isR2AssetUrlOrKey(tUrl)) {
      video.thumbnailR2Key = extractR2Key(tUrl) || video.thumbnailR2Key;
    }
  }
  if (typeof body.r2_video_key === "string" && body.r2_video_key.trim()) {
    const vKey = body.r2_video_key.trim();
    video.r2VideoKey = vKey;
    video.videoUrl = `/api/public/media?key=${encodeURIComponent(vKey)}`;
  }
  if (body.status === "published" || body.status === "draft" || body.status === "unlisted") {
    video.status = body.status;
    video.isPublic = body.status === "published";
  }

  if (video.status === "published" && !hasMeaningfulArticleContent(video.articleContent || "")) {
    return NextResponse.json(
      { error: "Companion article content is required before publishing." },
      { status: 400 },
    );
  }

  await video.save();

  return NextResponse.json({
    ok: true,
    video: {
      id: video._id.toString(),
      slug: video.slug,
      title: video.title,
      status: video.status,
      thumbnail_r2_key: video.thumbnailR2Key || null,
      thumbnail_url: video.thumbnailUrl || null,
      watch_url: `${SITE_CONFIG.siteUrl}/${video.videoType === "short" ? "shorts" : "watch"}/${video.slug}`,
    },
  });
}
