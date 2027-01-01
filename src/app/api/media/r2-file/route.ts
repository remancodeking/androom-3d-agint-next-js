import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { r2Storage } from "@/lib/r2Storage";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Authenticated streaming proxy for private Cloudflare R2 objects (supports HTTP Range
 * requests so HTML5 <video> playback & scrubbing work cleanly when R2_PUBLIC_URL is unset).
 */
export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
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
