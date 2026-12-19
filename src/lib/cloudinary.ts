import crypto from "node:crypto";

/**
 * Cloudinary Media Storage helper.
 * Reads CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET
 * strictly from server environment variables (.env.local). Never exposes secrets.
 */

export const CLOUDINARY_THUMBNAILS_FOLDER = "androon3d/thumbnails";

export type MediaFolderKey = "all" | "youtube" | "tiktok" | "facebook" | "shared";

export function getVideoCloudinaryFolder(folder?: string): string {
  const normalized = String(folder || "shared").toLowerCase();
  if (normalized === "youtube" || normalized === "tiktok" || normalized === "facebook") {
    return `androon3d/videos/${normalized}`;
  }
  return "androon3d/videos/shared";
}

export interface CloudinaryConfigSummary {
  configured: boolean;
  cloudNameConfigured: boolean;
  apiKeyConfigured: boolean;
  apiSecretConfigured: boolean;
  uploadEndpoint: string | null;
}

function getCredentials() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim() || "";
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim() || "";
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim() || "";
  return { cloudName, apiKey, apiSecret };
}

export function isCloudinaryConfigured(): boolean {
  const { cloudName, apiKey, apiSecret } = getCredentials();
  return Boolean(cloudName && apiKey && apiSecret);
}

export function getCloudinaryConfigSummary(): CloudinaryConfigSummary {
  const { cloudName, apiKey, apiSecret } = getCredentials();
  return {
    configured: Boolean(cloudName && apiKey && apiSecret),
    cloudNameConfigured: Boolean(cloudName),
    apiKeyConfigured: Boolean(apiKey),
    apiSecretConfigured: Boolean(apiSecret),
    uploadEndpoint: cloudName
      ? `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/video/upload`
      : null,
  };
}

export function signCloudinaryParams(
  params: Record<string, string | number | undefined>,
  apiSecret: string,
): string {
  const sorted = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && String(value) !== "")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");

  return crypto.createHash("sha1").update(`${sorted}${apiSecret}`).digest("hex");
}

export function createSignedUploadParams(options: {
  folder: string;
  resourceType: "video" | "image";
  tags?: string[];
  context?: Record<string, string>;
}) {
  const { cloudName, apiKey, apiSecret } = getCredentials();
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error("Cloudinary credentials are not configured in .env.local.");
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const tagsStr = options.tags?.length ? options.tags.join(",") : undefined;
  const contextStr = options.context
    ? Object.entries(options.context)
        .filter(([, v]) => v !== undefined && v !== "")
        .map(([k, v]) => `${k}=${String(v).replace(/[|=]/g, "_")}`)
        .join("|")
    : undefined;

  const toSign: Record<string, string | number | undefined> = {
    context: contextStr,
    folder: options.folder,
    tags: tagsStr,
    timestamp,
  };

  const signature = signCloudinaryParams(toSign, apiSecret);

  return {
    cloudName,
    apiKey,
    timestamp,
    signature,
    folder: options.folder,
    tags: tagsStr,
    context: contextStr,
    uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${options.resourceType}/upload`,
  };
}

export interface CloudinaryUploadResult {
  secureUrl: string;
  publicId: string;
  durationSec: number;
  width: number;
  height: number;
  bytes: number;
  format: string;
}

export async function uploadFileToCloudinary(options: {
  buffer: Buffer | ArrayBuffer;
  filename: string;
  mimeType: string;
  folder: string;
  resourceType: "video" | "image";
  tags?: string[];
  context?: Record<string, string>;
}): Promise<CloudinaryUploadResult> {
  const signed = createSignedUploadParams({
    folder: options.folder,
    resourceType: options.resourceType,
    tags: options.tags,
    context: options.context,
  });

  const fd = new FormData();
  const rawBytes =
    options.buffer instanceof Buffer
      ? new Uint8Array(options.buffer)
      : new Uint8Array(options.buffer);
  const blob = new Blob([rawBytes], { type: options.mimeType || "application/octet-stream" });
  fd.append("file", blob, options.filename);
  fd.append("api_key", signed.apiKey);
  fd.append("timestamp", String(signed.timestamp));
  fd.append("signature", signed.signature);
  fd.append("folder", signed.folder);
  if (signed.tags) fd.append("tags", signed.tags);
  if (signed.context) fd.append("context", signed.context);

  const res = await fetch(signed.uploadUrl, {
    method: "POST",
    body: fd,
  });

  const json = (await res.json().catch(() => ({}))) as {
    secure_url?: string;
    public_id?: string;
    duration?: number;
    width?: number;
    height?: number;
    bytes?: number;
    format?: string;
    error?: { message?: string };
  };

  if (!res.ok || !json.secure_url || !json.public_id) {
    throw new Error(
      json.error?.message || `Cloudinary upload failed (HTTP ${res.status}).`,
    );
  }

  return {
    secureUrl: json.secure_url,
    publicId: json.public_id,
    durationSec: Math.round(Number(json.duration || 0)),
    width: Number(json.width || 0),
    height: Number(json.height || 0),
    bytes: Number(json.bytes || 0),
    format: json.format || "",
  };
}

export async function deleteCloudinaryAsset(
  publicId: string,
  resourceType: "video" | "image" = "video",
): Promise<boolean> {
  if (!publicId || !isCloudinaryConfigured()) return false;
  const { cloudName, apiKey, apiSecret } = getCredentials();
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signCloudinaryParams({ public_id: publicId, timestamp }, apiSecret);

  const body = new URLSearchParams({
    public_id: publicId,
    api_key: apiKey,
    timestamp: String(timestamp),
    signature,
  });

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceType}/destroy`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    },
  );

  return res.ok;
}

