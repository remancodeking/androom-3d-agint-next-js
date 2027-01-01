import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { r2Storage } from "@/lib/r2Storage";
import { CreatorProfile, PublicVideo, User, VideoAsset } from "@/models";

export const runtime = "nodejs";
export const maxDuration = 300;

async function isUserAuthorizedForR2Key(userId: string, key: string): Promise<boolean> {
  if (!isDatabaseConfigured()) return false;
  await connectDB();

  const user = await User.findById(userId).select("role accountStatus").lean();
  if (!user || user.accountStatus === "suspended") return false;
  if (user.role === "admin") return true;

  // Check if key belongs to a Media Library asset owned by this user
  const ownsMedia = await VideoAsset.exists({
    userId,
    $or: [{ cloudinaryPublicId: key }, { thumbnailPublicId: key }],
  });
  if (ownsMedia) return true;

  // Check if key belongs to a PublicVideo owned by this user
  const ownsPublicVideo = await PublicVideo.exists({
    userId,
    $or: [{ r2VideoKey: key }, { thumbnailR2Key: key }],
  });
  if (ownsPublicVideo) return true;

  // Check if key resides inside any of this user's own CreatorProfile R2 folders
  const ownedChannels = await CreatorProfile.find({ userId }).select("r2Folder").lean();
  for (const ch of ownedChannels) {
    if (ch.r2Folder && r2Storage.isKeyInChannelFolder(key, ch.r2Folder)) {
      return true;
    }
  }

  return false;
}

/**
 * Authenticated, ownership-isolated streaming proxy for private Cloudflare R2 objects
 * (supports HTTP Range requests so HTML5 <video> playback & scrubbing work cleanly).
 */
export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!r2Storage.isConfigured()) {
    return NextResponse.json({ error: "Cloudflare R2 storage is not configured." }, { status: 503 });
  }

  const rawKey = request.nextUrl.searchParams.get("key") || "";
  let key: string;
  try {
    key = r2Storage.sanitizeKey(rawKey);
  } catch {
    return NextResponse.json({ error: "Invalid media key." }, { status: 400 });
  }

  const allowed = await isUserAuthorizedForR2Key(session.sub, key);
  if (!allowed) {
    return NextResponse.json(
      { error: "Forbidden — you do not have access to this private media object." },
      { status: 403 },
    );
  }

  const rangeHeader = request.headers.get("range");

  try {
    const obj = await r2Storage.getObject(key, rangeHeader);
    const headers = new Headers();
    headers.set("Content-Type", obj.contentType || "application/octet-stream");
    headers.set("Accept-Ranges", obj.acceptRanges || "bytes");
    headers.set("Cache-Control", "private, max-age=3600");
    if (obj.contentLength !== null) {
      headers.set("Content-Length", String(obj.contentLength));
    }
    if (obj.contentRange) {
      headers.set("Content-Range", obj.contentRange);
    }
    if (obj.etag) {
      headers.set("ETag", `"${obj.etag}"`);
    }

    return new NextResponse(obj.body, {
      status: rangeHeader && obj.contentRange ? 206 : 200,
      headers,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load media object.";
    const status = /not found/i.test(msg) ? 404 : 502;
    return NextResponse.json({ error: msg }, { status });
  }
}
