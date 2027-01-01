import crypto from "node:crypto";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Readable } from "node:stream";

/**
 * Cloudflare R2 Server-Side Storage Service (S3-Compatible API).
 *
 * Security guarantees:
 * - Reads R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME,
 *   and R2_PUBLIC_URL strictly from server-side process.env.
 * - Never exposes credentials to the client or logs raw secrets.
 * - Sanitizes all object keys & filenames to prevent path traversal.
 * - Validates MIME types & byte sizes before uploading.
 */

export const R2_DEFAULT_BUCKET = "androom-3d";
export const R2_THUMBNAILS_FOLDER = "androon3d/thumbnails";

export type R2MediaFolderKey = "all" | "youtube" | "tiktok" | "facebook" | "shared";
export type R2ResourceType = "video" | "image" | "raw";
export type ChannelR2AssetKind =
  | "logo"
  | "banner"
  | "video"
  | "short"
  | "thumbnail"
  | "article_image"
  | "asset";

const MAX_VIDEO_BYTES = 500 * 1024 * 1024; // 500 MB
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_RAW_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_VIDEO_MIMES = new Set([
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-matroska",
  "video/x-m4v",
  "application/octet-stream",
]);

const ALLOWED_VIDEO_EXTS = new Set(["mp4", "mov", "webm", "mkv", "m4v"]);

const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const ALLOWED_IMAGE_EXTS = new Set(["jpg", "jpeg", "png", "webp", "gif"]);

const DIRECT_SIGN_TTL_SEC = 10 * 60; // 10 minutes

export interface R2Credentials {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicUrl: string;
  endpoint: string;
}

export interface R2ConfigSummary {
  configured: boolean;
  accountIdConfigured: boolean;
  accessKeyConfigured: boolean;
  secretKeyConfigured: boolean;
  bucketName: string;
  publicUrlConfigured: boolean;
  uploadEndpoint: string | null;
}

export interface R2UploadResult {
  secureUrl: string;
  publicId: string;
  key: string;
  durationSec: number;
  width: number;
  height: number;
  bytes: number;
  format: string;
  contentType: string;
}

export interface R2HeadResult {
  exists: boolean;
  key: string;
  contentLength: number;
  contentType: string;
  lastModified: Date | null;
  etag: string;
  metadata: Record<string, string>;
}

export interface R2ListItem {
  key: string;
  size: number;
  lastModified: Date | null;
  etag: string;
  url: string;
}

export interface R2StreamObjectResult {
  body: ReadableStream<Uint8Array>;
  contentType: string;
  contentLength: number | null;
  contentRange: string | null;
  acceptRanges: string;
  etag: string;
  metadata: Record<string, string>;
}

let cachedClient: S3Client | null = null;
let cachedClientFingerprint = "";

function getR2Credentials(): R2Credentials {
  const rawAcc = process.env.R2_ACCOUNT_ID?.trim() || "";
  const accountId = rawAcc
    .replace(/^https?:\/\//i, "")
    .replace(/\.r2\.cloudflarestorage\.com.*$/i, "")
    .trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() || "";
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() || "";
  const bucketName = process.env.R2_BUCKET_NAME?.trim() || R2_DEFAULT_BUCKET;
  const rawPublicUrl = (process.env.R2_PUBLIC_URL?.trim() || "").replace(/\/+$/, "");
  // Never treat the private S3 API endpoint (*.r2.cloudflarestorage.com) as a public browser URL
  const publicUrl = /\.r2\.cloudflarestorage\.com/i.test(rawPublicUrl) ? "" : rawPublicUrl;
  const endpoint = accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "";

  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    publicUrl,
    endpoint,
  };
}

function getSigningSecret(): string {
  const { secretAccessKey } = getR2Credentials();
  return (
    process.env.JWT_ACCESS_SECRET?.trim() ||
    secretAccessKey ||
    "agent-studio-r2-upload-signing"
  );
}

export function isR2Configured(): boolean {
  const { accountId, accessKeyId, secretAccessKey, bucketName } = getR2Credentials();
  return Boolean(accountId && accessKeyId && secretAccessKey && bucketName);
}