/**
 * Updates Cloudinary context metadata & tags on a video whenever its platform status changes
 * (e.g. yt_status=uploaded, yt_status=scheduled, yt_status=deleted, yt_video_id=...).
 */
export async function syncCloudinaryPlatformMetadata(options: {
  publicId: string;
  platform: "youtube" | "tiktok" | "facebook";
  status: string;
  externalId?: string;
}): Promise<void> {
  if (!options.publicId || !isCloudinaryConfigured()) return;
  const { cloudName, apiKey, apiSecret } = getCredentials();
  const prefix = options.platform === "youtube" ? "yt" : options.platform === "tiktok" ? "tt" : "fb";

  try {
    // 1. Update Cloudinary Context Metadata
    const contextPairs = [`${prefix}_status=${options.status}`];
    if (options.externalId !== undefined) {
      contextPairs.push(`${prefix}_video_id=${options.externalId || "none"}`);
    }
    const contextValue = contextPairs.join("|");
    const ts1 = Math.floor(Date.now() / 1000);
    const sig1 = signCloudinaryParams(
      {
        command: "add",
        context: contextValue,
        public_ids: options.publicId,
        timestamp: ts1,
      },
      apiSecret,
    );

    const ctxBody = new URLSearchParams({
      command: "add",
      context: contextValue,
      public_ids: options.publicId,
      api_key: apiKey,
      timestamp: String(ts1),
      signature: sig1,
    });

    await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/video/context`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: ctxBody.toString(),
      },
    );

    // 2. Replace status tag cleanly (remove old prefix status tags, add new one)
    const oldStatuses = ["not_uploaded", "scheduled", "uploaded", "deleted", "failed", "draft_sent"]
      .filter((s) => s !== options.status)
      .map((s) => `${prefix}_status_${s}`);

    for (const staleTag of oldStatuses) {
      const tsRm = Math.floor(Date.now() / 1000);
      const sigRm = signCloudinaryParams(
        {
          command: "remove",
          public_ids: options.publicId,
          tag: staleTag,
          timestamp: tsRm,
        },
        apiSecret,
      );
      await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/video/tags`,
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            command: "remove",
            public_ids: options.publicId,
            tag: staleTag,
            api_key: apiKey,
            timestamp: String(tsRm),
            signature: sigRm,
          }).toString(),
        },
      );
    }

    const activeTag = `${prefix}_status_${options.status}`;
    const tsAdd = Math.floor(Date.now() / 1000);
    const sigAdd = signCloudinaryParams(
      {
        command: "add",
        public_ids: options.publicId,
        tag: activeTag,
        timestamp: tsAdd,
      },
      apiSecret,
    );
    await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/video/tags`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          command: "add",
          public_ids: options.publicId,
          tag: activeTag,
          api_key: apiKey,
          timestamp: String(tsAdd),
          signature: sigAdd,
        }).toString(),
      },
    );
  } catch (error) {
    console.error("[cloudinary] syncCloudinaryPlatformMetadata warning:", error);
  }
}
