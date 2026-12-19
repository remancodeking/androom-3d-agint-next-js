import { NextResponse, type NextRequest } from "next/server";
import {
  parseYouTubeApiError,
  requireYouTubeContext,
  YT_API_BASE,
  YT_UPLOAD_BASE,
} from "@/lib/youtube-server";

export const runtime = "nodejs";

const ALLOWED_BANNER_TYPES = new Set(["image/png", "image/jpeg", "image/jpg"]);

export async function POST(request: NextRequest) {
  const ctx = await requireYouTubeContext(request);
  if (!ctx.ok) return ctx.response;

  try {
    const fd = await request.formData();
    const banner = fd.get("banner");

    if (!(banner instanceof File) || banner.size === 0) {
      return NextResponse.json({ error: "Please select a PNG or JPEG banner image." }, { status: 400 });
    }

    if (banner.type && !ALLOWED_BANNER_TYPES.has(banner.type.toLowerCase())) {
      return NextResponse.json(
        { error: "Channel banner must be a PNG or JPEG image (recommended 2560×1440)." },
        { status: 400 },
      );
    }

    if (banner.size > 6 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Channel banner must be 6 MB or smaller." },
        { status: 400 },
      );
    }

    const bytes = await banner.arrayBuffer();

    // Step 1: Upload banner image via channelBanners.insert
    const insertRes = await fetch(`${YT_UPLOAD_BASE}/channelBanners/insert?uploadType=media`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ctx.accessToken}`,
        "Content-Type": banner.type || "image/png",
        "Content-Length": String(bytes.byteLength),
      },
      body: bytes,
    });

    if (!insertRes.ok) {
      const errMsg = await parseYouTubeApiError(
        insertRes,
        "Failed to upload channel banner (ensure image is at least 2048×1152 and 16:9)",
      );
      return NextResponse.json({ error: errMsg }, { status: insertRes.status });
    }

    const inserted = (await insertRes.json()) as { url?: string };
    if (!inserted.url) {
      return NextResponse.json(
        { error: "YouTube did not return a bannerExternalUrl after upload." },
        { status: 502 },
      );
    }

    // Step 2: Fetch existing brandingSettings and apply bannerExternalUrl via channels.update
    const currentRes = await fetch(`${YT_API_BASE}/channels?part=brandingSettings&mine=true`, {
      headers: { Authorization: `Bearer ${ctx.accessToken}` },
      cache: "no-store",
    });

    if (!currentRes.ok) {
      const errMsg = await parseYouTubeApiError(currentRes, "Failed to read channel settings");
      return NextResponse.json({ error: errMsg }, { status: currentRes.status });
    }

    const currentJson = (await currentRes.json()) as {
      items?: Array<{
        id?: string;
        brandingSettings?: {
          channel?: Record<string, unknown>;
          image?: Record<string, unknown>;
        };
      }>;
    };

    const existingItem = currentJson.items?.[0];
    const channelId = existingItem?.id || ctx.channelId;

    const applyRes = await fetch(`${YT_API_BASE}/channels?part=brandingSettings`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${ctx.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        id: channelId,
        brandingSettings: {
          ...existingItem?.brandingSettings,
          image: {
            ...(existingItem?.brandingSettings?.image || {}),
            bannerExternalUrl: inserted.url,
          },
        },
      }),
    });

    if (!applyRes.ok) {
      const errMsg = await parseYouTubeApiError(applyRes, "Failed to apply new banner to channel");
      return NextResponse.json({ error: errMsg }, { status: applyRes.status });
    }

    const displayBannerUrl = inserted.url.includes("=")
      ? inserted.url
      : `${inserted.url}=w1707-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj`;

    ctx.account.bannerUrl = displayBannerUrl;
    ctx.account.lastSyncedAt = new Date();
    await ctx.account.save();

    return NextResponse.json({
      ok: true,
      bannerUrl: displayBannerUrl,
    });
  } catch (error) {
    console.error("[youtube/channel/banner] error:", error);
    const msg = error instanceof Error ? error.message : "Failed to update channel banner.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
