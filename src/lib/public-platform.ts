import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken, type AuthTokenPayload } from "@/lib/auth";
import { extractPlainTextFromHtml, sanitizeArticleHtml } from "@/lib/html-sanitizer";
import {
  extractR2Key,
  isR2AssetUrlOrKey,
  sanitizeChannelFolderSegment,
} from "@/lib/r2Storage";
import {
  CreatorProfile,
  PublicVideo,
  User,
  type ICreatorProfile,
  type IPublicVideo,
} from "@/models";

export const VISITOR_COOKIE_NAME = "frameread_vid";

export function slugify(input: string, fallback = "video"): string {
  const cleaned = input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return cleaned || fallback;
}

export function sanitizeHandle(input: string, fallback = "creator"): string {
  const cleaned = input
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  return cleaned.length >= 2 ? cleaned : fallback;
}

export async function generateUniqueHandle(
  baseInput: string,
  excludeProfileId?: string,
): Promise<string> {
  const base = sanitizeHandle(baseInput, "creator");
  let candidate = base;
  let attempt = 0;

  while (attempt < 20) {
    const existing = await CreatorProfile.findOne({ handle: candidate }).select("_id").lean();
    if (!existing || (excludeProfileId && existing._id.toString() === excludeProfileId)) {
      return candidate;
    }
    attempt += 1;
    const suffix = attempt <= 5 ? String(attempt + 1) : crypto.randomBytes(2).toString("hex");
    candidate = `${base.slice(0, 30)}-${suffix}`;
  }
  return `${base.slice(0, 24)}-${crypto.randomBytes(3).toString("hex")}`;
}

export async function generateUniqueR2Folder(baseInput: string): Promise<string> {
  const base = sanitizeChannelFolderSegment(sanitizeHandle(baseInput, "channel"));
  let candidate = base;
  let attempt = 0;

  while (attempt < 20) {
    const existing = await CreatorProfile.findOne({ r2Folder: candidate }).select("_id").lean();
    if (!existing) return candidate;
    attempt += 1;
    const suffix = attempt <= 5 ? String(attempt + 1) : crypto.randomBytes(2).toString("hex");
    candidate = `${base.slice(0, 48)}-${suffix}`;
  }
  return `${base.slice(0, 40)}-${crypto.randomBytes(3).toString("hex")}`;
}

export async function generateUniqueVideoSlug(
  title: string,
  excludeVideoId?: string,
): Promise<string> {
  const base = slugify(title, "episode");
  let candidate = base;
  let attempt = 0;

  while (attempt < 20) {
    const existing = await PublicVideo.findOne({ slug: candidate }).select("_id").lean();
    if (!existing || (excludeVideoId && existing._id.toString() === excludeVideoId)) {
      return candidate;
    }
    attempt += 1;
    const suffix = crypto.randomBytes(2).toString("hex");
    candidate = `${base.slice(0, 56)}-${suffix}`;
  }
  return `${base.slice(0, 52)}-${Date.now().toString(36)}`;
}

let multiChannelIndexMigrated = false;

/**
 * Ensures the legacy unique `userId_1` index on `creator_profiles` is replaced with a
 * non-unique index so a single user account can create & manage multiple channels cleanly.
 */
export async function ensureMultiChannelIndexes(): Promise<void> {
  if (multiChannelIndexMigrated) return;
  multiChannelIndexMigrated = true;
  try {
    const indexes = await CreatorProfile.collection.indexes();
    const legacyUniqueUserIdx = indexes.find(
      (idx) => idx.name === "userId_1" && Boolean(idx.unique),
    );
    if (legacyUniqueUserIdx) {
      await CreatorProfile.collection.dropIndex("userId_1").catch(() => undefined);
      await CreatorProfile.collection.createIndex({ userId: 1 });
    }
  } catch {
    // Ignore if collection does not exist yet
  }
}

/**
 * Guarantees a channel doc has a valid immutable `r2Folder` field (backfills older docs safely).
 */
export async function ensureChannelR2Folder(profile: ICreatorProfile): Promise<ICreatorProfile> {
  if (profile.r2Folder && profile.r2Folder.trim()) {
    return profile;
  }
  profile.r2Folder = await generateUniqueR2Folder(profile.handle || profile.displayName || profile._id.toString());
  await profile.save();
  return profile;
}

/**
 * Ensures a user owns at least one CreatorProfile (default channel) and returns it.
 * Supports multi-channel accounts (multiple CreatorProfiles per userId).
 */