export function getR2ConfigSummary(): R2ConfigSummary {
  const { accountId, accessKeyId, secretAccessKey, bucketName, publicUrl } = getR2Credentials();
  const configured = Boolean(accountId && accessKeyId && secretAccessKey && bucketName);
  return {
    configured,
    accountIdConfigured: Boolean(accountId),
    accessKeyConfigured: Boolean(accessKeyId),
    secretKeyConfigured: Boolean(secretAccessKey),
    bucketName,
    publicUrlConfigured: Boolean(publicUrl),
    uploadEndpoint: configured ? "/api/media/r2-upload" : null,
  };
}

export function getVideoR2Folder(folder?: string): string {
  const normalized = String(folder || "shared").toLowerCase();
  if (normalized === "youtube" || normalized === "tiktok" || normalized === "facebook") {
    return `androon3d/videos/${normalized}`;
  }
  return "androon3d/videos/shared";
}

export function sanitizeChannelFolderSegment(folder: string): string {
  const cleaned = String(folder || "")
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  if (!cleaned || cleaned === "." || cleaned === "..") {
    throw new Error("Invalid channel folder identifier.");
  }
  return cleaned;
}

/**
 * Strict per-channel Cloudflare R2 folder hierarchy:
 *   channels/{channel_folder}/branding/logo
 *   channels/{channel_folder}/branding/banners
 *   channels/{channel_folder}/videos
 *   channels/{channel_folder}/shorts
 *   channels/{channel_folder}/thumbnails
 *   channels/{channel_folder}/articles/images
 *   channels/{channel_folder}/assets
 */
export function getChannelR2Folder(
  channelFolder: string,
  kind: ChannelR2AssetKind,
): string {
  const safeChannel = sanitizeChannelFolderSegment(channelFolder);
  switch (kind) {
    case "logo":
      return `channels/${safeChannel}/branding/logo`;
    case "banner":
      return `channels/${safeChannel}/branding/banners`;
    case "video":
      return `channels/${safeChannel}/videos`;
    case "short":
      return `channels/${safeChannel}/shorts`;
    case "thumbnail":
      return `channels/${safeChannel}/thumbnails`;
    case "article_image":
      return `channels/${safeChannel}/articles/images`;
    case "asset":
    default:
      return `channels/${safeChannel}/assets`;
  }
}

export function getChannelR2Prefix(channelFolder: string): string {
  const safeChannel = sanitizeChannelFolderSegment(channelFolder);
  return `channels/${safeChannel}/`;
}

export function isKeyInChannelFolder(keyOrUrl: string, channelFolder: string): boolean {
  const extracted = extractR2Key(keyOrUrl);
  if (!extracted) return false;
  try {
    const prefix = getChannelR2Prefix(channelFolder);
    return extracted.startsWith(prefix);
  } catch {
    return false;
  }
}

export function inferMediaContentType(key: string, currentMime?: string): string {
  const cleaned = (currentMime || "").split(";")[0].trim().toLowerCase();
  if (cleaned && cleaned !== "application/octet-stream" && cleaned !== "binary/octet-stream") {
    return cleaned;
  }
  const ext = (key.split(".").pop() || "").toLowerCase();
  switch (ext) {
    case "mp4":
    case "m4v":
      return "video/mp4";
    case "webm":
      return "video/webm";
    case "mov":
      return "video/quicktime";
    case "mkv":
      return "video/x-matroska";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "gif":
      return "image/gif";
    default:
      return cleaned || "application/octet-stream";
  }
}

