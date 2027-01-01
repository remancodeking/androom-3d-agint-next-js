import { NextResponse, type NextRequest } from "next/server";
import { authenticateApiKey, resolveExplicitTargetId } from "@/lib/api-auth";
import { applyChannelMetadataPresets, runPreFlightChecks } from "@/lib/channel-presets";
import {
  CLOUDINARY_THUMBNAILS_FOLDER,
  getVideoCloudinaryFolder,
  isCloudinaryConfigured,
  uploadFileToCloudinary,
} from "@/lib/cloudinary";
import { sendAlertEmail } from "@/lib/resend";
import {
  ActivityLog,
  UploadJob,
  User,
  VideoAsset,
  type MediaFolder,
  type VideoLanguage,
} from "@/models";

export const runtime = "nodejs";
export const maxDuration = 300;

async function notifyFailure(title: string, channelName: string, reason: string, jobId: string) {
  const adminEmail =
    process.env.ADMIN_EMAIL?.trim() ||
    (await User.findOne({ role: "admin" }).lean())?.email ||
    "";
  if (!adminEmail) return;
  await sendAlertEmail({
    to: adminEmail,
    subject: `[Vidbrix Studio] Upload Failed After 3 Retries — ${title}`,
    headline: `Cloudflare R2 upload failed after 3 attempts`,
    details: [
      `Video: ${title}`,
      `Channel: ${channelName}`,
      `Job ID: ${jobId}`,
      `Reason: ${reason}`,
    ],
  }).catch(() => undefined);
}