export async function ensureCreatorProfileForUser(user: {
  id: string;
  name?: string;
  email?: string;
  avatarUrl?: string;
}): Promise<ICreatorProfile> {
  await ensureMultiChannelIndexes();

  const existing = await CreatorProfile.findOne({ userId: user.id }).sort({
    isDefault: -1,
    createdAt: 1,
  });
  if (existing) {
    return ensureChannelR2Folder(existing);
  }

  const displayName = (user.name || user.email?.split("@")[0] || "Creator").trim();
  const handleBase = user.name || user.email?.split("@")[0] || "creator";
  const handle = await generateUniqueHandle(handleBase);
  const r2Folder = await generateUniqueR2Folder(handle);

  try {
    return await CreatorProfile.create({
      userId: user.id,
      handle,
      r2Folder,
      displayName,
      bio: "",
      category: "Education",
      avatarUrl: user.avatarUrl || "",
      avatarR2Key: "",
      bannerUrl: "",
      bannerR2Key: "",
      isDefault: true,
    });
  } catch (err: unknown) {
    const code =
      err && typeof err === "object" && "code" in err
        ? (err as { code?: number }).code
        : undefined;
    if (code === 11000) {
      const winner = await CreatorProfile.findOne({ userId: user.id }).sort({
        isDefault: -1,
        createdAt: 1,
      });
      if (winner) return ensureChannelR2Folder(winner);
    }
    throw err;
  }
}

/**
 * Resolves all channels owned by a user AND the currently active owned channel.
 * STRICT MULTI-TENANT SECURITY: Never returns a channel belonging to another user.
 */
export async function resolveUserChannelsAndActive(
  user: { id: string; name?: string; email?: string; avatarUrl?: string },
  requestedChannelId?: string | null,
): Promise<{ channels: ICreatorProfile[]; activeChannel: ICreatorProfile }> {
  await ensureMultiChannelIndexes();
  let channels: ICreatorProfile[] = await CreatorProfile.find({ userId: user.id }).sort({
    isDefault: -1,
    createdAt: 1,
  });

  if (channels.length === 0) {
    const first = await ensureCreatorProfileForUser(user);
    channels = [first];
  } else {
    for (const ch of channels) {
      await ensureChannelR2Folder(ch);
    }
  }

  const cleanReq = (requestedChannelId || "").trim();
  const matched = cleanReq
    ? channels.find((c) => c._id.toString() === cleanReq || c.handle === cleanReq.toLowerCase())
    : null;

  return {
    channels,
    activeChannel: matched || channels[0],
  };
}

/**
 * Resolves the currently authenticated user session from cookies (never throws).
 */
export async function getOptionalSession(request: NextRequest): Promise<AuthTokenPayload | null> {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifyAccessToken(token);
}

/**
 * Resolves live NavbarUser fields (including live MongoDB `role`) so manual DB role updates
 * or Admin role promotions take effect immediately without requiring sign-out/sign-in.
 */
export async function resolveLiveNavbarUser(session: AuthTokenPayload | null) {
  if (!session?.sub) return null;
  try {
    const dbUser = await User.findById(session.sub)
      .select("name email role avatarUrl accountStatus")
      .lean();
    if (dbUser) {
      if (dbUser.accountStatus === "suspended") return null;
      return {
        id: dbUser._id.toString(),
        name: dbUser.name,
        email: dbUser.email,
        role: dbUser.role === "admin" ? ("admin" as const) : ("user" as const),
        avatarUrl: dbUser.avatarUrl || "",
      };
    }
  } catch {
    // Fallback to JWT payload
  }
  return {
    id: session.sub,
    name: session.name || "Creator",
    email: session.email || "",
    role: session.role === "admin" ? ("admin" as const) : ("user" as const),
  };
}

/**
 * Converts a stored video/thumbnail/branding URL or R2 key into a safe public streaming URL.
 * Always routes R2 keys through `/api/public/media?key=...` (with Range/206 + CORS support)
 * unless an explicit external public URL is configured.
 */
export function resolvePublicMediaUrl(
  rawUrl: string,
  r2Key?: string,
  slug?: string,
): string {
  const trimmedUrl = (rawUrl || "").trim();
  const trimmedKey = (r2Key || "").trim();

  // If the stored URL is already an external HTTP(S) media URL (not an R2 key or internal proxy),
  // stream it directly instead of forcing a lookup inside R2.
  if (
    /^https?:\/\//i.test(trimmedUrl) &&
    !isR2AssetUrlOrKey(trimmedUrl) &&
    !trimmedKey.startsWith("channels/")
  ) {
    return trimmedUrl;
  }

  if (trimmedKey) {
    const qs = new URLSearchParams({ key: trimmedKey });
    if (slug) qs.set("slug", slug);
    return `/api/public/media?${qs.toString()}`;
  }

  if (trimmedUrl.startsWith("/api/public/media")) {
    return trimmedUrl;
  }

  if (isR2AssetUrlOrKey(trimmedUrl)) {
    const extracted = extractR2Key(trimmedUrl);
    if (extracted) {
      const qs = new URLSearchParams({ key: extracted });
      if (slug) qs.set("slug", slug);
      return `/api/public/media?${qs.toString()}`;
    }
  }

  return trimmedUrl;
}

