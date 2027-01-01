import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { normalizeChannelSettings } from "@/lib/channel-presets";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { runBackgroundMaintenance } from "@/lib/token-queue";
import { ACTIVE_CHANNEL_COOKIE_NAME } from "@/lib/youtube-server";
import { PlatformAccount, User } from "@/models";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({
      ok: true,
      channels: [],
      activeChannelId: null,
    });
  }

  await connectDB();

  // Trigger throttled proactive token refresh & auto-cleanup in background (at most once per 10 min)
  void runBackgroundMaintenance(false).catch(() => undefined);

  // One-time safe migration: claim legacy unassigned PlatformAccounts strictly for the primary admin owner.
  // Regular users NEVER see or claim unassigned records.
  const dbUser = await User.findById(session.sub).select("role").lean();
  if (dbUser?.role === "admin") {
    await PlatformAccount.updateMany(
      { $or: [{ userId: { $exists: false } }, { userId: null }] },
      { $set: { userId: session.sub } },
    ).catch(() => undefined);
  }

  const docs = await PlatformAccount.find({ userId: session.sub, connected: true })
    .sort({ isDefault: -1, platform: 1, updatedAt: -1 })
    .lean();

  const channels = docs.map((d) => ({
    id: d._id.toString(),
    platform: d.platform,
    accountName: d.accountName,
    handle: d.handle,
    channelId: d.channelId || "",
    language: d.language || d.settings?.defaultLanguage || "ur",
    isDefault: Boolean(d.isDefault),
    avatarUrl: d.avatarUrl || "",
    bannerUrl: d.bannerUrl || "",
    subscriberCount: d.subscriberCount ?? 0,
    videoCount: d.videoCount ?? 0,
    viewCount: d.viewCount ?? 0,
    mode: d.mode || "direct_post",
    tokenExpiresAt: d.tokenExpiresAt ? new Date(d.tokenExpiresAt).toISOString() : null,
    tokenRefreshFailures: d.tokenRefreshFailures ?? 0,
    lastSyncedAt: d.lastSyncedAt ? new Date(d.lastSyncedAt).toISOString() : null,
    settings: normalizeChannelSettings(d.settings),
  }));

  const cookieChannelId = request.cookies.get(ACTIVE_CHANNEL_COOKIE_NAME)?.value || "";
  const validActive = channels.find((c) => c.id === cookieChannelId)?.id || channels[0]?.id || null;

  return NextResponse.json({
    ok: true,
    channels,
    activeChannelId: validActive,
  });
}
