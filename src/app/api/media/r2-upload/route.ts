import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { r2Storage } from "@/lib/r2Storage";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Authenticated, HMAC-verified Cloudflare R2 upload receiver.
 * Preserves the exact multipart FormData contract and `{ secure_url, public_id }`
 * JSON response shape expected by the existing Media Library upload modal
 * without modifying any UI code or exposing R2 credentials to the browser.
 */
export async function POST(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: { message: "Unauthorized" } }, { status: 401 });
  }

  if (!r2Storage.isConfigured()) {
    return NextResponse.json(
      {
        error: {
          message:
            "Cloudflare R2 storage is not configured on the server. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME.",
        },
      },
      { status: 503 },
    );
  }

  try {
    const fd = await request.formData();
    const file = fd.get("file");
    const folder = String(fd.get("folder") || "").trim();
    const apiKeyMarker = String(fd.get("api_key") || "").trim();
    const timestamp = Number(fd.get("timestamp") || 0);
    const signature = String(fd.get("signature") || "").trim();
    const tagsRaw = String(fd.get("tags") || "").trim();
    const contextRaw = String(fd.get("context") || "").trim();

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { error: { message: "Please attach a non-empty file." } },
        { status: 400 },
      );
    }

    const resourceType: "video" | "image" =
      apiKeyMarker === "r2:image" || folder.includes("thumbnails") ? "image" : "video";

    const validSig = r2Storage.verifyDirectUploadSignature({
      folder,
      resourceType,
      timestamp,
      signature,
    });
    if (!validSig) {
      return NextResponse.json(
        { error: { message: "Upload signature is invalid or expired. Please retry." } },
        { status: 403 },
      );
    }

    const tags = tagsRaw
      ? tagsRaw
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
      : undefined;

    const context: Record<string, string> = {};
    if (contextRaw) {
      for (const pair of contextRaw.split("|")) {
        const [k, v] = pair.split("=");
        if (k && v) context[k.trim()] = v.trim();
      }
    }

    const buffer = await file.arrayBuffer();
    const uploaded = await r2Storage.upload({
      buffer,
      filename: file.name || (resourceType === "image" ? "thumbnail.jpg" : "video.mp4"),
      mimeType:
        file.type || (resourceType === "image" ? "image/jpeg" : "video/mp4"),
      folder,
      resourceType,
      tags,
      context,
    });

    // Exact response shape expected by existing client upload flow
    return NextResponse.json(
      {
        secure_url: uploaded.secureUrl,
        public_id: uploaded.publicId,
        bytes: uploaded.bytes,
        format: uploaded.format,
        duration: uploaded.durationSec,
        width: uploaded.width,
        height: uploaded.height,
      },
      { status: 200 },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to upload media to Cloudflare R2.";
    return NextResponse.json({ error: { message: msg } }, { status: 400 });
  }
}
