import { NextResponse, type NextRequest } from "next/server";
import { applyChannelMetadataPresets, runPreFlightChecks } from "@/lib/channel-presets";
import { extractR2Key, isR2AssetUrlOrKey, r2Storage, syncR2PlatformMetadata } from "@/lib/r2Storage";
import {
  buildCloudinaryShortUrl,
  ensureShortsHashtag,
  ensureShortsTag,
} from "@/lib/utils";
import {
  addVideoToYouTubePlaylist,
  parseYouTubeApiError,
  requireYouTubeContext,
  uploadYouTubeThumbnail,
  YT_UPLOAD_BASE,
} from "@/lib/youtube-server";
import { ActivityLog, VideoAsset, type IVideoAsset } from "@/models";

export const runtime = "nodejs";
export const maxDuration = 300;

const ALLOWED_VIDEO_TYPES = new Set([
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-matroska",
  "video/mpeg",
  "video/x-msvideo",
  "application/octet-stream",
]);

export async function POST(request: NextRequest) {
  const ctx = await requireYouTubeContext(request);
  if (!ctx.ok) return ctx.response;

  try {
    const formData = await request.formData();

    const file = formData.get("file");
    const mediaAssetId = String(formData.get("mediaAssetId") || "").trim();
    const isShort = String(formData.get("isShort") || "false").toLowerCase() === "true";
    const shortTransform =
      String(formData.get("shortTransform") || "fill").toLowerCase() === "pad" ? "pad" : "fill";
    let videoUrl = String(formData.get("videoUrl") || "").trim();
    let title = String(formData.get("title") || "").trim();
    let description = String(formData.get("description") || "").trim();
    let rawTags = String(formData.get("tags") || "");
    const categoryId = String(formData.get("categoryId") || "28").trim() || "28";
    const requestedPrivacy = String(formData.get("privacyStatus") || "private").trim().toLowerCase();
    const rawPublishAt = String(formData.get("publishAt") || "").trim();
    const madeForKids =
      String(formData.get("selfDeclaredMadeForKids") || "false").toLowerCase() === "true";
    const explicitPlaylistId = String(formData.get("playlistId") || "").trim();
    const rawChecklistJson = String(formData.get("postUploadChecklist") || "").trim();
    const thumbnail = formData.get("thumbnail");
    const formThumbnailUrl = String(formData.get("thumbnailUrl") || "").trim();
    const formThumbnailR2Key = String(formData.get("thumbnailR2Key") || "").trim();

    // If mediaAssetId is provided (Media Library import), load VideoAsset from MongoDB
    let mediaAsset: IVideoAsset | null = null;
    if (mediaAssetId) {
      mediaAsset = await VideoAsset.findById(mediaAssetId);
      if (!mediaAsset) {
        return NextResponse.json(
          { error: "Selected Media Library video was not found." },
          { status: 404 },
        );
      }
      if (!videoUrl && mediaAsset.cloudinaryUrl) videoUrl = mediaAsset.cloudinaryUrl;
      if (!title) title = mediaAsset.title;
      if (!description && mediaAsset.description) description = mediaAsset.description;
      if (!rawTags && mediaAsset.tags?.length) rawTags = mediaAsset.tags.join(", ");
    }

    // Apply YouTube Shorts rules automatically when isShort is enabled
    if (isShort) {
      if (mediaAsset && mediaAsset.durationSec > 180) {
        return NextResponse.json(
          {
            error: `Video duration (${mediaAsset.durationSec}s) exceeds the 3-minute (180s) YouTube Shorts limit. Upload it as a standard YouTube video instead.`,
          },
          { status: 400 },
        );
      }
      if (mediaAsset && mediaAsset.aspectRatio === "16:9" && videoUrl) {
        videoUrl = buildCloudinaryShortUrl(videoUrl, shortTransform);
      }
      description = ensureShortsHashtag(description);
    }

    if (!title) {
      return NextResponse.json({ error: "Video title is required." }, { status: 400 });
    }
    if (title.length > 100) {
      return NextResponse.json(
        { error: "YouTube video titles must be 100 characters or fewer." },
        { status: 400 },
      );
    }

    let videoBytes: ArrayBuffer;
    let videoMimeType = "video/mp4";

    if (file instanceof File && file.size > 0) {
      if (file.type && !ALLOWED_VIDEO_TYPES.has(file.type)) {
        return NextResponse.json(
          { error: `Unsupported video file type (${file.type}). Please upload MP4, MOV, or WebM.` },
          { status: 400 },
        );
      }
      videoMimeType = file.type || "video/mp4";
      videoBytes = await file.arrayBuffer();
    } else if (videoUrl || mediaAsset?.cloudinaryPublicId) {
      const r2Key = isR2AssetUrlOrKey(videoUrl, mediaAsset?.cloudinaryPublicId)
        ? extractR2Key(mediaAsset?.cloudinaryPublicId || videoUrl)
        : null;

      if (r2Key && r2Storage.isConfigured()) {
        const obj = await r2Storage.getObjectBuffer(r2Key);
        videoMimeType = obj.contentType || "video/mp4";
        videoBytes = obj.buffer.buffer.slice(
          obj.buffer.byteOffset,
          obj.buffer.byteOffset + obj.buffer.byteLength,
        ) as ArrayBuffer;
      } else {
        if (!/^https?:\/\//i.test(videoUrl)) {
          return NextResponse.json(
            { error: "Video URL must start with http:// or https://." },
            { status: 400 },
          );
        }
        const remoteRes = await fetch(videoUrl);
        if (!remoteRes.ok) {
          return NextResponse.json(
            { error: `Could not fetch video from URL (HTTP ${remoteRes.status}).` },
            { status: 400 },
          );
        }
        videoMimeType = remoteRes.headers.get("content-type")?.split(";")[0] || "video/mp4";
        videoBytes = await remoteRes.arrayBuffer();
      }
    } else {
      return NextResponse.json(
        { error: "Please attach an MP4 video file or provide a valid video URL." },
        { status: 400 },
      );
    }

    if (videoBytes.byteLength === 0) {
      return NextResponse.json({ error: "Uploaded video file is empty." }, { status: 400 });
    }

    const parsedTags = rawTags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 30);

    // Apply active channel presets (title prefix/suffix, appended footer, default hashtags, AI disclosure)
    const presetApplied = applyChannelMetadataPresets({
      title,
      description,
      tags: isShort ? ensureShortsTag(parsedTags) : parsedTags,
      categoryId,
      settings: ctx.account.settings,
    });
    title = presetApplied.title;
    description = isShort ? ensureShortsHashtag(presetApplied.description) : presetApplied.description;
    const tags = isShort ? ensureShortsTag(presetApplied.tags) : presetApplied.tags;

    const preflight = runPreFlightChecks({
      durationSec: mediaAsset?.durationSec,
      aspectRatio: mediaAsset?.aspectRatio,
      thumbnailUrl: mediaAsset?.thumbnailUrl,
      settings: ctx.account.settings,
    });

    let privacyStatus: "public" | "unlisted" | "private" =
      requestedPrivacy === "public" || requestedPrivacy === "unlisted"
        ? requestedPrivacy
        : "private";

    let publishAtIso: string | undefined;
    if (rawPublishAt) {
      const parsedDate = new Date(rawPublishAt);
      if (Number.isNaN(parsedDate.getTime())) {
        return NextResponse.json({ error: "Invalid schedule date/time format." }, { status: 400 });
      }
      if (parsedDate.getTime() <= Date.now() + 60_000) {
        return NextResponse.json(
          { error: "Scheduled publish time must be in the future." },
          { status: 400 },
        );
      }
      publishAtIso = parsedDate.toISOString();
      // YouTube Data API v3 requires privacyStatus='private' whenever publishAt is set
      privacyStatus = "private";
    }

    const metadata = {
      snippet: {
        title,
        description,
        categoryId: presetApplied.categoryId,
        defaultLanguage: presetApplied.language,
        ...(tags.length > 0 ? { tags } : {}),
      },
      status: {
        privacyStatus,
        selfDeclaredMadeForKids: madeForKids,
        containsSyntheticMedia: presetApplied.aiGeneratedLabel,
        ...(publishAtIso ? { publishAt: publishAtIso } : {}),
      },
    };

    // Step 1: Initialize Resumable Upload Session
    const initRes = await fetch(
      `${YT_UPLOAD_BASE}/videos?uploadType=resumable&part=snippet,status`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${ctx.accessToken}`,
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Length": String(videoBytes.byteLength),
          "X-Upload-Content-Type": videoMimeType,
        },
        body: JSON.stringify(metadata),
      },
    );

    if (!initRes.ok) {
      const errMsg = await parseYouTubeApiError(initRes, "Failed to initiate YouTube upload");
      if (mediaAsset) {
        mediaAsset.platformStatus.youtube.status = "failed";
        mediaAsset.platformStatus.youtube.lastUpdatedAt = new Date();
        await mediaAsset.save();
        if (mediaAsset.cloudinaryPublicId) {
          await syncR2PlatformMetadata({
            publicId: mediaAsset.cloudinaryPublicId,
            platform: "youtube",
            status: "failed",
          });
        }
      }
      return NextResponse.json({ error: errMsg }, { status: initRes.status >= 400 ? initRes.status : 500 });
    }

    const uploadLocation = initRes.headers.get("location");
    if (!uploadLocation) {
      return NextResponse.json(
        { error: "YouTube did not return a resumable upload URL." },
        { status: 502 },
      );
    }

    // Step 2: Upload Video Bytes
    const putRes = await fetch(uploadLocation, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${ctx.accessToken}`,
        "Content-Type": videoMimeType,
        "Content-Length": String(videoBytes.byteLength),
      },
      body: videoBytes,
    });

    if (!putRes.ok) {
      const errMsg = await parseYouTubeApiError(putRes, "Failed while transferring video bytes to YouTube");
      return NextResponse.json({ error: errMsg }, { status: putRes.status >= 400 ? putRes.status : 500 });
    }

    const uploaded = (await putRes.json()) as {
      id: string;
      snippet?: { title?: string };
      status?: { privacyStatus?: string };
    };

    // Step 3: Optional Custom Thumbnail via thumbnails.set
    // Skipped automatically for YouTube Shorts (YouTube auto-selects a frame for Shorts)
    let thumbnailWarning: string | null = null;
    if (!isShort) {
      if (thumbnail instanceof File && thumbnail.size > 0) {
        if (thumbnail.size > 2 * 1024 * 1024) {
          thumbnailWarning = "Video uploaded, but thumbnail was skipped (must be ≤ 2 MB).";
        } else {
          const thumbBytes = await thumbnail.arrayBuffer();
          const thumbRes = await uploadYouTubeThumbnail(
            ctx.accessToken,
            uploaded.id,
            thumbBytes,
            thumbnail.type || "image/jpeg",
          );
          if (!thumbRes.ok) {
            thumbnailWarning = `Video uploaded, but custom thumbnail failed: ${thumbRes.error}`;
          }
        }
      } else if (
        formThumbnailUrl ||
        formThumbnailR2Key ||
        mediaAsset?.thumbnailUrl ||
        mediaAsset?.thumbnailPublicId
      ) {
        try {
          let thumbBytes: ArrayBuffer | null = null;
          let mime = "image/jpeg";
          const effectiveThumbUrl = formThumbnailUrl || mediaAsset?.thumbnailUrl || "";
          const effectiveThumbKey = formThumbnailR2Key || mediaAsset?.thumbnailPublicId || "";
          const thumbR2Key = isR2AssetUrlOrKey(effectiveThumbUrl, effectiveThumbKey)
            ? extractR2Key(effectiveThumbKey || effectiveThumbUrl)
            : null;

          if (thumbR2Key && r2Storage.isConfigured()) {
            const obj = await r2Storage.getObjectBuffer(thumbR2Key);
            mime = obj.contentType || "image/jpeg";
            thumbBytes = obj.buffer.buffer.slice(
              obj.buffer.byteOffset,
              obj.buffer.byteOffset + obj.buffer.byteLength,
            ) as ArrayBuffer;
          } else if (effectiveThumbUrl && /^https?:\/\//i.test(effectiveThumbUrl)) {
            const thumbFetch = await fetch(effectiveThumbUrl);
            if (thumbFetch.ok) {
              mime = thumbFetch.headers.get("content-type")?.split(";")[0] || "image/jpeg";
              thumbBytes = await thumbFetch.arrayBuffer();
            }
          }

          if (thumbBytes && thumbBytes.byteLength > 0 && thumbBytes.byteLength <= 2 * 1024 * 1024) {
            const thumbRes = await uploadYouTubeThumbnail(ctx.accessToken, uploaded.id, thumbBytes, mime);
            if (!thumbRes.ok) {
              thumbnailWarning = `Video uploaded, but attached thumbnail could not be applied: ${thumbRes.error}`;
            }
          }
        } catch {
          thumbnailWarning = "Video uploaded, but attached thumbnail could not be downloaded.";
        }
      }
    }

    // Step 3b: Assign to explicitly chosen playlist (or channel default playlist) via playlistItems.insert
    const targetPlaylistId = explicitPlaylistId || presetApplied.defaultPlaylistId;
    let playlistWarning: string | null = null;
    if (targetPlaylistId) {
      try {
        const added = await addVideoToYouTubePlaylist(ctx.accessToken, targetPlaylistId, uploaded.id);
        if (!added) {
          playlistWarning = "Uploaded video, but could not add it to the selected playlist.";
        }
      } catch (err) {
        playlistWarning = `Uploaded video, but could not add to playlist: ${
          err instanceof Error ? err.message : "Unknown error"
        }`;
      }
    }

    const ytUrl = isShort
      ? `https://www.youtube.com/shorts/${uploaded.id}`
      : `https://www.youtube.com/watch?v=${uploaded.id}`;
    const studioUrl = `https://studio.youtube.com/video/${uploaded.id}/edit`;
    const ytSyncStatus = publishAtIso ? "scheduled" : "uploaded";

    let savedChecklist: IVideoAsset["postUploadChecklist"] | null = null;
    if (rawChecklistJson) {
      try {
        const parsed = JSON.parse(rawChecklistJson) as {
          relatedVideoId?: string;
          relatedVideoTitle?: string;
          playlistTitle?: string;
          infoCards?: Array<{ type: "video" | "playlist" | "link"; label: string; timestamp: string }>;
          endScreenNotes?: string;
        };
        const hasActions = Boolean(
          parsed.relatedVideoId ||
            (Array.isArray(parsed.infoCards) && parsed.infoCards.length > 0) ||
            parsed.endScreenNotes?.trim(),
        );
        if (hasActions) {
          savedChecklist = {
            mode: isShort ? "short" : "video",
            channelId: ctx.account._id.toString(),
            channelName: ctx.account.accountName,
            youtubeVideoId: uploaded.id,
            studioUrl,
            relatedVideoId: parsed.relatedVideoId || "",
            relatedVideoTitle: parsed.relatedVideoTitle || "",
            playlistId: targetPlaylistId || "",
            playlistTitle: parsed.playlistTitle || "",
            infoCards: Array.isArray(parsed.infoCards) ? parsed.infoCards.slice(0, 10) : [],
            endScreenNotes: (parsed.endScreenNotes || "").trim().slice(0, 500),
            completed: false,
            updatedAt: new Date(),
          };
        }
      } catch {
        // Ignore malformed optional checklist JSON cleanly
      }
    }

    // Step 4: Sync status back to MongoDB VideoAsset + R2 metadata + ActivityLog
    if (mediaAsset) {
      mediaAsset.channelId = ctx.account._id;
      mediaAsset.platformStatus.youtube = {
        status: ytSyncStatus,
        videoId: uploaded.id,
        url: ytUrl,
        ...(publishAtIso ? { scheduledFor: new Date(publishAtIso) } : {}),
        lastUpdatedAt: new Date(),
      };
      if (savedChecklist) {
        mediaAsset.postUploadChecklist = savedChecklist;
      }
      mediaAsset.status = publishAtIso ? "scheduled" : "published";
      await mediaAsset.save();

      if (mediaAsset.cloudinaryPublicId) {
        await syncR2PlatformMetadata({
          publicId: mediaAsset.cloudinaryPublicId,
          platform: "youtube",
          status: ytSyncStatus,
          externalId: uploaded.id,
        });
      }
    }

    await ActivityLog.create({
      source: "dashboard",
      userId: ctx.session.sub,
      action: publishAtIso ? "schedule" : "publish",
      platform: "youtube",
      channelId: ctx.account._id,
      channelName: ctx.account.accountName,
      videoAssetId: mediaAsset?._id || null,
      videoTitle: uploaded.snippet?.title || title,
      status: "success",
      reason: publishAtIso
        ? `Scheduled on YouTube for ${publishAtIso}`
        : `Published to YouTube (${uploaded.id})`,
    }).catch(() => undefined);

    const actualPrivacy = uploaded.status?.privacyStatus || privacyStatus;
    const unverifiedLockNote =
      requestedPrivacy !== "private" && actualPrivacy === "private" && !publishAtIso
        ? "Note: Google locks API uploads from unverified projects to Private until your project passes YouTube API audit."
        : null;

    return NextResponse.json(
      {
        ok: true,
        videoId: uploaded.id,
        title: uploaded.snippet?.title || title,
        privacyStatus: actualPrivacy,
        url: ytUrl,
        studioUrl,
        playlistApplied: Boolean(targetPlaylistId),
        postUploadChecklist: savedChecklist,
        mediaSynced: Boolean(mediaAsset),
        thumbnailWarning,
        playlistWarning,
        preflightWarnings: preflight.warnings,
        unverifiedLockNote,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("[youtube/videos/upload] error:", error);
    const msg = error instanceof Error ? error.message : "Unexpected error uploading video.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
