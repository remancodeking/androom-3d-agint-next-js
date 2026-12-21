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

  let account: {
    accountName: string;
    handle: string;
    avatarUrl: string;
    mode: string;
    lastSyncedAt: string | null;
  } | null = null;

  let videos: Array<{
    id: string;
    title: string;
    durationSec: number;
    thumbnailUrl: string;
    status: string;
    updatedAt: string;
  }> = [];

  if (isDatabaseConfigured()) {
    await connectDB();
    const doc = await PlatformAccount.findOne({ platform: "tiktok" }).lean();
    if (doc?.connected) {
      account = {
        accountName: doc.accountName,
        handle: doc.handle,
        avatarUrl: doc.avatarUrl || "",
        mode: doc.mode || "draft_inbox",
        lastSyncedAt: doc.lastSyncedAt ? new Date(doc.lastSyncedAt).toISOString() : null,
      };

      const assets = await VideoAsset.find({
        $or: [{ folder: "tiktok" }, { folder: "shared" }, { folder: "all" }],
      })
        .sort({ createdAt: -1 })
        .lean();

      videos = assets.map((a) => ({
        id: a._id.toString(),
        title: a.title,
        durationSec: a.durationSec || 0,
        thumbnailUrl: a.thumbnailUrl || "",
        status: a.platformStatus?.tiktok?.status || "not_uploaded",
        updatedAt: a.updatedAt ? new Date(a.updatedAt).toISOString() : new Date().toISOString(),
      }));
    }
  }

  return NextResponse.json({
    configured: cfg.configured,
    envCheck: cfg.envCheck,
    redirectUri: cfg.redirectUri,
    connected: Boolean(account),
    account,
    videos,
  });
}
