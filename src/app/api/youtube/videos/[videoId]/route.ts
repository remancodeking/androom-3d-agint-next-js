import { NextResponse, type NextRequest } from "next/server";
import { rejectIfApiKeyRequest } from "@/lib/api-auth";
import { appendDefaultDescription } from "@/lib/channel-presets";
import { syncCloudinaryPlatformMetadata } from "@/lib/cloudinary";
import { requireOtpIfConfigured } from "@/lib/otp";
import {
  parseYouTubeApiError,
  requireYouTubeContext,
  uploadYouTubeThumbnail,
  YT_API_BASE,
} from "@/lib/youtube-server";
import { ActivityLog, VideoAsset } from "@/models";

export const runtime = "nodejs";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ videoId: string }> },
) {
  const ctx = await requireYouTubeContext(request);
  if (!ctx.ok) return ctx.response;

  const { videoId } = await context.params;
  if (!videoId) {
    return NextResponse.json({ error: "Missing videoId." }, { status: 400 });
  }

  try {
    const contentType = request.headers.get("content-type") || "";
    let title = "";
    let description = "";
    let tags: string[] = [];
    let categoryId = "28";
    let privacyStatus: "public" | "unlisted" | "private" = "private";
    let madeForKids = false;
    let thumbnailFile: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const fd = await request.formData();
      title = String(fd.get("title") || "").trim();
      description = String(fd.get("description") || "");
      tags = String(fd.get("tags") || "")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      categoryId = String(fd.get("categoryId") || "28").trim() || "28";
      const priv = String(fd.get("privacyStatus") || "private").toLowerCase();
      privacyStatus = priv === "public" || priv === "unlisted" ? priv : "private";
      madeForKids = String(fd.get("selfDeclaredMadeForKids") || "false") === "true";
      const maybeThumb = fd.get("thumbnail");
      if (maybeThumb instanceof File && maybeThumb.size > 0) {
        thumbnailFile = maybeThumb;
      }
    } else {
      const body = (await request.json().catch(() => ({}))) as {
        title?: string;
        description?: string;
        tags?: string[] | string;
        categoryId?: string;
        privacyStatus?: string;
        selfDeclaredMadeForKids?: boolean;
      };
      title = String(body.title || "").trim();
      description = String(body.description ?? "");
      tags = Array.isArray(body.tags)
        ? body.tags.map((t) => t.trim()).filter(Boolean)
        : String(body.tags || "")
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean);
      categoryId = String(body.categoryId || "28").trim() || "28";
      const priv = String(body.privacyStatus || "private").toLowerCase();
      privacyStatus = priv === "public" || priv === "unlisted" ? priv : "private";
      madeForKids = Boolean(body.selfDeclaredMadeForKids);
    }

    if (!title) {
      return NextResponse.json({ error: "Video title is required." }, { status: 400 });
    }

    // Auto-append channel's Default Description strictly to the VERY END (bottom)
    const finalDescription = appendDefaultDescription(
      description,
      ctx.account.settings?.descriptionFooter,
    );

    const updateRes = await fetch(`${YT_API_BASE}/videos?part=snippet,status`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${ctx.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        id: videoId,
        snippet: {
          title,
          description: finalDescription,
          categoryId,
          tags,
        },
        status: {
          privacyStatus,
          selfDeclaredMadeForKids: madeForKids,
        },
      }),
    });

    if (!updateRes.ok) {
      const errMsg = await parseYouTubeApiError(updateRes, "Failed to update video metadata");
      return NextResponse.json({ error: errMsg }, { status: updateRes.status });
    }

    let thumbnailWarning: string | null = null;
    if (thumbnailFile) {
      if (thumbnailFile.size > 2 * 1024 * 1024) {
        thumbnailWarning = "Metadata saved, but thumbnail was skipped (must be ≤ 2 MB).";
      } else {
        const bytes = await thumbnailFile.arrayBuffer();
        const thumbRes = await uploadYouTubeThumbnail(
          ctx.accessToken,
          videoId,
          bytes,
          thumbnailFile.type || "image/jpeg",
        );
        if (!thumbRes.ok) {
          thumbnailWarning = `Metadata saved, but thumbnail failed: ${thumbRes.error}`;
        }
      }
    }

    const updated = await updateRes.json();
    return NextResponse.json({ ok: true, video: updated, thumbnailWarning });
  } catch (error) {
    console.error("[youtube/videos/PATCH] error:", error);
    const msg = error instanceof Error ? error.message : "Failed to update video.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ videoId: string }> },
) {
  const blocked = rejectIfApiKeyRequest(request);
  if (blocked) return blocked;

  const ctx = await requireYouTubeContext(request);
  if (!ctx.ok) return ctx.response;

  const { videoId } = await context.params;
  if (!videoId) {
    return NextResponse.json({ error: "Missing videoId." }, { status: 400 });
  }

  const otpCheck = await requireOtpIfConfigured({
    proof: request.headers.get("x-otp-proof"),
    userId: ctx.session.sub,
    action: "delete_video",
    targetId: videoId,
  });
  if (!otpCheck.ok) {
    return NextResponse.json({ error: otpCheck.error, otpRequired: true }, { status: 403 });
  }

  try {
    const delRes = await fetch(
      `${YT_API_BASE}/videos?id=${encodeURIComponent(videoId)}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${ctx.accessToken}` },
      },
    );

    if (!delRes.ok) {
      const errMsg = await parseYouTubeApiError(delRes, "Failed to delete video");
      return NextResponse.json({ error: errMsg }, { status: delRes.status });
    }

    // Sync deletion back to matching Media Library VideoAsset + Cloudinary context/tags
    const matchingAsset = await VideoAsset.findOne({ "platformStatus.youtube.videoId": videoId });
    if (matchingAsset) {
      matchingAsset.platformStatus.youtube.status = "deleted";
      matchingAsset.platformStatus.youtube.videoId = "";
      matchingAsset.platformStatus.youtube.url = "";
      matchingAsset.platformStatus.youtube.scheduledFor = undefined;
      matchingAsset.platformStatus.youtube.lastUpdatedAt = new Date();
      await matchingAsset.save();

      if (matchingAsset.cloudinaryPublicId) {
        await syncCloudinaryPlatformMetadata({
          publicId: matchingAsset.cloudinaryPublicId,
          platform: "youtube",
          status: "deleted",
          externalId: "",
        });
      }
    }

    await ActivityLog.create({
      source: "dashboard",
      userId: ctx.session.sub,
      action: "delete",
      platform: "youtube",
      channelId: ctx.account._id,
      channelName: ctx.account.accountName,
      videoAssetId: matchingAsset?._id || null,
      videoTitle: matchingAsset?.title || videoId,
      status: "success",
      reason: "Permanently deleted YouTube video via dashboard with Email OTP verification.",
    }).catch(() => undefined);

    return NextResponse.json({
      ok: true,
      deletedVideoId: videoId,
      mediaSynced: Boolean(matchingAsset),
    });
  } catch (error) {
    console.error("[youtube/videos/DELETE] error:", error);
    const msg = error instanceof Error ? error.message : "Failed to delete video.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