function getR2Client(): { client: S3Client; creds: R2Credentials } {
  const creds = getR2Credentials();
  if (!creds.accountId || !creds.accessKeyId || !creds.secretAccessKey || !creds.bucketName) {
    throw new Error(
      "Cloudflare R2 credentials are not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME in .env.local.",
    );
  }

  const fingerprint = crypto
    .createHash("sha256")
    .update(`${creds.endpoint}|${creds.accessKeyId}|${creds.secretAccessKey}|${creds.bucketName}`)
    .digest("hex");

  if (!cachedClient || cachedClientFingerprint !== fingerprint) {
    cachedClient = new S3Client({
      region: "auto",
      endpoint: creds.endpoint,
      forcePathStyle: true,
      credentials: {
        accessKeyId: creds.accessKeyId,
        secretAccessKey: creds.secretAccessKey,
      },
      // Avoid incompatible checksum headers on some S3-compatible R2 operations
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
    cachedClientFingerprint = fingerprint;
  }

  return { client: cachedClient, creds };
}

/**
 * Sanitizes an object key or folder prefix to prevent path traversal and invalid characters.
 */
export function sanitizeObjectKey(raw: string): string {
  if (!raw || typeof raw !== "string") {
    throw new Error("Storage object key is required.");
  }
  if (raw.includes("\0")) {
    throw new Error("Invalid storage object key.");
  }

  const normalized = raw.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  const segments = normalized
    .split("/")
    .map((seg) => seg.trim())
    .filter(Boolean);

  if (segments.length === 0) {
    throw new Error("Storage object key cannot be empty.");
  }

  const safeSegments: string[] = [];
  for (const seg of segments) {
    if (seg === "." || seg === ".." || seg.includes("..")) {
      throw new Error("Invalid storage path: directory traversal is not allowed.");
    }
    const clean = seg.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 128);
    if (!clean || clean === "." || clean === "..") {
      throw new Error("Invalid storage path segment.");
    }
    safeSegments.push(clean);
  }

  const key = safeSegments.join("/");
  if (key.length > 512) {
    throw new Error("Storage object key exceeds maximum length.");
  }
  return key;
}

export function sanitizeFilename(filename: string, fallbackExt: string): {
  baseName: string;
  ext: string;
} {
  const leaf = String(filename || "file")
    .replace(/\\/g, "/")
    .split("/")
    .pop() || "file";

  const dotIdx = leaf.lastIndexOf(".");
  const rawBase = dotIdx > 0 ? leaf.slice(0, dotIdx) : leaf;
  const rawExt = dotIdx > 0 ? leaf.slice(dotIdx + 1).toLowerCase() : "";

  const baseName =
    rawBase
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "asset";

  const cleanExt = rawExt.replace(/[^a-z0-9]/g, "").slice(0, 8) || fallbackExt;
  return { baseName, ext: cleanExt };
}

function validateUploadInput(options: {
  resourceType: R2ResourceType;
  mimeType: string;
  filename: string;
  byteLength: number;
}): { ext: string; normalizedMime: string } {
  if (!Number.isFinite(options.byteLength) || options.byteLength <= 0) {
    throw new Error("Uploaded file is empty.");
  }

  const mime = String(options.mimeType || "")
    .split(";")[0]
    .trim()
    .toLowerCase();

  if (options.resourceType === "video") {
    if (options.byteLength > MAX_VIDEO_BYTES) {
      throw new Error("Video file exceeds maximum allowed size (500 MB).");
    }
    const { ext } = sanitizeFilename(options.filename, "mp4");
    const mimeOk = !mime || ALLOWED_VIDEO_MIMES.has(mime) || mime.startsWith("video/");
    const extOk = ALLOWED_VIDEO_EXTS.has(ext);
    if (!mimeOk && !extOk) {
      throw new Error("Unsupported video format. Allowed formats: MP4, MOV, WebM, MKV.");
    }
    const safeExt = extOk ? ext : "mp4";
    const normalizedMime =
      mime && mime !== "application/octet-stream" && mime.startsWith("video/")
        ? mime
        : safeExt === "webm"
          ? "video/webm"
          : safeExt === "mov"
            ? "video/quicktime"
            : "video/mp4";
    return { ext: safeExt, normalizedMime };
  }

  if (options.resourceType === "image") {
    if (options.byteLength > MAX_IMAGE_BYTES) {
      throw new Error("Image file exceeds maximum allowed size (10 MB).");
    }
    const { ext } = sanitizeFilename(options.filename, "jpg");
    const mimeOk = ALLOWED_IMAGE_MIMES.has(mime);
    const extOk = ALLOWED_IMAGE_EXTS.has(ext);
    if (!mimeOk && !extOk) {
      throw new Error("Unsupported image format. Allowed formats: JPG, PNG, WebP, GIF.");
    }
    const safeExt = extOk ? ext : "jpg";
    const normalizedMime = mimeOk
      ? mime === "image/jpg"
        ? "image/jpeg"
        : mime
      : safeExt === "png"
        ? "image/png"
        : safeExt === "webp"
          ? "image/webp"
          : "image/jpeg";
    return { ext: safeExt, normalizedMime };
  }

  // "raw" (internal backend test/verification)
  if (options.byteLength > MAX_RAW_BYTES) {
    throw new Error("File exceeds maximum allowed size (10 MB).");
  }
  const { ext } = sanitizeFilename(options.filename, "txt");
  return {
    ext,
    normalizedMime: mime || "application/octet-stream",
  };
}

function sanitizeMetadata(input?: Record<string, string>): Record<string, string> {
  if (!input) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(input)) {
    if (v === undefined || v === null || v === "") continue;
    const cleanKey = k.toLowerCase().replace(/[^a-z0-9_-]/g, "_").slice(0, 64);
    const cleanVal = String(v).replace(/[\r\n\0]+/g, " ").trim().slice(0, 256);
    if (cleanKey && cleanVal) {
      out[cleanKey] = cleanVal;
    }
  }
  return out;
}

