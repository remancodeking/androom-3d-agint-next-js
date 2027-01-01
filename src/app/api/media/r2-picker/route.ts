import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { extractR2Key, r2Storage } from "@/lib/r2Storage";
import { CreatorProfile, PublicVideo, User, VideoAsset } from "@/models";

export const runtime = "nodejs";

export type PickerMediaKind = "video" | "short" | "image";

export interface PickerMediaItem {
  id: string;
  title: string;
  filename: string;
  kind: PickerMediaKind;
  r2Key: string;
  url: string;
  publicUrl: string;
  thumbnailUrl: string;
  durationSec: number;
  aspectRatio: string;
  sizeBytes: number;
  folder: string;
  tags: string[];
  source: "media_library" | "public_video" | "channel_r2";
  createdAt: string;
}

const IMAGE_EXT_RE = /\.(jpg|jpeg|png|webp|gif|avif)$/i;
const VIDEO_EXT_RE = /\.(mp4|mov|webm|mkv|m4v)$/i;

function basenameFromKey(key: string): string {
  const seg = key.split("/").filter(Boolean).pop() || key;
  return seg;
}

function humanizeFilename(filename: string): string {
  return filename
    .replace(/\.[^.]+$/, "")
    .replace(/-[a-z0-9]{6,}-[a-f0-9]{6,}$/i, "")
    .replace(/[-_]+/g, " ")
    .trim();
}

function inferKindFromKey(key: string): PickerMediaKind | null {
  const lower = key.toLowerCase();
  if (IMAGE_EXT_RE.test(lower)) return "image";
  if (VIDEO_EXT_RE.test(lower)) {
    if (lower.includes("/shorts/")) return "short";
    return "video";
  }
  return null;
}

/**
 * GET /api/media/r2-picker
 * Strictly user-isolated Cloudflare R2 media picker directory.
 * Aggregates ONLY the logged-in user's owned Media Library assets, Public Videos,
 * and per-channel R2 objects (`channels/{channel_folder}/...`).
 */
