import { NextResponse, type NextRequest } from "next/server";
import {
  parseYouTubeApiError,
  requireYouTubeContext,
  YT_API_BASE,
  YT_UPLOAD_BASE,
} from "@/lib/youtube-server";

export const runtime = "nodejs";

const ALLOWED_WATERMARK_TYPES = new Set(["image/png", "image/gif", "image/jpeg"]);

export async function POST(request: NextRequest) {
  const ctx = await requireYouTubeContext(request);
  if (!ctx.ok) return ctx.response;

  if (!ctx.channelId) {
    return NextResponse.json({ error: "No connected YouTube channel ID found." }, { status: 400 });
  }

  try {
    const fd = await request.formData();
    const watermark = fd.get("watermark");
    const timingType =
      String(fd.get("timingType") || "offsetFromStart") === "offsetFromEnd"
        ? "offsetFromEnd"
        : "offsetFromStart";
    const offsetMs = Math.max(0, Number(fd.get("offsetMs") || 5000));

    if (!(watermark instanceof File) || watermark.size === 0) {
      return NextResponse.json(
        { error: "Please select a PNG or GIF watermark image (150×150 recommended)." },
        { status: 400 },
      );
    }

    if (watermark.type && !ALLOWED_WATERMARK_TYPES.has(watermark.type.toLowerCase())) {
      return NextResponse.json(
        { error: "Watermark must be a PNG, GIF, or JPEG image." },
        { status: 400 },
      );
    }

    if (watermark.size > 1024 * 1024) {
      return NextResponse.json(
        { error: "Video watermark image must be 1 MB or smaller." },
        { status: 400 },
      );
    }

    const imageBuffer = Buffer.from(await watermark.arrayBuffer());
    const mimeType = watermark.type || "image/png";
    const boundary = `agent_studio_wm_${Date.now()}`;

    const metadataJson = JSON.stringify({
      timing: {
        type: timingType,
        offsetMs,
      },
      position: {
        type: "corner",
        cornerPosition: "bottomRight",
      },
    });

    const preamble = Buffer.from(
      `--${boundary}\r\n` +
        `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
        `${metadataJson}\r\n` +
        `--${boundary}\r\n` +
        `Content-Type: ${mimeType}\r\n\r\n`,
      "utf8",
    );
    const epilogue = Buffer.from(`\r\n--${boundary}--\r\n`, "utf8");
    const body = Buffer.concat([preamble, imageBuffer, epilogue]);

    const res = await fetch(
      `${YT_UPLOAD_BASE}/watermarks/set?channelId=${encodeURIComponent(
        ctx.channelId,
      )}&uploadType=multipart`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${ctx.accessToken}`,
          "Content-Type": `multipart/related; boundary=${boundary}`,
          "Content-Length": String(body.byteLength),
        },
        body,
      },
    );

    if (!res.ok) {
      const errMsg = await parseYouTubeApiError(res, "Failed to set video watermark");
      return NextResponse.json({ error: errMsg }, { status: res.status });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[youtube/channel/watermark/POST] error:", error);
    const msg = error instanceof Error ? error.message : "Failed to set video watermark.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const ctx = await requireYouTubeContext(request);
  if (!ctx.ok) return ctx.response;

  if (!ctx.channelId) {
    return NextResponse.json({ error: "No connected YouTube channel ID found." }, { status: 400 });
  }

  try {
    const res = await fetch(
      `${YT_API_BASE}/watermarks/unset?channelId=${encodeURIComponent(ctx.channelId)}`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${ctx.accessToken}` },
      },
    );

    if (!res.ok) {
      const errMsg = await parseYouTubeApiError(res, "Failed to remove video watermark");
      return NextResponse.json({ error: errMsg }, { status: res.status });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[youtube/channel/watermark/DELETE] error:", error);
    const msg = error instanceof Error ? error.message : "Failed to remove video watermark.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
