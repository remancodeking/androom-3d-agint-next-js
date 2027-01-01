import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { isCloudinaryConfigured } from "@/lib/cloudinary";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { User, VideoAsset, type IVideoAsset } from "@/models";

function serializeAsset(doc: IVideoAsset) {
  const yt = doc.platformStatus?.youtube ?? { status: "not_uploaded" };
  const tt = doc.platformStatus?.tiktok ?? { status: "not_uploaded" };
  const fb = doc.platformStatus?.facebook ?? { status: "not_uploaded" };

  return {
    id: doc._id.toString(),
    title: doc.title,
    slug: doc.slug,
    description: doc.description || "",
    tags: doc.tags || [],
    language: doc.language || "ur",
    durationSec: doc.durationSec || 0,
    aspectRatio: doc.aspectRatio || "9:16",
    cloudinaryUrl: doc.cloudinaryUrl || "",
    cloudinaryPublicId: doc.cloudinaryPublicId || "",
    thumbnailUrl: doc.thumbnailUrl || "",
    thumbnailPublicId: doc.thumbnailPublicId || "",
    folder: doc.folder || "shared",
    status: doc.status || "draft",
    platformStatus: {
      youtube: {
        status: yt.status || "not_uploaded",
        videoId: yt.videoId || "",
        url: yt.url || "",
        scheduledFor: yt.scheduledFor ? new Date(yt.scheduledFor).toISOString() : null,
        lastUpdatedAt: yt.lastUpdatedAt ? new Date(yt.lastUpdatedAt).toISOString() : null,
      },
      tiktok: {
        status: tt.status || "not_uploaded",
        postId: tt.postId || "",
        lastUpdatedAt: tt.lastUpdatedAt ? new Date(tt.lastUpdatedAt).toISOString() : null,
      },
      facebook: {
        status: fb.status || "not_uploaded",
        postId: fb.postId || "",
        lastUpdatedAt: fb.lastUpdatedAt ? new Date(fb.lastUpdatedAt).toISOString() : null,
      },
    },
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : new Date().toISOString(),
  };
}

function getEffectiveStatus(asset: ReturnType<typeof serializeAsset>, platform: string): string {
  if (platform === "youtube") return asset.platformStatus.youtube.status;
  if (platform === "tiktok") return asset.platformStatus.tiktok.status;
  if (platform === "facebook") return asset.platformStatus.facebook.status;

  const statuses = [
    asset.platformStatus.youtube.status,
    asset.platformStatus.tiktok.status,
    asset.platformStatus.facebook.status,
  ];
  if (statuses.includes("uploaded")) return "uploaded";
  if (statuses.includes("scheduled")) return "scheduled";
  if (statuses.includes("deleted")) return "deleted";
  return "not_uploaded";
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

  const { searchParams } = request.nextUrl;
  const platform = (searchParams.get("platform") || "all").toLowerCase();
  const status = (searchParams.get("status") || "all").toLowerCase();
  const language = (searchParams.get("language") || "all").toLowerCase();
  const search = (searchParams.get("search") || "").trim().toLowerCase();

  // Strict per-user isolation using live DB role: regular users ONLY see their own media assets.
  // Admins retain access to legacy pre-migration records where userId is unset.
  const dbUser = await User.findById(session.sub).select("role").lean();
  const isAdmin = dbUser?.role === "admin";
  const ownerFilter = isAdmin
    ? { $or: [{ userId: session.sub }, { userId: null }, { userId: { $exists: false } }] }
    : { userId: session.sub };

  const docs = await VideoAsset.find(ownerFilter).sort({ createdAt: -1 });
  const allItems = docs.map(serializeAsset);

  // Live counts across all folders & statuses
  const counts = {
    all: allItems.length,
    youtube: allItems.filter(
      (i) => i.folder === "youtube" || i.folder === "all" || i.folder === "shared",
    ).length,
    tiktok: allItems.filter(
      (i) => i.folder === "tiktok" || i.folder === "all" || i.folder === "shared",
    ).length,
    facebook: allItems.filter(
      (i) => i.folder === "facebook" || i.folder === "all" || i.folder === "shared",
    ).length,
    uploaded: allItems.filter(
      (i) =>
        i.platformStatus.youtube.status === "uploaded" ||
        i.platformStatus.tiktok.status === "uploaded" ||
        i.platformStatus.facebook.status === "uploaded",
    ).length,
    scheduled: allItems.filter(
      (i) =>
        i.platformStatus.youtube.status === "scheduled" ||
        i.platformStatus.facebook.status === "scheduled",
    ).length,
    pending: allItems.filter(
      (i) =>
        i.platformStatus.youtube.status === "not_uploaded" &&
        i.platformStatus.tiktok.status === "not_uploaded" &&
        i.platformStatus.facebook.status === "not_uploaded",
    ).length,
    deleted: allItems.filter(
      (i) =>
        i.platformStatus.youtube.status === "deleted" ||
        i.platformStatus.tiktok.status === "deleted" ||
        i.platformStatus.facebook.status === "deleted",
    ).length,
  };

  const filtered = allItems.filter((item) => {
    if (platform !== "all") {
      const folderMatches =
        item.folder === platform || item.folder === "all" || item.folder === "shared";
      if (!folderMatches) return false;
    }

    if (language !== "all" && item.language !== language) {
      return false;
    }

    if (status !== "all") {
      const eff = getEffectiveStatus(item, platform);
      if (status === "pending" || status === "not_uploaded") {
        if (eff !== "not_uploaded") return false;
      } else if (eff !== status) {
        return false;
      }
    }

    if (search) {
      const hay = `${item.title} ${item.description} ${item.slug} ${item.tags.join(" ")}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }

    return true;
  });

  return NextResponse.json({
    ok: true,
    cloudinaryConfigured: isCloudinaryConfigured(),
    counts,
    items: filtered,
  });
}