function sanitizeR2Error(err: unknown, fallback: string): Error {
  if (err instanceof Error) {
    const raw = err.message || "";
    const statusCode = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    const name = err.name || "";

    if (name === "NoSuchBucket" || /NoSuchBucket/i.test(raw)) {
      return new Error("Configured Cloudflare R2 bucket was not found.");
    }
    if (name === "InvalidAccessKeyId" || name === "SignatureDoesNotMatch" || statusCode === 403) {
      return new Error("Cloudflare R2 authentication or bucket permission error.");
    }
    if (name === "NotFound" || name === "NoSuchKey" || statusCode === 404) {
      return new Error("Requested media object was not found in Cloudflare R2.");
    }
    if (
      /Unsupported|exceeds maximum|empty|traversal|Invalid storage|not configured/i.test(raw)
    ) {
      return new Error(raw);
    }
    return new Error(statusCode ? `${fallback} (HTTP ${statusCode}).` : `${fallback}.`);
  }
  return new Error(`${fallback}.`);
}

export function buildR2PublicUrl(key: string): string {
  const safeKey = sanitizeObjectKey(key);
  const { publicUrl } = getR2Credentials();
  if (publicUrl) {
    const encodedPath = safeKey
      .split("/")
      .map((seg) => encodeURIComponent(seg))
      .join("/");
    return `${publicUrl}/${encodedPath}`;
  }
  // Private bucket fallback: authenticated streaming route with Range support
  return `/api/media/r2-file?key=${encodeURIComponent(safeKey)}`;
}

export function extractR2Key(keyOrUrl: string): string | null {
  const raw = String(keyOrUrl || "").trim();
  if (!raw) return null;

  // Internal streaming route URLs (dashboard private proxy or public streaming proxy)
  if (raw.startsWith("/api/media/r2-file") || raw.startsWith("/api/public/media")) {
    try {
      const parsed = new URL(raw, "http://local.internal");
      const k = parsed.searchParams.get("key");
      return k ? sanitizeObjectKey(k) : null;
    } catch {
      return null;
    }
  }

  // Configured R2_PUBLIC_URL
  const { publicUrl, endpoint, bucketName } = getR2Credentials();
  if (publicUrl && raw.startsWith(`${publicUrl}/`)) {
    const suffix = raw.slice(publicUrl.length + 1).split("?")[0];
    try {
      return sanitizeObjectKey(decodeURIComponent(suffix));
    } catch {
      return sanitizeObjectKey(suffix);
    }
  }

  // Direct R2 endpoint URL
  if (endpoint && raw.startsWith(`${endpoint}/${bucketName}/`)) {
    const suffix = raw.slice(`${endpoint}/${bucketName}/`.length).split("?")[0];
    try {
      return sanitizeObjectKey(decodeURIComponent(suffix));
    } catch {
      return sanitizeObjectKey(suffix);
    }
  }

  // Plain URL from another host -> not an R2 key
  if (/^https?:\/\//i.test(raw)) {
    return null;
  }

  try {
    return sanitizeObjectKey(raw);
  } catch {
    return null;
  }
}

export function isR2AssetUrlOrKey(url?: string, publicId?: string): boolean {
  if (url && (url.startsWith("/api/media/r2-file") || url.startsWith("/api/public/media"))) {
    return true;
  }
  const { publicUrl } = getR2Credentials();
  if (url && publicUrl && url.startsWith(`${publicUrl}/`)) return true;
  if (url && /^https?:\/\//i.test(url)) return false;
  return Boolean(publicId && extractR2Key(publicId));
}

async function nodeBodyToWebStream(body: unknown): Promise<ReadableStream<Uint8Array>> {
  if (!body) {
    throw new Error("Empty response stream from Cloudflare R2.");
  }
  const maybeWeb = body as { transformToWebStream?: () => ReadableStream<Uint8Array> };
  if (typeof maybeWeb.transformToWebStream === "function") {
    return maybeWeb.transformToWebStream();
  }
  const readable = body as Readable;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      readable.on("data", (chunk: Buffer | Uint8Array) => {
        controller.enqueue(chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk));
      });
      readable.on("end", () => controller.close());
      readable.on("error", (err) => controller.error(err));
    },
    cancel() {
      readable.destroy();
    },
  });
}

