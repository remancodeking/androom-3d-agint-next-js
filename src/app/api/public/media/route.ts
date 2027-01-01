import { NextResponse, type NextRequest } from "next/server";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { getOptionalSession } from "@/lib/public-platform";
import { inferMediaContentType, r2Storage } from "@/lib/r2Storage";
import { CreatorProfile, PublicVideo } from "@/models";

export const runtime = "nodejs";
export const maxDuration = 300;

function corsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Range, Content-Type, If-None-Match",
    "Access-Control-Expose-Headers": "Content-Range, Accept-Ranges, Content-Length, Content-Type, ETag",
  };
}

function buildKeyPatterns(key: string): RegExp[] {
  const rawEscaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const encEscaped = encodeURIComponent(key).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [
    new RegExp(`(?:^|[?&=])${rawEscaped}(?:$|[&])`),
    new RegExp(`(?:^|[?&=])${encEscaped}(?:$|[&])`),
  ];
}

/**
 * Strictly verifies whether the caller is authorized to stream `key` from Cloudflare R2:
 *   1. Referenced by a `published` or `unlisted` PublicVideo (`r2VideoKey`, `thumbnailR2Key`, or URL), OR
 *   2. Referenced by a CreatorProfile (`avatarR2Key`, `bannerR2Key`, `avatarUrl`, `bannerUrl`), OR
 *   3. Authenticated owner previewing their own draft PublicVideo or channel branding folder.
 */
async function isKeyAuthorizedForRequest(request: NextRequest, key: string): Promise<boolean> {
  const patterns = buildKeyPatterns(key);

  const publicVideoMatch = await PublicVideo.exists({
    status: { $in: ["published", "unlisted"] },
    $or: [
      { r2VideoKey: key },
      { thumbnailR2Key: key },
      ...patterns.map((p) => ({ videoUrl: p })),
      ...patterns.map((p) => ({ thumbnailUrl: p })),
      ...patterns.map((p) => ({ articleContent: p })),
    ],
  });
  if (publicVideoMatch) return true;

  const profileMatch = await CreatorProfile.exists({
    $or: [
      { avatarR2Key: key },
      { bannerR2Key: key },
      ...patterns.map((p) => ({ avatarUrl: p })),
      ...patterns.map((p) => ({ bannerUrl: p })),
    ],
  });
  if (profileMatch) return true;

  const session = await getOptionalSession(request);
  if (session?.sub) {
    const ownedDraft = await PublicVideo.exists({
      userId: session.sub,
      $or: [
        { r2VideoKey: key },
        { thumbnailR2Key: key },
        ...patterns.map((p) => ({ videoUrl: p })),
        ...patterns.map((p) => ({ thumbnailUrl: p })),
      ],
    });
    if (ownedDraft) return true;

    // Also allow the authenticated creator to preview freshly uploaded branding/assets inside their own channel folders
    const ownedChannels = await CreatorProfile.find({ userId: session.sub })
      .select("r2Folder")
      .lean();
    for (const ch of ownedChannels) {
      if (ch.r2Folder && r2Storage.isKeyInChannelFolder(key, ch.r2Folder)) {
        return true;
      }
    }
  }

  return false;
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: corsHeaders(),
  });
}

export async function HEAD(request: NextRequest) {
  if (!r2Storage.isConfigured() || !isDatabaseConfigured()) {
    return new NextResponse(null, { status: 503, headers: corsHeaders() });
  }

  const rawKey = request.nextUrl.searchParams.get("key") || "";
  let key: string;
  try {
    key = r2Storage.sanitizeKey(rawKey);
  } catch {
    return new NextResponse(null, { status: 400, headers: corsHeaders() });
  }

  await connectDB();
  const allowed = await isKeyAuthorizedForRequest(request, key);
  if (!allowed) {
    return new NextResponse(null, { status: 404, headers: corsHeaders() });
  }

  try {
    const meta = await r2Storage.head(key);
    if (!meta.exists) {
      return new NextResponse(null, { status: 404, headers: corsHeaders() });
    }
    const headers = new Headers(corsHeaders());
    headers.set("Content-Type", inferMediaContentType(key, meta.contentType));
    headers.set("Accept-Ranges", "bytes");
    headers.set("Content-Length", String(meta.contentLength));
    headers.set("Cache-Control", "public, max-age=3600");
    if (meta.etag) headers.set("ETag", `"${meta.etag}"`);

    return new NextResponse(null, { status: 200, headers });
  } catch {
    return new NextResponse(null, { status: 502, headers: corsHeaders() });
  }
}

export async function GET(request: NextRequest) {
  if (!r2Storage.isConfigured() || !isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Media storage unavailable." },
      { status: 503, headers: corsHeaders() },
    );
  }

  const rawKey = request.nextUrl.searchParams.get("key") || "";
  let key: string;
  try {
    key = r2Storage.sanitizeKey(rawKey);
  } catch {
    return NextResponse.json(
      { error: "Invalid media key." },
      { status: 400, headers: corsHeaders() },
    );
  }

  await connectDB();
  const allowed = await isKeyAuthorizedForRequest(request, key);
  if (!allowed) {
    return NextResponse.json(
      { error: "Media not found or private." },
      { status: 404, headers: corsHeaders() },
    );
  }

  const rangeHeader = request.headers.get("range");
  // Validate basic bytes range header format cleanly
  const normalizedRange =
    rangeHeader && /^bytes=\d*-\d*$/i.test(rangeHeader.trim()) ? rangeHeader.trim() : null;

  try {
    const obj = await r2Storage.getObject(key, normalizedRange);
    const headers = new Headers(corsHeaders());
    headers.set("Content-Type", inferMediaContentType(key, obj.contentType));
    headers.set("Accept-Ranges", "bytes");
    headers.set("Cache-Control", "public, max-age=3600");
    if (obj.contentLength !== null) {
      headers.set("Content-Length", String(obj.contentLength));
    }
    if (obj.contentRange) {
      headers.set("Content-Range", obj.contentRange);
    }
    if (obj.etag) {
      headers.set("ETag", `"${obj.etag}"`);
    }

    const isPartial = Boolean(normalizedRange && obj.contentRange);
    return new NextResponse(obj.body, {
      status: isPartial ? 206 : 200,
      headers,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to stream media.";
    if (/416|InvalidRange/i.test(msg)) {
      return new NextResponse(null, { status: 416, headers: corsHeaders() });
    }
    return NextResponse.json(
      { error: msg },
      { status: /not found/i.test(msg) ? 404 : 502, headers: corsHeaders() },
    );
  }
}
