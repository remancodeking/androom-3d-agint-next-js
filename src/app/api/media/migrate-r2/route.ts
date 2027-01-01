import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  getChannelR2Folder,
  getVideoR2Folder,
  R2_THUMBNAILS_FOLDER,
  r2Storage,
  type R2MediaFolderKey,
} from "@/lib/r2Storage";
import { ActivityLog, CreatorProfile, PublicVideo, User, VideoAsset } from "@/models";

export const runtime = "nodejs";
export const maxDuration = 300;

const CLOUDINARY_REGEX = /cloudinary\.com/i;

function isCloudinaryUrl(url?: string | null): boolean {
  return Boolean(url && CLOUDINARY_REGEX.test(url));
}

async function resolveOwnerScope(sessionSub: string) {
  const dbUser = await User.findById(sessionSub).select("role").lean();
  const isAdmin = dbUser?.role === "admin";
  const videoAssetFilter = isAdmin
    ? { $or: [{ userId: sessionSub }, { userId: null }, { userId: { $exists: false } }] }
    : { userId: sessionSub };
  const publicVideoFilter = isAdmin ? {} : { userId: sessionSub };
  return { isAdmin, videoAssetFilter, publicVideoFilter };
}

function guessImageExt(mimeType: string, sourceUrl: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes("png")) return "png";
  if (lower.includes("webp")) return "webp";
  if (lower.includes("gif")) return "gif";
  const urlMatch = sourceUrl.split("?")[0].match(/\.([a-z0-9]{2,5})$/i);
  if (urlMatch) return urlMatch[1].toLowerCase();
  return "jpg";
}

function guessVideoExt(mimeType: string, sourceUrl: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes("webm")) return "webm";
  if (lower.includes("quicktime")) return "mov";
  if (lower.includes("matroska")) return "mkv";
  const urlMatch = sourceUrl.split("?")[0].match(/\.([a-z0-9]{2,5})$/i);
  if (urlMatch) return urlMatch[1].toLowerCase();
  return "mp4";
}

