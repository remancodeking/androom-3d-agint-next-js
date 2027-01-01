import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import {
  CLOUDINARY_THUMBNAILS_FOLDER,
  createSignedUploadParams,
  getVideoCloudinaryFolder,
  isCloudinaryConfigured,
  uploadFileToCloudinary,
} from "@/lib/cloudinary";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { VideoAsset, type MediaFolder, type VideoLanguage } from "@/models";

export const runtime = "nodejs";
export const maxDuration = 300;

function makeUniqueSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  const suffix = Math.random().toString(36).slice(2, 7);
  return `${base || "video"}-${suffix}`;
}

function normalizeFolder(raw: unknown): MediaFolder {
  const v = String(raw || "shared").toLowerCase();
  if (v === "youtube" || v === "tiktok" || v === "facebook" || v === "all") return v;
  return "shared";
}

function normalizeLanguage(raw: unknown): VideoLanguage {
  const v = String(raw || "ur").toLowerCase();
  if (v === "en" || v === "ar") return v;
  return "ur";
}

export async function POST(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isCloudinaryConfigured()) {
    return NextResponse.json(
      {
        error:
          "Cloudflare R2 credentials are missing in .env.local (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME).",
      },
      { status: 503 },
    );
  }

  const contentType = request.headers.get("content-type") || "";

  // Mode A: JSON — either generate signed browser-to-Cloudinary params OR register uploaded asset in MongoDB
  if (contentType.includes("application/json")) {
    try {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const action = String(body.action || "register");

      if (action === "sign") {
        const resourceType = body.resourceType === "image" ? "image" : "video";
        const folderKey = normalizeFolder(body.folder);
        const targetFolder =
          resourceType === "image"
            ? CLOUDINARY_THUMBNAILS_FOLDER
            : getVideoCloudinaryFolder(folderKey);

        const signed = createSignedUploadParams({
          folder: targetFolder,
          resourceType,
          tags:
            resourceType === "video"
              ? ["androon3d", `folder_${folderKey}`, "yt_status_not_uploaded"]
              : ["androon3d", "thumbnail"],
          context:
            resourceType === "video"
              ? { yt_status: "not_uploaded", folder: folderKey }
              : undefined,
        });

        return NextResponse.json({ ok: true, signed });
      }

      // action === "register": persist completed direct Cloudinary upload into MongoDB
      if (!isDatabaseConfigured()) {
        return NextResponse.json({ error: "MongoDB is not configured." }, { status: 503 });
      }
      await connectDB();

      const title = String(body.title || "").trim();
      const cloudinaryUrl = String(body.cloudinaryUrl || "").trim();
      const cloudinaryPublicId = String(body.cloudinaryPublicId || "").trim();

      if (!title || !cloudinaryUrl) {
        return NextResponse.json(
          { error: "Title and Cloudinary video URL are required." },
          { status: 400 },
        );
      }

      const tags = Array.isArray(body.tags)
        ? body.tags.map((t) => String(t).trim()).filter(Boolean)
        : String(body.tags || "")
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean);

      const folder = normalizeFolder(body.folder);
      const language = normalizeLanguage(body.language);
      const durationSec = Math.max(0, Math.round(Number(body.durationSec || 0)));
      const aspectRatio = body.aspectRatio === "16:9" ? "16:9" : "9:16";

      const created = await VideoAsset.create({
        userId: session.sub,
        title,
        slug: makeUniqueSlug(title),
        description: String(body.description || "").trim(),
        tags,
        language,
        durationSec,
        aspectRatio,
        cloudinaryUrl,
        cloudinaryPublicId,
        thumbnailUrl: String(body.thumbnailUrl || "").trim(),
        thumbnailPublicId: String(body.thumbnailPublicId || "").trim(),
        folder,
        status: "draft",
        platformStatus: {
          youtube: { status: "not_uploaded" },
          tiktok: { status: "not_uploaded" },
          facebook: { status: "not_uploaded" },
        },
      });

      return NextResponse.json({ ok: true, id: created._id.toString(), item: created }, { status: 201 });
    } catch (error) {
      console.error("[media/upload JSON] error:", error);
      const msg = error instanceof Error ? error.message : "Failed to process Cloudinary request.";
      return NextResponse.json({ error: msg }, { status: 500 });
    }
  }

  // Mode B: Multipart server-side upload to Cloudinary + MongoDB
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json({ error: "MongoDB is not configured." }, { status: 503 });
    }
    await connectDB();

    const fd = await request.formData();
    const file = fd.get("file");
    const thumbnail = fd.get("thumbnail");
    const title = String(fd.get("title") || "").trim();
    const description = String(fd.get("description") || "").trim();
    const tags = String(fd.get("tags") || "")
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const folder = normalizeFolder(fd.get("folder"));
    const language = normalizeLanguage(fd.get("language"));
    const clientDurationSec = Math.max(0, Math.round(Number(fd.get("durationSec") || 0)));

    if (!title) {
      return NextResponse.json({ error: "Video title is required." }, { status: 400 });
    }
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: "Please attach an MP4 video file." }, { status: 400 });
    }

    const videoBuffer = await file.arrayBuffer();
    const uploadedVideo = await uploadFileToCloudinary({
      buffer: videoBuffer,
      filename: file.name || "video.mp4",
      mimeType: file.type || "video/mp4",
      folder: getVideoCloudinaryFolder(folder),
      resourceType: "video",
      tags: ["androon3d", `folder_${folder}`, "yt_status_not_uploaded"],
      context: { yt_status: "not_uploaded", folder },
    });

    let thumbnailUrl = "";
    let thumbnailPublicId = "";
    if (thumbnail instanceof File && thumbnail.size > 0) {
      const thumbBuffer = await thumbnail.arrayBuffer();
      const uploadedThumb = await uploadFileToCloudinary({
        buffer: thumbBuffer,
        filename: thumbnail.name || "thumb.jpg",
        mimeType: thumbnail.type || "image/jpeg",
        folder: CLOUDINARY_THUMBNAILS_FOLDER,
        resourceType: "image",
        tags: ["androon3d", "thumbnail"],
      });
      thumbnailUrl = uploadedThumb.secureUrl;
      thumbnailPublicId = uploadedThumb.publicId;
    }

    const aspectRatio =
      uploadedVideo.width > 0 && uploadedVideo.height > 0 && uploadedVideo.width > uploadedVideo.height
        ? "16:9"
        : "9:16";

    const created = await VideoAsset.create({
      userId: session.sub,
      title,
      slug: makeUniqueSlug(title),
      description,
      tags,
      language,
      durationSec: uploadedVideo.durationSec || clientDurationSec,
      aspectRatio,
      cloudinaryUrl: uploadedVideo.secureUrl,
      cloudinaryPublicId: uploadedVideo.publicId,
      thumbnailUrl,
      thumbnailPublicId,
      folder,
      status: "draft",
      platformStatus: {
        youtube: { status: "not_uploaded" },
        tiktok: { status: "not_uploaded" },
        facebook: { status: "not_uploaded" },
      },
    });

    return NextResponse.json({ ok: true, id: created._id.toString(), item: created }, { status: 201 });
  } catch (error) {
    console.error("[media/upload multipart] error:", error);
    const msg = error instanceof Error ? error.message : "Failed to upload video to Cloudinary.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
