import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { hasMeaningfulArticleContent, sanitizeArticleHtml } from "@/lib/html-sanitizer";
import {
  extractR2Key,
  isKeyInChannelFolder,
  isR2AssetUrlOrKey,
  r2Storage,
} from "@/lib/r2Storage";
import {
  CreatorProfile,
  ProfileVisitor,
  PublicPlaylist,
  PublicVideo,
  PublicVideoComment,
  PublicVideoInteraction,
  type PublicAspectRatio,
  type PublicVideoStatus,
  type PublicVideoType,
} from "@/models";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  }

  const { id } = await context.params;
  if (!id || !/^[a-f\d]{24}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid video ID." }, { status: 400 });
  }

  await connectDB();

  // STRICT MULTI-TENANT OWNERSHIP CHECK
  const video = await PublicVideo.findOne({ _id: id, userId: session.sub });
  if (!video) {
    return NextResponse.json(
      { error: "Video not found or you do not have permission to modify it." },
      { status: 404 },
    );
  }

  const channel = await CreatorProfile.findById(video.profileId).select("r2Folder").lean();
  const oldVideoKey = video.r2VideoKey || "";
  const oldThumbKey = video.thumbnailR2Key || "";

  const body = (await request.json().catch(() => null)) as {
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

  if (typeof body?.title === "string" && body.title.trim()) {
    video.title = body.title.trim();
  }
  if (typeof body?.articleContent === "string") {
    video.articleContent = sanitizeArticleHtml(body.articleContent);
  }
  if (body?.videoType === "video" || body?.videoType === "short") {
    video.videoType = body.videoType;
  }
  if (
    body?.aspectRatio === "16:9" ||
    body?.aspectRatio === "9:16" ||
    body?.aspectRatio === "1:1"
  ) {
    video.aspectRatio = body.aspectRatio;
  }
  const incomingVideoUrl = typeof body?.videoUrl === "string" ? body.videoUrl.trim() : null;
  const incomingVideoKey = typeof body?.r2VideoKey === "string" ? body.r2VideoKey.trim() : null;
  const isExternalNonR2VideoUrl = Boolean(
    incomingVideoUrl &&
      /^https?:\/\//i.test(incomingVideoUrl) &&
      !isR2AssetUrlOrKey(incomingVideoUrl),
  );

  if (incomingVideoUrl !== null) {
    video.videoUrl = incomingVideoUrl;
    if (isExternalNonR2VideoUrl && (!incomingVideoKey || !incomingVideoKey.startsWith("channels/"))) {
      // External non-R2 video URL (e.g. legacy Cloudinary): do NOT overwrite with /api/public/media
      video.r2VideoKey = "";
    } else if (!incomingVideoKey && isR2AssetUrlOrKey(video.videoUrl)) {
      video.r2VideoKey = extractR2Key(video.videoUrl) || video.r2VideoKey;
    }
  }
  if (incomingVideoKey !== null) {
    const keyChanged = incomingVideoKey !== oldVideoKey;
    const isGenuineR2Key =
      incomingVideoKey.startsWith("channels/") ||
      !isExternalNonR2VideoUrl ||
      (keyChanged && incomingVideoKey.length > 0);
    if (isGenuineR2Key) {
      video.r2VideoKey = incomingVideoKey;
      if (video.r2VideoKey && (!isExternalNonR2VideoUrl || keyChanged)) {
        video.videoUrl = `/api/public/media?key=${encodeURIComponent(video.r2VideoKey)}`;
      }
    }
  }

  const incomingThumbUrl = typeof body?.thumbnailUrl === "string" ? body.thumbnailUrl.trim() : null;
  const incomingThumbKey =
    typeof body?.thumbnailR2Key === "string" ? body.thumbnailR2Key.trim() : null;
  const isExternalNonR2ThumbUrl = Boolean(
    incomingThumbUrl &&
      /^https?:\/\//i.test(incomingThumbUrl) &&
      !isR2AssetUrlOrKey(incomingThumbUrl),
  );

  if (incomingThumbUrl !== null) {
    video.thumbnailUrl = incomingThumbUrl;
    if (isExternalNonR2ThumbUrl && (!incomingThumbKey || !incomingThumbKey.startsWith("channels/"))) {
      video.thumbnailR2Key = "";
    } else if (!incomingThumbKey && isR2AssetUrlOrKey(video.thumbnailUrl)) {
      video.thumbnailR2Key = extractR2Key(video.thumbnailUrl) || "";
    }
  }
  if (incomingThumbKey !== null) {
    const thumbKeyChanged = incomingThumbKey !== oldThumbKey;
    if (incomingThumbKey.startsWith("channels/") || !isExternalNonR2ThumbUrl || thumbKeyChanged) {
      video.thumbnailR2Key = incomingThumbKey;
      if (video.thumbnailR2Key && (!isExternalNonR2ThumbUrl || thumbKeyChanged)) {
        video.thumbnailUrl = `/api/public/media?key=${encodeURIComponent(video.thumbnailR2Key)}`;
      }
    }
  }
  if (typeof body?.durationSec === "number" && !Number.isNaN(body.durationSec)) {
    video.durationSec = Math.max(0, body.durationSec);
  }
  if (typeof body?.playlistOrder === "number" && !Number.isNaN(body.playlistOrder)) {
    video.playlistOrder = body.playlistOrder;
  }

  if (body && "playlistId" in body) {
    if (!body.playlistId) {
      video.playlistId = null;
    } else if (/^[a-f\d]{24}$/i.test(body.playlistId)) {
      const ownedPlaylist = await PublicPlaylist.findOne({
        _id: body.playlistId,
        userId: session.sub,
        profileId: video.profileId,
      }).select("_id");
      if (!ownedPlaylist) {
        return NextResponse.json(
          { error: "Selected playlist does not belong to this channel." },
          { status: 403 },
        );
      }
      video.playlistId = ownedPlaylist._id;
    }
  }

  if (body?.status === "draft" || body?.status === "published" || body?.status === "unlisted") {
    video.status = body.status;
    video.isPublic = body.status === "published";
  }

  if (video.status === "published" && !hasMeaningfulArticleContent(video.articleContent || "")) {
    return NextResponse.json(
      { error: "Companion article content is required before publishing a public video." },
      { status: 400 },
    );
  }

  await video.save();

  // Safely clean up replaced R2 objects strictly inside this channel's folder prefix
  if (channel?.r2Folder) {
    if (
      oldVideoKey &&
      oldVideoKey !== video.r2VideoKey &&
      isKeyInChannelFolder(oldVideoKey, channel.r2Folder)
    ) {
      await r2Storage.delete(oldVideoKey).catch(() => undefined);
    }
    if (
      oldThumbKey &&
      oldThumbKey !== video.thumbnailR2Key &&
      isKeyInChannelFolder(oldThumbKey, channel.r2Folder)
    ) {
      await r2Storage.delete(oldThumbKey).catch(() => undefined);
    }
  }

  return NextResponse.json({
    ok: true,
    video: {
      id: video._id.toString(),
      slug: video.slug,
      title: video.title,
      videoType: video.videoType,
      status: video.status,
      isPublic: video.isPublic,
      updatedAt: video.updatedAt.toISOString(),
    },
  });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  }

  const { id } = await context.params;
  if (!id || !/^[a-f\d]{24}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid video ID." }, { status: 400 });
  }

  await connectDB();

  // STRICT MULTI-TENANT OWNERSHIP CHECK
  const deleted = await PublicVideo.findOneAndDelete({ _id: id, userId: session.sub });
  if (!deleted) {
    return NextResponse.json(
      { error: "Video not found or you do not have permission to delete it." },
      { status: 404 },
    );
  }

  const channel = await CreatorProfile.findById(deleted.profileId).select("r2Folder").lean();

  // Safely delete R2 files ONLY if they belong inside this channel's strict folder prefix
  if (channel?.r2Folder) {
    if (deleted.r2VideoKey && isKeyInChannelFolder(deleted.r2VideoKey, channel.r2Folder)) {
      await r2Storage.delete(deleted.r2VideoKey).catch(() => undefined);
    }
    if (
      deleted.thumbnailR2Key &&
      isKeyInChannelFolder(deleted.thumbnailR2Key, channel.r2Folder)
    ) {
      await r2Storage.delete(deleted.thumbnailR2Key).catch(() => undefined);
    }
  }

  await Promise.all([
    ProfileVisitor.deleteMany({ videoId: deleted._id }).catch(() => undefined),
    PublicVideoComment.deleteMany({ videoId: deleted._id }).catch(() => undefined),
    PublicVideoInteraction.deleteMany({ videoId: deleted._id }).catch(() => undefined),
  ]);

  return NextResponse.json({ ok: true, id: deleted._id.toString() });
}