async function bodyToBuffer(body: unknown): Promise<Buffer> {
  if (!body) return Buffer.alloc(0);
  const maybeByteArray = body as { transformToByteArray?: () => Promise<Uint8Array> };
  if (typeof maybeByteArray.transformToByteArray === "function") {
    const arr = await maybeByteArray.transformToByteArray();
    return Buffer.from(arr);
  }
  const chunks: Buffer[] = [];
  for await (const chunk of body as AsyncIterable<Buffer | Uint8Array>) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

/**
 * Generates an HMAC-SHA256 signed upload payload compatible with the existing
 * browser upload modal (zero UI changes, zero R2 secrets leaked to browser).
 */
export function createSignedDirectUploadParams(options: {
  folder: string;
  resourceType: "video" | "image";
  tags?: string[];
  context?: Record<string, string>;
}) {
  if (!isR2Configured()) {
    throw new Error(
      "Cloudflare R2 credentials are not configured in .env.local (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME).",
    );
  }

  const safeFolder = sanitizeObjectKey(options.folder);
  const timestamp = Math.floor(Date.now() / 1000);
  const tagsStr = options.tags?.length ? options.tags.join(",") : undefined;
  const contextStr = options.context
    ? Object.entries(options.context)
        .filter(([, v]) => v !== undefined && v !== "")
        .map(([k, v]) => `${k}=${String(v).replace(/[|=]/g, "_")}`)
        .join("|")
    : undefined;

  const signingPayload = `${safeFolder}|${options.resourceType}|${timestamp}`;
  const signature = crypto
    .createHmac("sha256", getSigningSecret())
    .update(signingPayload)
    .digest("hex");

  return {
    cloudName: getR2Credentials().bucketName,
    apiKey: `r2:${options.resourceType}`, // Opaque marker only — NEVER exposes R2_ACCESS_KEY_ID
    timestamp,
    signature,
    folder: safeFolder,
    tags: tagsStr,
    context: contextStr,
    uploadUrl: "/api/media/r2-upload",
  };
}

export function verifyDirectUploadSignature(options: {
  folder: string;
  resourceType: "video" | "image";
  timestamp: number;
  signature: string;
}): boolean {
  if (!options.folder || !options.signature || !Number.isFinite(options.timestamp)) {
    return false;
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - options.timestamp) > DIRECT_SIGN_TTL_SEC) {
    return false;
  }
  let safeFolder = "";
  try {
    safeFolder = sanitizeObjectKey(options.folder);
  } catch {
    return false;
  }
  const expected = crypto
    .createHmac("sha256", getSigningSecret())
    .update(`${safeFolder}|${options.resourceType}|${options.timestamp}`)
    .digest("hex");

  const sigBuf = Buffer.from(options.signature, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export const r2Storage = {
  isConfigured: isR2Configured,
  getConfigSummary: getR2ConfigSummary,
  getVideoFolder: getVideoR2Folder,
  getChannelFolder: getChannelR2Folder,
  getChannelPrefix: getChannelR2Prefix,
  isKeyInChannelFolder,
  inferContentType: inferMediaContentType,
  buildPublicUrl: buildR2PublicUrl,
  extractKey: extractR2Key,
  sanitizeKey: sanitizeObjectKey,
  createSignedDirectUploadParams,
  verifyDirectUploadSignature,

  async upload(options: {
    buffer: Buffer | ArrayBuffer | Uint8Array;
    filename: string;
    mimeType: string;
    folder: string;
    resourceType: R2ResourceType;
    tags?: string[];
    context?: Record<string, string>;
    metadata?: Record<string, string>;
    explicitKey?: string;
  }): Promise<R2UploadResult> {
    const rawBytes =
      options.buffer instanceof Buffer
        ? options.buffer
        : options.buffer instanceof Uint8Array
          ? Buffer.from(options.buffer.buffer, options.buffer.byteOffset, options.buffer.byteLength)
          : Buffer.from(options.buffer);

    const { ext, normalizedMime } = validateUploadInput({
      resourceType: options.resourceType,
      mimeType: options.mimeType,
      filename: options.filename,
      byteLength: rawBytes.byteLength,
    });

    const key = options.explicitKey
      ? sanitizeObjectKey(options.explicitKey)
      : (() => {
          const safeFolder = sanitizeObjectKey(options.folder);
          const { baseName } = sanitizeFilename(options.filename, ext);
          const unique = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`;
          return sanitizeObjectKey(`${safeFolder}/${baseName}-${unique}.${ext}`);
        })();

    const mergedMeta = sanitizeMetadata({
      ...(options.context || {}),
      ...(options.metadata || {}),
      ...(options.tags?.length ? { tags: options.tags.join(",") } : {}),
      resource_type: options.resourceType,
    });

    try {
      const { client, creds } = getR2Client();
      await client.send(
        new PutObjectCommand({
          Bucket: creds.bucketName,
          Key: key,
          Body: rawBytes,
          ContentType: normalizedMime,
          ContentLength: rawBytes.byteLength,
          CacheControl: "public, max-age=31536000, immutable",
          Metadata: mergedMeta,
        }),
      );

      return {
        secureUrl: buildR2PublicUrl(key),
        publicId: key,
        key,
        durationSec: 0,
        width: 0,
        height: 0,
        bytes: rawBytes.byteLength,
        format: ext,
        contentType: normalizedMime,
      };
    } catch (err) {
      throw sanitizeR2Error(err, "Cloudflare R2 upload failed");
    }
  },

  async head(keyOrUrl: string): Promise<R2HeadResult> {
    const key = extractR2Key(keyOrUrl);
    if (!key) {
      return {
        exists: false,
        key: "",
        contentLength: 0,
        contentType: "",
        lastModified: null,
        etag: "",
        metadata: {},
      };
    }

    try {
      const { client, creds } = getR2Client();
      const res = await client.send(
        new HeadObjectCommand({
          Bucket: creds.bucketName,
          Key: key,
        }),
      );
      return {
        exists: true,
        key,
        contentLength: Number(res.ContentLength || 0),
        contentType: res.ContentType || "application/octet-stream",
        lastModified: res.LastModified || null,
        etag: (res.ETag || "").replace(/^"|"$/g, ""),
        metadata: res.Metadata || {},
      };
    } catch (err) {
      const status = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
      const name = (err as { name?: string })?.name || "";
      if (status === 404 || name === "NotFound" || name === "NoSuchKey") {
        return {
          exists: false,
          key,
          contentLength: 0,
          contentType: "",
          lastModified: null,
          etag: "",
          metadata: {},
        };
      }
      throw sanitizeR2Error(err, "Cloudflare R2 head check failed");
    }
  },

  async listChannelObjects(
    channelFolder: string,
    kind?: ChannelR2AssetKind,
    maxKeys = 200,
  ): Promise<R2ListItem[]> {
    const prefix = kind
      ? `${getChannelR2Folder(channelFolder, kind)}/`
      : getChannelR2Prefix(channelFolder);
    return r2Storage.list(prefix, maxKeys);
  },

  async list(prefix = "", maxKeys = 100): Promise<R2ListItem[]> {
    const safePrefix = prefix
      ? `${sanitizeObjectKey(prefix)}${prefix.endsWith("/") ? "/" : ""}`
      : undefined;
    try {
      const { client, creds } = getR2Client();
      const res = await client.send(
        new ListObjectsV2Command({
          Bucket: creds.bucketName,
          Prefix: safePrefix,
          MaxKeys: Math.min(Math.max(1, maxKeys), 1000),
        }),
      );
      return (res.Contents || [])
        .filter((obj) => Boolean(obj.Key))
        .map((obj) => ({
          key: obj.Key!,
          size: Number(obj.Size || 0),
          lastModified: obj.LastModified || null,
          etag: (obj.ETag || "").replace(/^"|"$/g, ""),
          url: buildR2PublicUrl(obj.Key!),
        }));
    } catch (err) {
      throw sanitizeR2Error(err, "Cloudflare R2 list failed");
    }
  },

  async getObject(keyOrUrl: string, range?: string | null): Promise<R2StreamObjectResult> {
    const key = extractR2Key(keyOrUrl);
    if (!key) {
      throw new Error("Invalid Cloudflare R2 object key.");
    }

    try {
      const { client, creds } = getR2Client();
      const res = await client.send(
        new GetObjectCommand({
          Bucket: creds.bucketName,
          Key: key,
          ...(range ? { Range: range } : {}),
        }),
      );
      const body = await nodeBodyToWebStream(res.Body);
      return {
        body,
        contentType: res.ContentType || "application/octet-stream",
        contentLength:
          res.ContentLength !== undefined ? Number(res.ContentLength) : null,
        contentRange: res.ContentRange || null,
        acceptRanges: res.AcceptRanges || "bytes",
        etag: (res.ETag || "").replace(/^"|"$/g, ""),
        metadata: res.Metadata || {},
      };
    } catch (err) {
      throw sanitizeR2Error(err, "Cloudflare R2 read failed");
    }
  },

  async getObjectBuffer(keyOrUrl: string): Promise<{
    buffer: Buffer;
    contentType: string;
    contentLength: number;
    metadata: Record<string, string>;
  }> {
    const key = extractR2Key(keyOrUrl);
    if (!key) {
      throw new Error("Invalid Cloudflare R2 object key.");
    }

    try {
      const { client, creds } = getR2Client();
      const res = await client.send(
        new GetObjectCommand({
          Bucket: creds.bucketName,
          Key: key,
        }),
      );
      const buffer = await bodyToBuffer(res.Body);
      return {
        buffer,
        contentType: res.ContentType || "application/octet-stream",
        contentLength: buffer.byteLength,
        metadata: res.Metadata || {},
      };
    } catch (err) {
      throw sanitizeR2Error(err, "Cloudflare R2 download failed");
    }
  },

  async update(options: {
    oldKeyOrUrl?: string;
    buffer: Buffer | ArrayBuffer | Uint8Array;
    filename: string;
    mimeType: string;
    folder: string;
    resourceType: R2ResourceType;
    tags?: string[];
    context?: Record<string, string>;
    metadata?: Record<string, string>;
    explicitKey?: string;
  }): Promise<R2UploadResult> {
    const uploaded = await r2Storage.upload({
      buffer: options.buffer,
      filename: options.filename,
      mimeType: options.mimeType,
      folder: options.folder,
      resourceType: options.resourceType,
      tags: options.tags,
      context: options.context,
      metadata: options.metadata,
      explicitKey: options.explicitKey,
    });

    if (options.oldKeyOrUrl) {
      const oldKey = extractR2Key(options.oldKeyOrUrl);
      if (oldKey && oldKey !== uploaded.key) {
        await r2Storage.delete(oldKey).catch(() => false);
      }
    }

    return uploaded;
  },

  async delete(keyOrUrl: string): Promise<boolean> {
    if (!isR2Configured()) return false;
    const key = extractR2Key(keyOrUrl);
    if (!key) return false;

    try {
      const { client, creds } = getR2Client();
      await client.send(
        new DeleteObjectCommand({
          Bucket: creds.bucketName,
          Key: key,
        }),
      );
      return true;
    } catch (err) {
      throw sanitizeR2Error(err, "Cloudflare R2 delete failed");
    }
  },

  async updateMetadata(
    keyOrUrl: string,
    metadataPatch: Record<string, string>,
  ): Promise<boolean> {
    if (!isR2Configured()) return false;
    const key = extractR2Key(keyOrUrl);
    if (!key) return false;

    try {
      const existing = await r2Storage.head(key);
      if (!existing.exists) return false;

      const { client, creds } = getR2Client();
      const merged = sanitizeMetadata({
        ...existing.metadata,
        ...metadataPatch,
      });

      const encodedCopySource = `${creds.bucketName}/${key
        .split("/")
        .map((s) => encodeURIComponent(s))
        .join("/")}`;

      await client.send(
        new CopyObjectCommand({
          Bucket: creds.bucketName,
          Key: key,
          CopySource: encodedCopySource,
          ContentType: existing.contentType,
          MetadataDirective: "REPLACE",
          Metadata: merged,
        }),
      );
      return true;
    } catch {
      return false;
    }
  },

  async getPresignedReadUrl(keyOrUrl: string, expiresInSec = 3600): Promise<string> {
    const key = extractR2Key(keyOrUrl);
    if (!key) {
      throw new Error("Invalid Cloudflare R2 object key.");
    }
    const { client, creds } = getR2Client();
    const command = new GetObjectCommand({
      Bucket: creds.bucketName,
      Key: key,
    });
    return getSignedUrl(client, command, {
      expiresIn: Math.min(Math.max(60, expiresInSec), 7 * 24 * 3600),
    });
  },
};

export async function syncR2PlatformMetadata(options: {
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
