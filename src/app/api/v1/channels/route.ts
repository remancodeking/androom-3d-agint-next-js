import { NextResponse, type NextRequest } from "next/server";
import { authenticateApiKey } from "@/lib/api-auth";
import { normalizeChannelSettings } from "@/lib/channel-presets";
import { PlatformAccount } from "@/models";

export async function GET(request: NextRequest) {
  const auth = await authenticateApiKey(request, "analytics:read");
  if (!auth.ok) return auth.response;

  const all = request.nextUrl.searchParams.get("all") === "true";
  const docs = all
    ? await PlatformAccount.find({ userId: auth.apiKey.createdBy, connected: true })
        .sort({ updatedAt: -1 })
        .lean()
    : [auth.channel.toObject()];

  const channels = docs.map((d) => ({
    channel_id: d._id.toString(),
    platform_channel_id: d.channelId || "",
    platform: d.platform,
    name: d.accountName,
    handle: d.handle,
    language: d.language || d.settings?.defaultLanguage || "en",
    avatar_url: d.avatarUrl || "",
    subscriber_count: d.subscriberCount ?? 0,
    video_count: d.videoCount ?? 0,
    view_count: d.viewCount ?? 0,
    bound_to_key: d._id.toString() === auth.channel._id.toString(),
    presets: normalizeChannelSettings(d.settings),
  }));

  return NextResponse.json({
    ok: true,
    bound_channel_id: auth.channel._id.toString(),
    channels,
  });
}
