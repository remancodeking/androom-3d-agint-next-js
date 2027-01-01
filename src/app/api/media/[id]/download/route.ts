import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { extractR2Key, isR2AssetUrlOrKey, r2Storage } from "@/lib/r2Storage";
import { VideoAsset } from "@/models";

export const runtime = "nodejs";
export const maxDuration = 300;

function sanitizeAsciiFilename(raw: string): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9._ -]+/g, "")
    .trim()
    .replace(/\s+/g, "_")
    .slice(0, 80);
  return cleaned || "video";
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "MongoDB is not configured." }, { status: 503 });
  }

  const { id } = await context.params;
  await connectDB();

  const asset = await VideoAsset.findById(id).lean();
  if (!asset || (!asset.cloudinaryUrl && !asset.cloudinaryPublicId)) {
    return NextResponse.json({ error: "Video asset not found." }, { status: 404 });
  }
  const ownerId = asset.userId ? asset.userId.toString() : null;
  const isAuthorized = ownerId ? ownerId === session.sub : session.role === "admin";
  if (!isAuthorized) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const baseTitle = (asset.title || asset.slug || "video").replace(/\.mp4$/i, "").trim();
  const asciiName = `${sanitizeAsciiFilename(baseTitle)}.mp4`;
  const utf8Name = encodeURIComponent(`${baseTitle || "video"}.mp4`);

  const headers = new Headers();
  headers.set("Content-Type", "video/mp4");
  headers.set(
    "Content-Disposition",
    `attachment; filename="${asciiName}"; filename*=UTF-8''${utf8Name}`,
  );
  headers.set("Cache-Control", "private, no-store");

  // Stream directly from Cloudflare R2 when stored in R2 (works for both public & private buckets)
  const r2Key = isR2AssetUrlOrKey(asset.cloudinaryUrl, asset.cloudinaryPublicId)
    ? extractR2Key(asset.cloudinaryPublicId || asset.cloudinaryUrl)
    : null;

  if (r2Key && r2Storage.isConfigured()) {
    try {
      const obj = await r2Storage.getObject(r2Key);
      if (obj.contentLength !== null) {
        headers.set("Content-Length", String(obj.contentLength));
      }
      return new NextResponse(obj.body, { status: 200, headers });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to stream video from Cloudflare R2.";
      const status = /not found/i.test(msg) ? 404 : 502;
      return NextResponse.json({ error: msg }, { status });
    }
  }

  // Fallback for legacy external URLs (e.g. pre-migration Cloudinary videos)
  if (!asset.cloudinaryUrl || !/^https?:\/\//i.test(asset.cloudinaryUrl)) {
    return NextResponse.json({ error: "Video storage URL is unavailable." }, { status: 404 });
  }

  let upstream: Response;
  try {
    upstream = await fetch(asset.cloudinaryUrl, { cache: "no-store" });
  } catch {
    return NextResponse.json({ error: "Failed to reach video storage." }, { status: 502 });
  }

  if (!upstream.ok || !upstream.body) {
    return NextResponse.json(
      { error: `Storage returned HTTP ${upstream.status}.` },
      { status: 502 },
    );
  }

  const contentLength = upstream.headers.get("content-length");
  if (contentLength) {
    headers.set("Content-Length", contentLength);
  }

  return new NextResponse(upstream.body, {
    status: 200,
    headers,
  });
}