export async function POST(request: NextRequest) {
  const contentType = request.headers.get("content-type") || "";
  const queryTargetId = resolveExplicitTargetId({
    platform: request.nextUrl.searchParams.get("platform"),
    youtube_channel_id: request.nextUrl.searchParams.get("youtube_channel_id"),
    facebook_page_id: request.nextUrl.searchParams.get("facebook_page_id"),
    tiktok_account_id: request.nextUrl.searchParams.get("tiktok_account_id"),
    target_id: request.nextUrl.searchParams.get("target_id"),
    channel_id: request.nextUrl.searchParams.get("channel_id"),
  });
  let channelIdParam = queryTargetId;
  let title = "";
  let description = "";
  let tags: string[] = [];
  let folder: MediaFolder = "shared";
  let language: VideoLanguage | "" = "";
  let dryRun = false;
  let idempotencyKey = request.headers.get("idempotency-key")?.trim() || "";
  let videoFile: File | null = null;
  let thumbFile: File | null = null;
  let videoUrl = "";
  let durationSec = 0;
  let aspectRatio: "9:16" | "16:9" = "9:16";

  if (contentType.includes("multipart/form-data")) {
    const fd = await request.formData();
    channelIdParam = resolveExplicitTargetId(
      {
        platform: String(fd.get("platform") || ""),
        youtube_channel_id: String(fd.get("youtube_channel_id") || ""),
        facebook_page_id: String(fd.get("facebook_page_id") || ""),
        tiktok_account_id: String(fd.get("tiktok_account_id") || ""),
        target_id: String(fd.get("target_id") || ""),
        channel_id: String(fd.get("channel_id") || ""),
      },
      channelIdParam,
    );
    title = String(fd.get("title") || "").trim();
    description = String(fd.get("description") || "").trim();
    tags = String(fd.get("tags") || "")
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const f = String(fd.get("folder") || "shared").toLowerCase();
    if (f === "youtube" || f === "tiktok" || f === "facebook" || f === "shared" || f === "all") {
      folder = f;
    }
    const lang = String(fd.get("language") || "").toLowerCase();
    if (lang === "ur" || lang === "en" || lang === "ar" || lang === "hi" || lang === "es") {
      language = lang;
    }
    dryRun = String(fd.get("dry_run") || "false").toLowerCase() === "true";
    idempotencyKey = String(fd.get("idempotency_key") || idempotencyKey).trim();
    videoUrl = String(fd.get("video_url") || "").trim();
    durationSec = Number(fd.get("duration_sec") || 0) || 0;
    aspectRatio = String(fd.get("aspect_ratio") || "9:16") === "16:9" ? "16:9" : "9:16";
    const maybeVideo = fd.get("file");
    if (maybeVideo instanceof File && maybeVideo.size > 0) videoFile = maybeVideo;
    const maybeThumb = fd.get("thumbnail");
    if (maybeThumb instanceof File && maybeThumb.size > 0) thumbFile = maybeThumb;
  } else {
    const body = (await request.json().catch(() => ({}))) as {
      platform?: string;
      youtube_channel_id?: string;
      facebook_page_id?: string;
      tiktok_account_id?: string;
      target_id?: string;
      channel_id?: string;
      title?: string;
      description?: string;
      tags?: string[] | string;
      folder?: MediaFolder;
      language?: VideoLanguage;
      dry_run?: boolean;
      idempotency_key?: string;
      video_url?: string;
      duration_sec?: number;
      aspect_ratio?: "9:16" | "16:9";
    };
    channelIdParam = resolveExplicitTargetId(body, channelIdParam);
    title = String(body.title || "").trim();
    description = String(body.description || "").trim();
    tags = Array.isArray(body.tags)
      ? body.tags.map((t) => t.trim()).filter(Boolean)
      : String(body.tags || "")
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
    if (body.folder) folder = body.folder;
    if (body.language) language = body.language;
    dryRun = Boolean(body.dry_run);
    idempotencyKey = String(body.idempotency_key || idempotencyKey).trim();
    videoUrl = String(body.video_url || "").trim();
    durationSec = Number(body.duration_sec || 0) || 0;
    aspectRatio = body.aspect_ratio === "16:9" ? "16:9" : "9:16";
  }

  const auth = await authenticateApiKey(request, "r2:upload", channelIdParam);
  if (!auth.ok) return auth.response;

  const channel = auth.channel;
  const resolvedLang = (language || channel.language || "en") as VideoLanguage;
  if (!title) {
    title = videoFile?.name?.replace(/\.[^.]+$/, "") || `Video ${new Date().toISOString().slice(0, 10)}`;
  }

  // Duplicate-upload protection via idempotency_key
  if (idempotencyKey) {
    const existingJob = await UploadJob.findOne({ idempotencyKey }).lean();
    if (existingJob) {
      return NextResponse.json({
        ok: true,
        deduplicated: true,
        job_id: existingJob.jobId,
        status: existingJob.status,
        asset_id: existingJob.videoId ? existingJob.videoId.toString() : null,
        cloudinary_url: existingJob.externalUrl || null,
        warnings: existingJob.warnings || [],
      });
    }
  }

  const presetPreview = applyChannelMetadataPresets({
    title,
    description,
    tags,
    settings: channel.settings,
  });

  const preflight = runPreFlightChecks({
    durationSec,
    aspectRatio,
    thumbnailUrl: thumbFile ? "attached" : "",
    settings: channel.settings,
  });

  const jobId = crypto.randomUUID();

  // Dry-run validation mode (zero Cloudinary writes)
  if (dryRun) {
    await UploadJob.create({
      jobId,
      channelId: channel._id,
      apiKeyId: auth.apiKey._id,
      platform: "cloudinary",
      status: "dry_run",
      dryRun: true,
      attempts: 0,
      warnings: preflight.warnings,
      ...(idempotencyKey ? { idempotencyKey } : {}),
      resultMeta: {
        resolvedTitle: presetPreview.title,
        resolvedLanguage: resolvedLang,
        channelName: channel.accountName,
      },
    });

    await ActivityLog.create({
      source: "api_key",
      apiKeyId: auth.apiKey._id,
      apiKeyName: auth.apiKey.name,
      action: "upload",
      platform: "cloudinary",
      channelId: channel._id,
      channelName: channel.accountName,
      videoTitle: presetPreview.title,
      jobId,
      status: "dry_run",
      reason: "Dry-run upload validated cleanly with channel presets & pre-flight checks.",
    }).catch(() => undefined);

    return NextResponse.json({
      ok: true,
      job_id: jobId,
      status: "dry_run",
      channel_id: channel._id.toString(),
      channel_name: channel.accountName,
      preview: presetPreview,
      preflight_warnings: preflight.warnings,
    });
  }

  if (!videoFile && !videoUrl) {
    return NextResponse.json(
      { error: "Provide an MP4 `file` (multipart) or `video_url` (https://...)." },
      { status: 400 },
    );
  }

  if (!isCloudinaryConfigured()) {
    return NextResponse.json(
      { error: "Cloudflare R2 credentials are not configured on the server." },
      { status: 503 },
    );
  }

  const job = await UploadJob.create({
    jobId,
    channelId: channel._id,
    apiKeyId: auth.apiKey._id,
    platform: "cloudinary",
    status: "processing",
    dryRun: false,
    attempts: 0,
    maxAttempts: 3,
    warnings: preflight.warnings,
    ...(idempotencyKey ? { idempotencyKey } : {}),
  });

  let videoBytes: ArrayBuffer;
  let filename = videoFile?.name || `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.mp4`;
  let mimeType = videoFile?.type || "video/mp4";

  try {
    if (videoFile) {
      videoBytes = await videoFile.arrayBuffer();
    } else {
      const r = await fetch(videoUrl);
      if (!r.ok) {
        throw new Error(`Failed to fetch remote video_url (HTTP ${r.status}).`);
      }
      mimeType = r.headers.get("content-type")?.split(";")[0] || "video/mp4";
      videoBytes = await r.arrayBuffer();
      if (!filename.endsWith(".mp4")) filename = `${filename}.mp4`;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to read input video.";
    job.status = "failed";
    job.errorMessage = msg;
    await job.save();
    return NextResponse.json({ error: msg, job_id: jobId }, { status: 400 });
  }

  // Up to 3 automatic retries for Cloudinary transfer
  let lastError = "";
  let uploadedVideo: Awaited<ReturnType<typeof uploadFileToCloudinary>> | null = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    job.attempts = attempt;
    await job.save();
    try {
      uploadedVideo = await uploadFileToCloudinary({
        buffer: videoBytes,
        filename,
        mimeType,
        folder: getVideoCloudinaryFolder(folder),
        resourceType: "video",
        tags: ["agent-studio", channel.platform, resolvedLang],
        context: {
          channel_id: channel._id.toString(),
          language: resolvedLang,
        },
      });
      break;
    } catch (err) {
      lastError = err instanceof Error ? err.message : "Cloudflare R2 upload failed.";
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    }
  }

  if (!uploadedVideo) {
    job.status = "failed";
    job.errorMessage = lastError;
    await job.save();

    await ActivityLog.create({
      source: "api_key",
      apiKeyId: auth.apiKey._id,
      apiKeyName: auth.apiKey.name,
      action: "upload",
      platform: "cloudinary",
      channelId: channel._id,
      channelName: channel.accountName,
      videoTitle: title,
      jobId,
      status: "failed",
      reason: `Failed after 3 attempts: ${lastError}`,
    }).catch(() => undefined);

    await notifyFailure(title, channel.accountName, lastError, jobId);
    return NextResponse.json({ error: lastError, job_id: jobId, status: "failed" }, { status: 502 });
  }

  // Optional custom thumbnail upload
  let thumbnailUrl = "";
  let thumbnailPublicId = "";
  if (thumbFile) {
    try {
      const uploadedThumb = await uploadFileToCloudinary({
        buffer: await thumbFile.arrayBuffer(),
        filename: thumbFile.name || "thumb.jpg",
        mimeType: thumbFile.type || "image/jpeg",
        folder: CLOUDINARY_THUMBNAILS_FOLDER,
        resourceType: "image",
        tags: ["agent-studio", "thumbnail"],
      });
      thumbnailUrl = uploadedThumb.secureUrl;
      thumbnailPublicId = uploadedThumb.publicId;
    } catch {
      job.warnings = [...(job.warnings || []), "Video uploaded, but custom thumbnail failed."];
    }
  }

  const detectedAspect: "9:16" | "16:9" =
    uploadedVideo.width > 0 && uploadedVideo.height > 0
      ? uploadedVideo.width > uploadedVideo.height
        ? "16:9"
        : "9:16"
      : aspectRatio;

  const finalDuration = uploadedVideo.durationSec || durationSec;
  const finalPreflight = runPreFlightChecks({
    durationSec: finalDuration,
    aspectRatio: detectedAspect,
    thumbnailUrl,
    settings: channel.settings,
  });

  const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 48)}-${Date.now().toString(36)}`;
  const asset = await VideoAsset.create({
    title,
    slug,
    description,
    tags,
    language: resolvedLang,
    durationSec: finalDuration,
    aspectRatio: detectedAspect,
    cloudinaryUrl: uploadedVideo.secureUrl,
    cloudinaryPublicId: uploadedVideo.publicId,
    thumbnailUrl,
    thumbnailPublicId,
    channelId: channel._id,
    folder,
    status: "draft",
    ...(idempotencyKey ? { idempotencyKey } : {}),
  });

  job.videoId = asset._id;
  job.status = "completed";
  job.externalPostId = uploadedVideo.publicId;
  job.externalUrl = uploadedVideo.secureUrl;
  job.warnings = finalPreflight.warnings;
  job.resultMeta = {
    assetId: asset._id.toString(),
    durationSec: finalDuration,
    aspectRatio: detectedAspect,
  };
  await job.save();

  await ActivityLog.create({
    source: "api_key",
    apiKeyId: auth.apiKey._id,
    apiKeyName: auth.apiKey.name,
    action: "upload",
    platform: "cloudinary",
    channelId: channel._id,
    channelName: channel.accountName,
    videoAssetId: asset._id,
    videoTitle: asset.title,
    jobId,
    status: "success",
    reason: `Uploaded to Cloudflare R2 (${finalDuration}s, ${detectedAspect}).`,
  }).catch(() => undefined);

  return NextResponse.json(
    {
      ok: true,
      job_id: jobId,
      status: "completed",
      asset_id: asset._id.toString(),
      channel_id: channel._id.toString(),
      cloudinary_url: uploadedVideo.secureUrl,
      r2_url: uploadedVideo.secureUrl,
      r2_key: uploadedVideo.publicId,
      thumbnail_url: thumbnailUrl || null,
      duration_sec: finalDuration,
      aspect_ratio: detectedAspect,
      preflight_warnings: finalPreflight.warnings,
    },
    { status: 201 },
  );
}