async function downloadRemoteFile(url: string, fallbackMime: string) {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Failed to fetch legacy file (HTTP ${res.status}).`);
  }
  const mimeType = res.headers.get("content-type")?.split(";")[0]?.trim() || fallbackMime;
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.byteLength === 0) {
    throw new Error("Legacy file returned 0 bytes.");
  }
  return { buffer, mimeType };
}

/**
 * GET /api/media/migrate-r2
 * Auto-checks how many Media Library & Public Video records still point to legacy Cloudinary URLs.
 */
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
  const { videoAssetFilter, publicVideoFilter } = await resolveOwnerScope(session.sub);

  const [legacyMediaAssets, legacyPublicVideos] = await Promise.all([
    VideoAsset.find({
      $and: [
        videoAssetFilter,
        {
          $or: [
            { cloudinaryUrl: { $regex: CLOUDINARY_REGEX } },
            { thumbnailUrl: { $regex: CLOUDINARY_REGEX } },
          ],
        },
      ],
    })
      .select("_id title cloudinaryUrl thumbnailUrl")
      .lean(),
    PublicVideo.find({
      $and: [
        publicVideoFilter,
        {
          $or: [
            { videoUrl: { $regex: CLOUDINARY_REGEX } },
            { thumbnailUrl: { $regex: CLOUDINARY_REGEX } },
          ],
        },
      ],
    })
      .select("_id title slug videoType videoUrl thumbnailUrl")
      .lean(),
  ]);

  return NextResponse.json({
    ok: true,
    r2Configured: r2Storage.isConfigured(),
    bucketName: r2Storage.getConfigSummary().bucketName,
    mediaLibraryCount: legacyMediaAssets.length,
    publicVideosCount: legacyPublicVideos.length,
    pendingCount: legacyMediaAssets.length + legacyPublicVideos.length,
    items: [
      ...legacyMediaAssets.map((a) => ({
        id: a._id.toString(),
        collection: "media_library" as const,
        title: a.title,
        hasLegacyVideo: isCloudinaryUrl(a.cloudinaryUrl),
        hasLegacyThumb: isCloudinaryUrl(a.thumbnailUrl),
      })),
      ...legacyPublicVideos.map((v) => ({
        id: v._id.toString(),
        collection: "public_videos" as const,
        title: v.title,
        hasLegacyVideo: isCloudinaryUrl(v.videoUrl),
        hasLegacyThumb: isCloudinaryUrl(v.thumbnailUrl),
      })),
    ],
  });
}

/**
 * POST /api/media/migrate-r2
 * Automatically checks and migrates legacy Cloudinary videos & thumbnails into Cloudflare R2.
 */
export async function POST(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "MongoDB is not configured." }, { status: 503 });
  }

  if (!r2Storage.isConfigured()) {
    return NextResponse.json(
      { error: "Cloudflare R2 is not configured on the server. Set R2_* environment variables first." },
      { status: 503 },
    );
  }

  await connectDB();
  const { videoAssetFilter, publicVideoFilter } = await resolveOwnerScope(session.sub);

  const [legacyMediaAssets, legacyPublicVideos] = await Promise.all([
    VideoAsset.find({
      $and: [
        videoAssetFilter,
        {
          $or: [
            { cloudinaryUrl: { $regex: CLOUDINARY_REGEX } },
            { thumbnailUrl: { $regex: CLOUDINARY_REGEX } },
          ],
        },
      ],
    }),
    PublicVideo.find({
      $and: [
        publicVideoFilter,
        {
          $or: [
            { videoUrl: { $regex: CLOUDINARY_REGEX } },
            { thumbnailUrl: { $regex: CLOUDINARY_REGEX } },
          ],
        },
      ],
    }),
  ]);

  const checked = legacyMediaAssets.length + legacyPublicVideos.length;
  if (checked === 0) {
    return NextResponse.json({
      ok: true,
      checked: 0,
      migrated: 0,
      failed: 0,
      message: "All videos are already stored in Cloudflare R2.",
      results: [],
    });
  }

  const results: Array<{
    id: string;
    collection: "media_library" | "public_videos";
    title: string;
    status: "migrated" | "failed";
    r2Key?: string;
    sizeMB?: number;
    error?: string;
  }> = [];

  // 1. Migrate Media Library VideoAssets
  for (const asset of legacyMediaAssets) {
    try {
      let migratedKey = "";
      let totalBytes = 0;

      if (isCloudinaryUrl(asset.cloudinaryUrl)) {
        const { buffer, mimeType } = await downloadRemoteFile(asset.cloudinaryUrl, "video/mp4");
        const ext = guessVideoExt(mimeType, asset.cloudinaryUrl);
        const folderKey = (asset.folder || "youtube") as R2MediaFolderKey;
        const uploaded = await r2Storage.upload({
          buffer,
          filename: `${asset.slug || asset.title || "video"}.${ext}`,
          mimeType,
          folder: getVideoR2Folder(folderKey),
          resourceType: "video",
          metadata: {
            migrated_from: "cloudinary",
            asset_id: asset._id.toString(),
          },
        });
        asset.cloudinaryUrl = uploaded.secureUrl;
        asset.cloudinaryPublicId = uploaded.key;
        migratedKey = uploaded.key;
        totalBytes += uploaded.bytes;
      }

      if (isCloudinaryUrl(asset.thumbnailUrl)) {
        const { buffer, mimeType } = await downloadRemoteFile(asset.thumbnailUrl, "image/jpeg");
        const ext = guessImageExt(mimeType, asset.thumbnailUrl);
        const uploadedThumb = await r2Storage.upload({
          buffer,
          filename: `${asset.slug || asset.title || "thumb"}.${ext}`,
          mimeType,
          folder: R2_THUMBNAILS_FOLDER,
          resourceType: "image",
          metadata: {
            migrated_from: "cloudinary",
            asset_id: asset._id.toString(),
          },
        });
        asset.thumbnailUrl = uploadedThumb.secureUrl;
        asset.thumbnailPublicId = uploadedThumb.key;
        if (!migratedKey) migratedKey = uploadedThumb.key;
        totalBytes += uploadedThumb.bytes;
      }

      await asset.save();
      results.push({
        id: asset._id.toString(),
        collection: "media_library",
        title: asset.title,
        status: "migrated",
        r2Key: migratedKey,
        sizeMB: Number((totalBytes / (1024 * 1024)).toFixed(2)),
      });
    } catch (err) {
      results.push({
        id: asset._id.toString(),
        collection: "media_library",
        title: asset.title,
        status: "failed",
        error: err instanceof Error ? err.message : "Migration failed.",
      });
    }
  }

  // 2. Migrate Public Videos
  const profileIds = Array.from(
    new Set(legacyPublicVideos.map((v) => v.profileId?.toString()).filter(Boolean)),
  );
  const profiles = profileIds.length
    ? await CreatorProfile.find({ _id: { $in: profileIds } })
        .select("_id handle r2Folder")
        .lean()
    : [];
  const profileMap = new Map(profiles.map((p) => [p._id.toString(), p]));

  for (const pv of legacyPublicVideos) {
    try {
      const prof = pv.profileId ? profileMap.get(pv.profileId.toString()) : null;
      const channelFolder = prof?.r2Folder || prof?.handle || "default";
      let migratedKey = "";
      let totalBytes = 0;

      if (isCloudinaryUrl(pv.videoUrl)) {
        const { buffer, mimeType } = await downloadRemoteFile(pv.videoUrl, "video/mp4");
        const ext = guessVideoExt(mimeType, pv.videoUrl);
        const kind = pv.videoType === "short" ? "short" : "video";
        const uploaded = await r2Storage.upload({
          buffer,
          filename: `${pv.slug || pv.title || "video"}.${ext}`,
          mimeType,
          folder: getChannelR2Folder(channelFolder, kind),
          resourceType: "video",
          metadata: {
            migrated_from: "cloudinary",
            public_video_id: pv._id.toString(),
          },
        });
        pv.videoUrl = `/api/public/media?key=${encodeURIComponent(uploaded.key)}`;
        pv.r2VideoKey = uploaded.key;
        migratedKey = uploaded.key;
        totalBytes += uploaded.bytes;
      }

      if (isCloudinaryUrl(pv.thumbnailUrl)) {
        const { buffer, mimeType } = await downloadRemoteFile(pv.thumbnailUrl, "image/jpeg");
        const ext = guessImageExt(mimeType, pv.thumbnailUrl);
        const uploadedThumb = await r2Storage.upload({
          buffer,
          filename: `${pv.slug || pv.title || "thumb"}.${ext}`,
          mimeType,
          folder: getChannelR2Folder(channelFolder, "thumbnail"),
          resourceType: "image",
          metadata: {
            migrated_from: "cloudinary",
            public_video_id: pv._id.toString(),
          },
        });
        pv.thumbnailUrl = `/api/public/media?key=${encodeURIComponent(uploadedThumb.key)}`;
        pv.thumbnailR2Key = uploadedThumb.key;
        if (!migratedKey) migratedKey = uploadedThumb.key;
        totalBytes += uploadedThumb.bytes;
      }

      await pv.save();
      results.push({
        id: pv._id.toString(),
        collection: "public_videos",
        title: pv.title,
        status: "migrated",
        r2Key: migratedKey,
        sizeMB: Number((totalBytes / (1024 * 1024)).toFixed(2)),
      });
    } catch (err) {
      results.push({
        id: pv._id.toString(),
        collection: "public_videos",
        title: pv.title,
        status: "failed",
        error: err instanceof Error ? err.message : "Migration failed.",
      });
    }
  }

  const migrated = results.filter((r) => r.status === "migrated").length;
  const failed = results.filter((r) => r.status === "failed").length;

  await ActivityLog.create({
    source: "dashboard",
    userId: session.sub,
    action: "upload",
    platform: "cloudinary",
    status: failed > 0 && migrated === 0 ? "failed" : "success",
    reason: `Auto-migrated ${migrated}/${checked} legacy Cloudinary media item(s) to Cloudflare R2 (${failed} failed).`,
  }).catch(() => undefined);

  return NextResponse.json({
    ok: true,
    checked,
    migrated,
    failed,
    message:
      failed === 0
        ? `Migrated ${migrated} video(s) from Cloudinary to Cloudflare R2.`
        : `Migrated ${migrated} of ${checked} video(s) to Cloudflare R2 (${failed} failed).`,
    results,
  });
}
