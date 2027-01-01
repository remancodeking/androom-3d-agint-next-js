import { NextResponse, type NextRequest } from "next/server";
import { rejectIfApiKeyRequest } from "@/lib/api-auth";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import {
  CLOUDINARY_THUMBNAILS_FOLDER,
  deleteCloudinaryAsset,
  isCloudinaryConfigured,
} from "@/lib/cloudinary";
import { r2Storage } from "@/lib/r2Storage";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { requireOtpIfConfigured } from "@/lib/otp";
import { ActivityLog, VideoAsset, type MediaFolder, type VideoLanguage } from "@/models";

export const runtime = "nodejs";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "MongoDB is not configured." }, { status: 503 });
  }

  const { id } = await context.params;
  await connectDB();

  const asset = await VideoAsset.findById(id);
  if (!asset) {
    return NextResponse.json({ error: "Video asset not found." }, { status: 404 });
  }
  const ownerId = asset.userId ? asset.userId.toString() : null;
  const isAuthorized = ownerId ? ownerId === session.sub : session.role === "admin";
  if (!isAuthorized) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const contentType = request.headers.get("content-type") || "";
    let newThumbFile: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const fd = await request.formData();
      if (fd.has("title")) {
        const title = String(fd.get("title") || "").trim();
        if (title) asset.title = title;
      }
      if (fd.has("description")) {
        asset.description = String(fd.get("description") || "").trim();
      }
      if (fd.has("tags")) {
        asset.tags = String(fd.get("tags") || "")
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
      }
      if (fd.has("folder")) {
        const f = String(fd.get("folder") || "").toLowerCase();
        if (f === "all" || f === "youtube" || f === "tiktok" || f === "facebook" || f === "shared") {
          asset.folder = f as MediaFolder;
        }
      }
      if (fd.has("language")) {
        const l = String(fd.get("language") || "").toLowerCase();
        if (l === "ur" || l === "en" || l === "ar") {
          asset.language = l as VideoLanguage;
        }
      }
      const thumb = fd.get("thumbnail");
      if (thumb instanceof File && thumb.size > 0) {
        newThumbFile = thumb;
      }
    } else {
      const body = (await request.json().catch(() => ({}))) as {
        title?: string;
        description?: string;
        tags?: string[] | string;
        folder?: MediaFolder;
        language?: VideoLanguage;
      };
      if (typeof body.title === "string" && body.title.trim()) {
        asset.title = body.title.trim();
      }
      if (typeof body.description === "string") {
        asset.description = body.description.trim();
      }
      if (body.tags !== undefined) {
        asset.tags = Array.isArray(body.tags)
          ? body.tags.map((t) => t.trim()).filter(Boolean)
          : String(body.tags)
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean);
      }
      if (body.folder) {
        asset.folder = body.folder;
      }
      if (body.language) {
        asset.language = body.language;
      }
    }

    // Upload new thumbnail to R2 (androon3d/thumbnails) & delete old thumbnail cleanly
    if (newThumbFile) {
      if (!isCloudinaryConfigured()) {
        return NextResponse.json(
          { error: "Media storage credentials are not configured." },
          { status: 503 },
        );
      }
      if (newThumbFile.size > 5 * 1024 * 1024) {
        return NextResponse.json(
          { error: "Thumbnail image must be 5 MB or smaller." },
          { status: 400 },
        );
      }

      const oldThumbPublicId = asset.thumbnailPublicId;
      const thumbBytes = await newThumbFile.arrayBuffer();
      const uploaded = await r2Storage.update({
        oldKeyOrUrl: oldThumbPublicId || asset.thumbnailUrl || undefined,
        buffer: thumbBytes,
        filename: newThumbFile.name || "thumbnail.jpg",
        mimeType: newThumbFile.type || "image/jpeg",
        folder: CLOUDINARY_THUMBNAILS_FOLDER,
        resourceType: "image",
        tags: ["androon3d", "thumbnail"],
      });

      asset.thumbnailUrl = uploaded.secureUrl;
      asset.thumbnailPublicId = uploaded.publicId;
    }

    await asset.save();
    return NextResponse.json({ ok: true, item: asset });
  } catch (error) {
    console.error("[media/PATCH] error:", error);
    const msg = error instanceof Error ? error.message : "Failed to update media asset.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const blocked = rejectIfApiKeyRequest(request);
  if (blocked) return blocked;

  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "MongoDB is not configured." }, { status: 503 });
  }

  const { id } = await context.params;
  const otpCheck = await requireOtpIfConfigured({
    proof: request.headers.get("x-otp-proof"),
    userId: session.sub,
    action: "delete_video",
    targetId: id,
  });
  if (!otpCheck.ok) {
    return NextResponse.json({ error: otpCheck.error, otpRequired: true }, { status: 403 });
  }

  await connectDB();

  const asset = await VideoAsset.findById(id);
  if (!asset) {
    return NextResponse.json({ error: "Video asset not found." }, { status: 404 });
  }
  const ownerId = asset.userId ? asset.userId.toString() : null;
  const isAuthorized = ownerId ? ownerId === session.sub : session.role === "admin";
  if (!isAuthorized) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    // Delete video & attached thumbnail from Cloudflare R2
    if (asset.cloudinaryPublicId) {
      await deleteCloudinaryAsset(asset.cloudinaryPublicId, "video");
    }
    if (asset.thumbnailPublicId) {
      await deleteCloudinaryAsset(asset.thumbnailPublicId, "image");
    }

    await VideoAsset.deleteOne({ _id: asset._id });
    await ActivityLog.create({
      source: "dashboard",
      userId: session.sub,
      action: "delete",
      platform: "cloudinary",
      videoAssetId: asset._id,
      videoTitle: asset.title,
      status: "success",
      reason: "Deleted Media Library asset from Cloudflare R2 and MongoDB with Email OTP.",
    }).catch(() => undefined);

    return NextResponse.json({ ok: true, deletedId: id });
  } catch (error) {
    console.error("[media/DELETE] error:", error);
    const msg = error instanceof Error ? error.message : "Failed to delete media asset.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
