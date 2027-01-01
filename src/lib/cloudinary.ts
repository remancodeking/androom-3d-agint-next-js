import {
  R2_THUMBNAILS_FOLDER,
  getR2ConfigSummary,
  getVideoR2Folder,
  isR2Configured,
  r2Storage,
  type R2MediaFolderKey,
  type R2UploadResult,
} from "@/lib/r2Storage";

/**
 * Pure Cloudflare R2 Storage Facade (bucket: `androon-3d`).
 *
 * All legacy Cloudinary code has been completely removed.
 * Existing exported helper names & return shapes are preserved strictly so
 * zero frontend/UI files or API contract shapes need modification.
 */

export const CLOUDINARY_THUMBNAILS_FOLDER = R2_THUMBNAILS_FOLDER;
export type MediaFolderKey = R2MediaFolderKey;

export interface CloudinaryConfigSummary {
  configured: boolean;
  cloudNameConfigured: boolean;
  apiKeyConfigured: boolean;
  apiSecretConfigured: boolean;
  uploadEndpoint: string | null;
}

export type CloudinaryUploadResult = R2UploadResult;

export function getVideoCloudinaryFolder(folder?: string): string {
  return getVideoR2Folder(folder);
}

export function isCloudinaryConfigured(): boolean {
  return isR2Configured();
}

export function getCloudinaryConfigSummary(): CloudinaryConfigSummary {
  const r2 = getR2ConfigSummary();
  return {
    configured: r2.configured,
    cloudNameConfigured: r2.accountIdConfigured,
    apiKeyConfigured: r2.accessKeyConfigured,
    apiSecretConfigured: r2.secretKeyConfigured,
    uploadEndpoint: r2.uploadEndpoint,
  };
}

export function createSignedUploadParams(options: {
  folder: string;
  resourceType: "video" | "image";
  tags?: string[];
  context?: Record<string, string>;
}) {
  return r2Storage.createSignedDirectUploadParams(options);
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
  return r2Storage.upload(options);
}

export async function deleteCloudinaryAsset(
  publicId: string,
  _resourceType: "video" | "image" = "video",
): Promise<boolean> {
  if (!publicId || !isR2Configured()) return false;
  return r2Storage.delete(publicId).catch(() => false);
}

export async function syncCloudinaryPlatformMetadata(options: {
  publicId: string;
  platform: "youtube" | "tiktok" | "facebook";
  status: string;
  externalId?: string;
}): Promise<void> {
  if (!options.publicId || !isR2Configured()) return;
  const prefix =
    options.platform === "youtube" ? "yt" : options.platform === "tiktok" ? "tt" : "fb";

  const patch: Record<string, string> = {
    [`${prefix}_status`]: options.status,
  };
  if (options.externalId !== undefined) {
    patch[`${prefix}_video_id`] = options.externalId || "none";
  }

  await r2Storage.updateMetadata(options.publicId, patch).catch(() => false);
}
