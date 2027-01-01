import { NextResponse, type NextRequest } from "next/server";
import { getAppUrl } from "@/lib/app-url";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { getTikTokOAuthConfig } from "@/lib/tiktok";
import { PlatformAccount, VideoAsset } from "@/models";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cfg = getTikTokOAuthConfig(getAppUrl(request));
  const requestedId = request.nextUrl.searchParams.get("channelId")?.trim() || "";

  let accounts: Array<{
    id: string;
    accountName: string;
    handle: string;
    accountId: string;
    avatarUrl: string;
    mode: string;
    lastSyncedAt: string | null;
  }> = [];

  let selectedAccount: (typeof accounts)[number] | null = null;
  let videos: Array<{
    id: string;
    title: string;
    durationSec: number;
    thumbnailUrl: string;
    status: string;
    channelId: string | null;
    updatedAt: string;
  }> = [];

  if (isDatabaseConfigured()) {
    await connectDB();
    const docs = await PlatformAccount.find({
      userId: session.sub,
      platform: "tiktok",
      connected: true,
    })
      .sort({ isDefault: -1, updatedAt: -1 })
      .lean();

    accounts = docs.map((doc) => ({
      id: doc._id.toString(),
      accountName: doc.accountName,
      handle: doc.handle,
      accountId: doc.channelId || "",
      avatarUrl: doc.avatarUrl || "",
      mode: doc.mode || "draft_inbox",
      lastSyncedAt: doc.lastSyncedAt ? new Date(doc.lastSyncedAt).toISOString() : null,
    }));

    if (accounts.length > 0) {
      if (requestedId && requestedId !== "all") {
        selectedAccount =
          accounts.find((a) => a.id === requestedId || a.accountId === requestedId) || accounts[0];
      } else if (requestedId !== "all") {
        selectedAccount = accounts[0];
      }

      const query: Record<string, unknown> =
        selectedAccount
          ? {
              $and: [
                { userId: session.sub },
                { $or: [{ folder: "tiktok" }, { folder: "shared" }, { folder: "all" }] },
                { $or: [{ channelId: selectedAccount.id }, { channelId: null }, { channelId: { $exists: false } }] },
              ],
            }
          : {
              userId: session.sub,
              $or: [{ folder: "tiktok" }, { folder: "shared" }, { folder: "all" }],
            };

      const assets = await VideoAsset.find(query).sort({ createdAt: -1 }).lean();

      videos = assets.map((a) => ({
        id: a._id.toString(),
        title: a.title,
        durationSec: a.durationSec || 0,
        thumbnailUrl: a.thumbnailUrl || "",
        status: a.platformStatus?.tiktok?.status || "not_uploaded",
        channelId: a.channelId ? a.channelId.toString() : null,
        updatedAt: a.updatedAt ? new Date(a.updatedAt).toISOString() : new Date().toISOString(),
      }));
    }
  }

  return NextResponse.json({
    configured: cfg.configured,
    keyMode: cfg.keyMode,
    scopes: cfg.scopes,
    envCheck: cfg.envCheck,
    redirectUri: cfg.redirectUri,
    connected: accounts.length > 0,
    selectedMode: requestedId === "all" ? "all" : "single",
    accounts,
    account: selectedAccount,
    videos,
  });
}