export function estimateReadingMinutes(articleContent: string): number {
  const plain = extractPlainTextFromHtml(articleContent || "");
  const words = plain.split(/\s+/).filter(Boolean).length;
  if (words === 0) return 0;
  return Math.max(1, Math.round(words / 210));
}

export function extractArticleSnippet(articleContent: string, maxChars = 155): string {
  const plain = extractPlainTextFromHtml(articleContent || "")
    .replace(/[*_`>#]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!plain) return "";
  if (plain.length <= maxChars) return plain;
  return `${plain.slice(0, maxChars - 1).trim()}…`;
}

export function buildHashedVisitorId(
  request: NextRequest,
  existingCookie?: string | null,
): {
  hashedId: string;
  cookieValue: string;
  isNewCookie: boolean;
} {
  const rawToken = existingCookie?.trim() || crypto.randomUUID();
  const ua = (request.headers.get("user-agent") || "").slice(0, 120);
  const hashedId = crypto
    .createHash("sha256")
    .update(`${rawToken}|${ua}`)
    .digest("hex")
    .slice(0, 32);

  return {
    hashedId,
    cookieValue: rawToken,
    isNewCookie: !existingCookie,
  };
}

/**
 * Public-safe serializer for CreatorProfile (NEVER includes email, tokens, or internal userId).
 */
export function serializePublicProfile(profile: {
  _id: { toString(): string };
  handle: string;
  displayName: string;
  bio?: string;
  category?: string;
  avatarUrl?: string;
  avatarR2Key?: string;
  bannerUrl?: string;
  bannerR2Key?: string;
  subscribersCount?: number;
  createdAt?: Date | string;
}) {
  return {
    id: profile._id.toString(),
    handle: profile.handle,
    displayName: profile.displayName,
    bio: profile.bio || "",
    category: profile.category || "Education",
    avatarUrl: resolvePublicMediaUrl(profile.avatarUrl || "", profile.avatarR2Key || ""),
    bannerUrl: resolvePublicMediaUrl(profile.bannerUrl || "", profile.bannerR2Key || ""),
    subscribersCount: Number(profile.subscribersCount || 0),
    createdAt: profile.createdAt
      ? new Date(profile.createdAt).toISOString()
      : new Date().toISOString(),
  };
}

/**
 * Public-safe serializer for PublicVideo (NEVER exposes raw R2 keys or private owner data).
 */
export function serializePublicVideo(
  video: Pick<
    IPublicVideo,
    | "_id"
    | "slug"
    | "title"
    | "articleContent"
    | "videoType"
    | "aspectRatio"
    | "r2VideoKey"
    | "videoUrl"
    | "thumbnailUrl"
    | "thumbnailR2Key"
    | "durationSec"
    | "playlistId"
    | "playlistOrder"
    | "status"
    | "isPublic"
    | "viewsCount"
    | "likesCount"
    | "commentsCount"
    | "createdAt"
    | "updatedAt"
  >,
  creator?: {
    _id: { toString(): string };
    handle: string;
    displayName: string;
    bio?: string;
    category?: string;
    avatarUrl?: string;
    avatarR2Key?: string;
    bannerUrl?: string;
    bannerR2Key?: string;
    subscribersCount?: number;
  } | null,
  playlist?: {
    _id: { toString(): string };
    title: string;
    description?: string;
  } | null,
) {
  return {
    id: video._id.toString(),
    slug: video.slug,
    title: video.title,
    articleContent: sanitizeArticleHtml(video.articleContent || ""),
    articleSnippet: extractArticleSnippet(video.articleContent || ""),
    readingMinutes: estimateReadingMinutes(video.articleContent || ""),
    videoType: video.videoType === "short" ? ("short" as const) : ("video" as const),
    aspectRatio:
      video.aspectRatio || (video.videoType === "short" ? ("9:16" as const) : ("16:9" as const)),
    videoUrl: resolvePublicMediaUrl(video.videoUrl || "", video.r2VideoKey || "", video.slug),
    thumbnailUrl: resolvePublicMediaUrl(
      video.thumbnailUrl || "",
      video.thumbnailR2Key || "",
      video.slug,
    ),
    durationSec: Number(video.durationSec || 0),
    playlistId: video.playlistId ? video.playlistId.toString() : null,
    playlistTitle: playlist?.title || null,
    playlistOrder: Number(video.playlistOrder || 0),
    status: video.status,
    isPublic: Boolean(video.isPublic),
    viewsCount: Number(video.viewsCount || 0),
    likesCount: Number(video.likesCount || 0),
    commentsCount: Number(video.commentsCount || 0),
    createdAt: video.createdAt ? new Date(video.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: video.updatedAt ? new Date(video.updatedAt).toISOString() : new Date().toISOString(),
    creator: creator ? serializePublicProfile(creator) : null,
  };
}
