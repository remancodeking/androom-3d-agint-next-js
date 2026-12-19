import { NextResponse, type NextRequest } from "next/server";
import { parseYouTubeApiError, requireYouTubeContext, YT_API_BASE } from "@/lib/youtube-server";

export async function PATCH(request: NextRequest) {
  const ctx = await requireYouTubeContext(request);
  if (!ctx.ok) return ctx.response;

  try {
    const body = (await request.json().catch(() => ({}))) as {
      description?: string;
      defaultLanguage?: string;
      country?: string;
    };

    const description = typeof body.description === "string" ? body.description.trim() : undefined;
    const defaultLanguage =
      typeof body.defaultLanguage === "string" ? body.defaultLanguage.trim() : undefined;
    const country = typeof body.country === "string" ? body.country.trim().toUpperCase() : undefined;

    if (description !== undefined && description.length > 1000) {
      return NextResponse.json(
        { error: "YouTube channel descriptions must be 1,000 characters or fewer." },
        { status: 400 },
      );
    }

    // Fetch existing channel brandingSettings so we do not wipe existing fields/banner
    const currentRes = await fetch(
      `${YT_API_BASE}/channels?part=brandingSettings&mine=true`,
      {
        headers: { Authorization: `Bearer ${ctx.accessToken}` },
        cache: "no-store",
      },
    );

    if (!currentRes.ok) {
      const errMsg = await parseYouTubeApiError(currentRes, "Failed to read current channel branding");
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
    if (!channelId) {
      return NextResponse.json({ error: "No connected YouTube channel ID found." }, { status: 404 });
    }

    const nextChannelSettings: Record<string, unknown> = {
      ...(existingItem?.brandingSettings?.channel || {}),
    };

    if (description !== undefined) nextChannelSettings.description = description;
    if (defaultLanguage !== undefined) {
      if (defaultLanguage) nextChannelSettings.defaultLanguage = defaultLanguage;
      else delete nextChannelSettings.defaultLanguage;
    }
    if (country !== undefined) {
      if (country) nextChannelSettings.country = country;
      else delete nextChannelSettings.country;
    }

    const updateRes = await fetch(`${YT_API_BASE}/channels?part=brandingSettings`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${ctx.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        id: channelId,
        brandingSettings: {
          ...existingItem?.brandingSettings,
          channel: nextChannelSettings,
        },
      }),
    });

    if (!updateRes.ok) {
      const errMsg = await parseYouTubeApiError(updateRes, "Failed to update channel branding");
      return NextResponse.json({ error: errMsg }, { status: updateRes.status });
    }

    if (description !== undefined) {
      ctx.account.description = description;
      ctx.account.lastSyncedAt = new Date();
      await ctx.account.save();
    }

    const updated = await updateRes.json();
    return NextResponse.json({ ok: true, channel: updated });
  } catch (error) {
    console.error("[youtube/channel/branding] error:", error);
    const msg = error instanceof Error ? error.message : "Failed to update channel branding.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
