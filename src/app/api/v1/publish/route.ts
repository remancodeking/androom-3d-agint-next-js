import { NextResponse, type NextRequest } from "next/server";
import { authenticateApiKey, resolveExplicitTargetId } from "@/lib/api-auth";
import {
  applyChannelMetadataPresets,
  computeNextQueueSlot,
  runPreFlightChecks,
} from "@/lib/channel-presets";
import { syncCloudinaryPlatformMetadata } from "@/lib/cloudinary";
import { extractR2Key, isR2AssetUrlOrKey, r2Storage } from "@/lib/r2Storage";
import { sendAlertEmail } from "@/lib/resend";
import { ensureFreshChannelToken } from "@/lib/token-queue";
import { buildCloudinaryShortUrl, ensureShortsHashtag, ensureShortsTag } from "@/lib/utils";
import {
  addVideoToYouTubePlaylist,
  parseYouTubeApiError,
  uploadYouTubeThumbnail,
  YT_UPLOAD_BASE,
} from "@/lib/youtube-server";
import {
  ActivityLog,
  UploadJob,
  User,
  VideoAsset,
  type ApiKeyScope,
  type IVideoAsset,
  type PlatformName,
} from "@/models";

export const runtime = "nodejs";
export const maxDuration = 300;

async function notifyPublishFailure(options: {
  title: string;
  platform: string;
  channelName: string;
  jobId: string;
  reason: string;
}) {
  const adminEmail =
    process.env.ADMIN_EMAIL?.trim() ||
    (await User.findOne({ role: "admin" }).lean())?.email ||
    "";
  if (!adminEmail) return;
  await sendAlertEmail({
    to: adminEmail,
    subject: `[Agent Studio] ${options.platform.toUpperCase()} Publish Failed — ${options.title}`,
    headline: `Automated publish failed after 3 attempts`,
    details: [
      `Video: ${options.title}`,
      `Platform: ${options.platform}`,
      `Channel: ${options.channelName}`,
      `Job ID: ${options.jobId}`,
      `Error: ${options.reason}`,
    ],
  }).catch(() => undefined);
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as {
    channel_id?: string;
    target_id?: string;
    youtube_channel_id?: string;
    facebook_page_id?: string;
    tiktok_account_id?: string;
    platform?: PlatformName;
    asset_id?: string;
    video_asset_id?: string;
    video_url?: string;
    title?: string;
    description?: string;
    tags?: string[] | string;
    category_id?: string;
    is_short?: boolean;
    privacy_status?: "public" | "unlisted" | "private";
    schedule_mode?: "immediate" | "next_slot" | "custom";
    publish_at?: string;
    dry_run?: boolean;
    idempotency_key?: string;
  };

  const platform: PlatformName =
    body.platform === "tiktok" || body.platform === "facebook"
      ? body.platform
      : body.facebook_page_id
        ? "facebook"
        : body.tiktok_account_id
          ? "tiktok"
          : "youtube";

  const requiredScope: ApiKeyScope =
    platform === "youtube"
      ? "youtube:publish"
      : platform === "tiktok"
        ? "tiktok:publish"
        : "facebook:publish";

  const explicitTargetId = resolveExplicitTargetId({
    platform,
    youtube_channel_id: body.youtube_channel_id,
    facebook_page_id: body.facebook_page_id,
    tiktok_account_id: body.tiktok_account_id,
    target_id: body.target_id,
    channel_id: body.channel_id,
  });

  const auth = await authenticateApiKey(request, requiredScope, explicitTargetId);
  if (!auth.ok) return auth.response;

  const scheduleMode = body.schedule_mode || "immediate";
  if (
    (scheduleMode === "next_slot" || scheduleMode === "custom") &&
    !auth.apiKey.scopes.includes("schedule:manage")
  ) {
    return NextResponse.json(
      { error: 'Scheduling requires the "schedule:manage" API key scope.' },
      { status: 403 },
    );
  }

  const channel = auth.channel;
  if (channel.platform !== platform) {
    return NextResponse.json(
      {
        error: `Platform mismatch: bound channel "${channel.accountName}" is on ${channel.platform}, not ${platform}.`,
      },
      { status: 400 },
    );
  }

  const idempotencyKey =
    (body.idempotency_key || request.headers.get("idempotency-key") || "").trim();
  if (idempotencyKey) {
    const existing = await UploadJob.findOne({ idempotencyKey }).lean();
    if (existing) {
      return NextResponse.json({
        ok: true,
        deduplicated: true,
        job_id: existing.jobId,
        status: existing.status,
        external_post_id: existing.externalPostId || null,
        external_url: existing.externalUrl || null,
        scheduled_for: existing.scheduledFor ? new Date(existing.scheduledFor).toISOString() : null,
      });
    }
  }

  const resolvedAssetId = body.asset_id || body.video_asset_id;
  let asset: IVideoAsset | null = null;
  if (resolvedAssetId) {
    asset = await VideoAsset.findById(resolvedAssetId);
    if (!asset) {
      return NextResponse.json({ error: "Video asset not found." }, { status: 404 });
    }
  }

  let videoUrl = String(body.video_url || asset?.cloudinaryUrl || "").trim();
  const baseTitle = String(body.title || asset?.title || "").trim();
  const baseDesc = String(body.description ?? asset?.description ?? "").trim();
  const rawTags = Array.isArray(body.tags)
    ? body.tags
    : typeof body.tags === "string"
      ? body.tags.split(",").map((t) => t.trim())
      : asset?.tags || [];

  if (!baseTitle) {
    return NextResponse.json({ error: "Video title is required." }, { status: 400 });
  }

  const isShort = Boolean(body.is_short);
  const presets = applyChannelMetadataPresets({
    title: baseTitle,
    description: baseDesc,
    tags: rawTags,
    categoryId: body.category_id,
    settings: channel.settings,
  });

  const finalTitle = presets.title;
  const finalDescription = isShort
    ? ensureShortsHashtag(presets.description)
    : presets.description;
  const finalTags = isShort ? ensureShortsTag(presets.tags) : presets.tags;

  if (isShort && asset?.aspectRatio === "16:9" && videoUrl) {
    videoUrl = buildCloudinaryShortUrl(videoUrl, "fill");
  }

  const preflight = runPreFlightChecks({
    durationSec: asset?.durationSec,
    aspectRatio: asset?.aspectRatio,
    thumbnailUrl: asset?.thumbnailUrl,
    settings: channel.settings,
  });

  // Resolve smart queue scheduling slot
  let publishAt: Date | null = null;
  if (scheduleMode === "next_slot") {
    publishAt = await computeNextQueueSlot(channel._id, channel.settings);
  } else if (scheduleMode === "custom" && body.publish_at) {
    const parsed = new Date(body.publish_at);
    if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now() + 60_000) {
      return NextResponse.json(
        { error: "Custom publish_at must be a valid future ISO timestamp." },
        { status: 400 },
      );
    }
    publishAt = parsed;
  }

  const jobId = crypto.randomUUID();

  // Dry-run mode: validate channel binding, presets, smart queue slot & preflight without touching YouTube/TikTok/FB
  if (body.dry_run) {
    await UploadJob.create({
      jobId,
      videoId: asset?._id || null,
      channelId: channel._id,
      apiKeyId: auth.apiKey._id,
      platform,
      status: "dry_run",
      dryRun: true,
      attempts: 0,
      ...(publishAt ? { scheduledFor: publishAt } : {}),
      warnings: preflight.warnings,
      ...(idempotencyKey ? { idempotencyKey } : {}),
      resultMeta: {
        finalTitle,
        finalDescription,
        finalTags,
        aiGeneratedLabel: presets.aiGeneratedLabel,
        defaultPlaylistId: presets.defaultPlaylistId,
      },
    });

    await ActivityLog.create({
      source: "api_key",
      apiKeyId: auth.apiKey._id,
      apiKeyName: auth.apiKey.name,
      action: publishAt ? "schedule" : "publish",
      platform,
      channelId: channel._id,
      channelName: channel.accountName,
      videoAssetId: asset?._id || null,
      videoTitle: finalTitle,
      jobId,
      status: "dry_run",
      reason: `Dry-run validated (${scheduleMode}${publishAt ? ` -> ${publishAt.toISOString()}` : ""}).`,
    }).catch(() => undefined);

    return NextResponse.json({
      ok: true,
      job_id: jobId,
      status: "dry_run",
      platform,
      channel_id: channel._id.toString(),
      channel_name: channel.accountName,
      scheduled_for: publishAt ? publishAt.toISOString() : null,
      metadata: {
        title: finalTitle,
        description: finalDescription,
        tags: finalTags,
        category_id: presets.categoryId,
        ai_generated_label: presets.aiGeneratedLabel,
        default_playlist_id: presets.defaultPlaylistId || null,
      },
      preflight_warnings: preflight.warnings,
    });
  }

  // Structurally ready adapters for TikTok / Facebook when keys aren't connected yet
  if (platform === "tiktok" || platform === "facebook") {
    const job = await UploadJob.create({
      jobId,
      videoId: asset?._id || null,
      channelId: channel._id,
      apiKeyId: auth.apiKey._id,
      platform,
      status: "scheduled",
      dryRun: false,
      attempts: 1,
      ...(publishAt ? { scheduledFor: publishAt } : {}),
      warnings: [
        ...preflight.warnings,
        `${platform.toUpperCase()} adapter is structurally ready. Connect ${platform.toUpperCase()} API keys in .env to execute live transfer.`,
      ],
      ...(idempotencyKey ? { idempotencyKey } : {}),
    });

    await ActivityLog.create({
      source: "api_key",
      apiKeyId: auth.apiKey._id,
      apiKeyName: auth.apiKey.name,
      action: publishAt ? "schedule" : "publish",
      platform,
      channelId: channel._id,
      channelName: channel.accountName,
      videoAssetId: asset?._id || null,
      videoTitle: finalTitle,
      jobId,
      status: "processing",
      reason: `Queued for ${platform} adapter (channel presets & smart queue applied).`,
    }).catch(() => undefined);

    return NextResponse.json(
      {
        ok: true,
        job_id: job.jobId,
        status: job.status,
        platform,
        channel_id: channel._id.toString(),
        scheduled_for: publishAt ? publishAt.toISOString() : null,
        warnings: job.warnings,
      },
      { status: 202 },
    );
  }

  // === LIVE YOUTUBE DATA API v3 PUBLISH WITH PROACTIVE TOKEN REFRESH & 3x AUTO-RETRY ===
  if (!videoUrl) {
    return NextResponse.json(
      { error: "Provide `asset_id` (uploaded to Cloudinary) or `video_url`." },
      { status: 400 },
    );
  }

  const job = await UploadJob.create({
    jobId,
    videoId: asset?._id || null,
    channelId: channel._id,
    apiKeyId: auth.apiKey._id,
    platform: "youtube",
    status: "processing",
    dryRun: false,
    attempts: 0,
    maxAttempts: 3,
    ...(publishAt ? { scheduledFor: publishAt } : {}),
    warnings: preflight.warnings,
    ...(idempotencyKey ? { idempotencyKey } : {}),
  });

  const tokenRes = await ensureFreshChannelToken(channel);
  if (!tokenRes.ok) {
    job.status = "failed";
    job.errorMessage = tokenRes.error;
    await job.save();
    return NextResponse.json({ error: tokenRes.error, job_id: jobId }, { status: 401 });
  }

  let videoBytes: ArrayBuffer;
  let videoMime = "video/mp4";
  try {
    const r2Key = isR2AssetUrlOrKey(videoUrl, asset?.cloudinaryPublicId)
      ? extractR2Key(asset?.cloudinaryPublicId || videoUrl)
      : null;

    if (r2Key && r2Storage.isConfigured()) {
      const obj = await r2Storage.getObjectBuffer(r2Key);
      videoMime = obj.contentType || "video/mp4";
      videoBytes = obj.buffer.buffer.slice(
        obj.buffer.byteOffset,
        obj.buffer.byteOffset + obj.buffer.byteLength,
      ) as ArrayBuffer;
    } else {
      const r = await fetch(videoUrl);
      if (!r.ok) throw new Error(`Could not fetch stored video (HTTP ${r.status}).`);
      videoMime = r.headers.get("content-type")?.split(";")[0] || "video/mp4";
      videoBytes = await r.arrayBuffer();
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to download video from media storage.";
    job.status = "failed";
    job.errorMessage = msg;
    await job.save();
    return NextResponse.json({ error: msg, job_id: jobId }, { status: 400 });
  }

  const privacyStatus = publishAt
    ? "private"
    : body.privacy_status === "public" || body.privacy_status === "unlisted"
      ? body.privacy_status
      : "private";

  const ytMetadata = {
    snippet: {
      title: finalTitle,
      description: finalDescription,
      categoryId: presets.categoryId,
      defaultLanguage: presets.language,
      ...(finalTags.length > 0 ? { tags: finalTags } : {}),
    },
    status: {
      privacyStatus,
      selfDeclaredMadeForKids: false,
      containsSyntheticMedia: presets.aiGeneratedLabel,
      ...(publishAt ? { publishAt: publishAt.toISOString() } : {}),
    },
  };

  let uploadedId = "";
  let lastError = "";

  for (let attempt = 1; attempt <= 3; attempt++) {
    job.attempts = attempt;
    job.status = "uploading";
    await job.save();

    try {
      const initRes = await fetch(
        `${YT_UPLOAD_BASE}/videos?uploadType=resumable&part=snippet,status`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tokenRes.accessToken}`,
            "Content-Type": "application/json; charset=UTF-8",
            "X-Upload-Content-Length": String(videoBytes.byteLength),
            "X-Upload-Content-Type": videoMime,
          },
          body: JSON.stringify(ytMetadata),
        },
      );
      if (!initRes.ok) {
        throw new Error(await parseYouTubeApiError(initRes, "Failed to initiate YouTube upload"));
      }
      const uploadLoc = initRes.headers.get("location");
      if (!uploadLoc) throw new Error("YouTube did not return a resumable upload location.");

      const putRes = await fetch(uploadLoc, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${tokenRes.accessToken}`,
          "Content-Type": videoMime,
          "Content-Length": String(videoBytes.byteLength),
        },
        body: videoBytes,
      });
      if (!putRes.ok) {
        throw new Error(await parseYouTubeApiError(putRes, "Failed transferring bytes to YouTube"));
      }
      const uploaded = (await putRes.json()) as { id: string };
      uploadedId = uploaded.id;
      break;
    } catch (err) {
      lastError = err instanceof Error ? err.message : "YouTube upload error.";
      if (attempt < 3) {
        await ActivityLog.create({
          source: "api_key",
          apiKeyId: auth.apiKey._id,
          apiKeyName: auth.apiKey.name,
          action: "retry",
          platform: "youtube",
          channelId: channel._id,
          channelName: channel.accountName,
          videoAssetId: asset?._id || null,
          videoTitle: finalTitle,
          jobId,
          status: "processing",
          reason: `Attempt ${attempt}/3 failed (${lastError}). Retrying...`,
        }).catch(() => undefined);
        await new Promise((r) => setTimeout(r, 1200 * attempt));
      }
    }
  }

  if (!uploadedId) {
    job.status = "failed";
    job.errorMessage = lastError;
    await job.save();

    if (asset) {
      asset.platformStatus.youtube.status = "failed";
      asset.platformStatus.youtube.lastUpdatedAt = new Date();
      await asset.save();
    }

    await ActivityLog.create({
      source: "api_key",
      apiKeyId: auth.apiKey._id,
      apiKeyName: auth.apiKey.name,
      action: publishAt ? "schedule" : "publish",
      platform: "youtube",
      channelId: channel._id,
      channelName: channel.accountName,
      videoAssetId: asset?._id || null,
      videoTitle: finalTitle,
      jobId,
      status: "failed",
      reason: `Failed after 3 retries: ${lastError}`,
    }).catch(() => undefined);

    await notifyPublishFailure({
      title: finalTitle,
      platform: "youtube",
      channelName: channel.accountName,
      jobId,
      reason: lastError,
    });

    return NextResponse.json({ error: lastError, job_id: jobId, status: "failed" }, { status: 502 });
  }

  // Optional thumbnail (non-Shorts) + default playlist preset
  if (!isShort && asset?.thumbnailUrl) {
    try {
      const tr = await fetch(asset.thumbnailUrl);
      if (tr.ok) {
        const bytes = await tr.arrayBuffer();
        if (bytes.byteLength > 0 && bytes.byteLength <= 2 * 1024 * 1024) {
          await uploadYouTubeThumbnail(
            tokenRes.accessToken,
            uploadedId,
            bytes,
            tr.headers.get("content-type")?.split(";")[0] || "image/jpeg",
          );
        }
      }
    } catch {
      // Non-fatal
    }
  }
  if (presets.defaultPlaylistId) {
    await addVideoToYouTubePlaylist(tokenRes.accessToken, presets.defaultPlaylistId, uploadedId).catch(
      () => undefined,
    );
  }

  const liveUrl = isShort
    ? `https://www.youtube.com/shorts/${uploadedId}`
    : `https://www.youtube.com/watch?v=${uploadedId}`;
  const ytSyncStatus = publishAt ? "scheduled" : "uploaded";

  if (asset) {
    asset.channelId = channel._id;
    asset.platformStatus.youtube = {
      status: ytSyncStatus,
      videoId: uploadedId,
      url: liveUrl,
      ...(publishAt ? { scheduledFor: publishAt } : {}),
      lastUpdatedAt: new Date(),
    };
    asset.status = publishAt ? "scheduled" : "published";
    await asset.save();

    if (asset.cloudinaryPublicId) {
      await syncCloudinaryPlatformMetadata({
        publicId: asset.cloudinaryPublicId,
        platform: "youtube",
        status: ytSyncStatus,
        externalId: uploadedId,
      });
    }
  }

  job.status = ytSyncStatus;
  job.externalPostId = uploadedId;
  job.externalUrl = liveUrl;
  await job.save();

  await ActivityLog.create({
    source: "api_key",
    apiKeyId: auth.apiKey._id,
    apiKeyName: auth.apiKey.name,
    action: publishAt ? "schedule" : "publish",
    platform: "youtube",
    channelId: channel._id,
    channelName: channel.accountName,
    videoAssetId: asset?._id || null,
    videoTitle: finalTitle,
    jobId,
    status: "success",
    reason: publishAt
      ? `Scheduled via API key "${auth.apiKey.name}" for ${publishAt.toISOString()}`
      : `Published via API key "${auth.apiKey.name}" (${liveUrl})`,
  }).catch(() => undefined);

  return NextResponse.json(
    {
      ok: true,
      job_id: jobId,
      status: ytSyncStatus,
      platform: "youtube",
      channel_id: channel._id.toString(),
      video_id: uploadedId,
      live_url: liveUrl,
      scheduled_for: publishAt ? publishAt.toISOString() : null,
      preflight_warnings: preflight.warnings,
    },
    { status: 201 },
  );
}