export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ ok: true, items: [], total: 0 });
  }

  await connectDB();

  const dbUser = await User.findById(session.sub).select("_id role").lean();
  if (!dbUser) {
    return NextResponse.json({ error: "User not found." }, { status: 401 });
  }

  const isAdmin = dbUser.role === "admin";
  const typeFilter = (request.nextUrl.searchParams.get("type") || "all").toLowerCase();
  const query = (request.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
  const requestedChannelId = (request.nextUrl.searchParams.get("channelId") || "").trim();

  // Strictly fetch ONLY channels owned by `session.sub`
  const ownedChannels = await CreatorProfile.find({ userId: session.sub })
    .select("_id handle displayName r2Folder")
    .lean();

  let scopedChannels = ownedChannels;
  if (requestedChannelId) {
    const matched = ownedChannels.filter((c) => c._id.toString() === requestedChannelId);
    if (matched.length === 0) {
      return NextResponse.json(
        { error: "Requested channel does not belong to your account." },
        { status: 403 },
      );
    }
    scopedChannels = matched;
  }

  const videoAssetOwnerFilter = isAdmin
    ? { $or: [{ userId: session.sub }, { userId: null }, { userId: { $exists: false } }] }
    : { userId: session.sub };

  const publicVideoFilter = requestedChannelId
    ? { userId: session.sub, profileId: scopedChannels[0]._id }
    : { userId: session.sub };

  const [mediaAssets, publicVideos] = await Promise.all([
    VideoAsset.find(videoAssetOwnerFilter).sort({ createdAt: -1 }).limit(150).lean(),
    PublicVideo.find(publicVideoFilter).sort({ updatedAt: -1 }).limit(150).lean(),
  ]);

  const byKey = new Map<string, PickerMediaItem>();

  // 1. Media Library (VideoAsset) videos & attached thumbnails
  for (const a of mediaAssets) {
    const videoKey = a.cloudinaryPublicId || extractR2Key(a.cloudinaryUrl || "") || "";
    if (videoKey) {
      const kind: PickerMediaKind = a.aspectRatio === "9:16" ? "short" : "video";
      const thumbKey = a.thumbnailPublicId || extractR2Key(a.thumbnailUrl || "") || "";
      const thumbUrl = thumbKey
        ? `/api/media/r2-file?key=${encodeURIComponent(thumbKey)}`
        : a.thumbnailUrl || "";
      const filename = basenameFromKey(videoKey);
      byKey.set(videoKey, {
        id: `asset:${a._id.toString()}`,
        title: a.title || humanizeFilename(filename),
        filename,
        kind,
        r2Key: videoKey,
        url: `/api/media/r2-file?key=${encodeURIComponent(videoKey)}`,
        publicUrl: `/api/public/media?key=${encodeURIComponent(videoKey)}`,
        thumbnailUrl: thumbUrl,
        durationSec: a.durationSec || 0,
        aspectRatio: a.aspectRatio || (kind === "short" ? "9:16" : "16:9"),
        sizeBytes: 0,
        folder: a.folder || "shared",
        tags: a.tags || [],
        source: "media_library",
        createdAt: a.createdAt ? new Date(a.createdAt).toISOString() : new Date().toISOString(),
      });

      if (thumbKey && !byKey.has(thumbKey)) {
        const thumbName = basenameFromKey(thumbKey);
        byKey.set(thumbKey, {
          id: `asset-thumb:${a._id.toString()}`,
          title: `${a.title || "Video"} (Thumbnail)`,
          filename: thumbName,
          kind: "image",
          r2Key: thumbKey,
          url: `/api/media/r2-file?key=${encodeURIComponent(thumbKey)}`,
          publicUrl: `/api/public/media?key=${encodeURIComponent(thumbKey)}`,
          thumbnailUrl: `/api/media/r2-file?key=${encodeURIComponent(thumbKey)}`,
          durationSec: 0,
          aspectRatio: "16:9",
          sizeBytes: 0,
          folder: "thumbnails",
          tags: a.tags || [],
          source: "media_library",
          createdAt: a.createdAt ? new Date(a.createdAt).toISOString() : new Date().toISOString(),
        });
      }
    }
  }

  // 2. Owned Public Videos & Thumbnails
  for (const pv of publicVideos) {
    const vKey = pv.r2VideoKey || extractR2Key(pv.videoUrl || "") || "";
    const tKey = pv.thumbnailR2Key || extractR2Key(pv.thumbnailUrl || "") || "";
    const thumbPublic = tKey
      ? `/api/public/media?key=${encodeURIComponent(tKey)}`
      : pv.thumbnailUrl || "";

    if (vKey) {
      const kind: PickerMediaKind = pv.videoType === "short" ? "short" : "video";
      const filename = basenameFromKey(vKey);
      byKey.set(vKey, {
        id: `pv:${pv._id.toString()}`,
        title: pv.title || humanizeFilename(filename),
        filename,
        kind,
        r2Key: vKey,
        url: `/api/public/media?key=${encodeURIComponent(vKey)}`,
        publicUrl: `/api/public/media?key=${encodeURIComponent(vKey)}`,
        thumbnailUrl: thumbPublic,
        durationSec: pv.durationSec || 0,
        aspectRatio: pv.aspectRatio || (kind === "short" ? "9:16" : "16:9"),
        sizeBytes: 0,
        folder: kind === "short" ? "shorts" : "videos",
        tags: [],
        source: "public_video",
        createdAt: pv.createdAt ? new Date(pv.createdAt).toISOString() : new Date().toISOString(),
      });
    }

    if (tKey && !byKey.has(tKey)) {
      const tName = basenameFromKey(tKey);
      byKey.set(tKey, {
        id: `pv-thumb:${pv._id.toString()}`,
        title: `${pv.title || "Video"} (Thumbnail)`,
        filename: tName,
        kind: "image",
        r2Key: tKey,
        url: `/api/public/media?key=${encodeURIComponent(tKey)}`,
        publicUrl: `/api/public/media?key=${encodeURIComponent(tKey)}`,
        thumbnailUrl: `/api/public/media?key=${encodeURIComponent(tKey)}`,
        durationSec: 0,
        aspectRatio: "16:9",
        sizeBytes: 0,
        folder: "thumbnails",
        tags: [],
        source: "public_video",
        createdAt: pv.createdAt ? new Date(pv.createdAt).toISOString() : new Date().toISOString(),
      });
    }
  }

  // 3. Direct Cloudflare R2 objects inside the user's owned `channels/{r2Folder}/` prefixes
  if (r2Storage.isConfigured() && scopedChannels.length > 0) {
    const listResults = await Promise.all(
      scopedChannels.map(async (ch) => {
        const objects = await r2Storage.listChannelObjects(ch.r2Folder, undefined, 200).catch(() => []);
        return { ch, objects };
      }),
    );

    for (const { ch, objects } of listResults) {
      for (const obj of objects) {
        const existing = byKey.get(obj.key);
        if (existing) {
          if (!existing.sizeBytes && obj.size) existing.sizeBytes = obj.size;
          continue;
        }
        const kind = inferKindFromKey(obj.key);
        if (!kind) continue;
        const filename = basenameFromKey(obj.key);
        const publicUrl = `/api/public/media?key=${encodeURIComponent(obj.key)}`;
        const folderLabel = obj.key.includes("/articles/images/")
          ? "articles/images"
          : obj.key.includes("/thumbnails/")
            ? "thumbnails"
            : obj.key.includes("/shorts/")
              ? "shorts"
              : obj.key.includes("/videos/")
                ? "videos"
                : obj.key.includes("/branding/")
                  ? "branding"
                  : ch.r2Folder;

        byKey.set(obj.key, {
          id: `r2:${obj.key}`,
          title: humanizeFilename(filename) || filename,
          filename,
          kind,
          r2Key: obj.key,
          url: publicUrl,
          publicUrl,
          thumbnailUrl: kind === "image" ? publicUrl : "",
          durationSec: 0,
          aspectRatio: kind === "short" ? "9:16" : "16:9",
          sizeBytes: obj.size || 0,
          folder: folderLabel,
          tags: [ch.handle],
          source: "channel_r2",
          createdAt: obj.lastModified ? obj.lastModified.toISOString() : new Date().toISOString(),
        });
      }
    }
  }

  let items = Array.from(byKey.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  // Filter by type
  if (typeFilter === "video") {
    items = items.filter((i) => i.kind === "video" || i.kind === "short");
  } else if (typeFilter === "long_video") {
    items = items.filter((i) => i.kind === "video");
  } else if (typeFilter === "short") {
    items = items.filter((i) => i.kind === "short");
  } else if (typeFilter === "image" || typeFilter === "thumbnail") {
    items = items.filter((i) => i.kind === "image");
  }

  // Filter by search query
  if (query) {
    items = items.filter(
      (i) =>
        i.title.toLowerCase().includes(query) ||
        i.filename.toLowerCase().includes(query) ||
        i.r2Key.toLowerCase().includes(query) ||
        i.folder.toLowerCase().includes(query) ||
        i.tags.some((t) => t.toLowerCase().includes(query)),
    );
  }

  return NextResponse.json({
    ok: true,
    total: items.length,
    items,
  });
}
