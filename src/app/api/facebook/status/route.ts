import { NextResponse, type NextRequest } from "next/server";
import { getAppUrl } from "@/lib/app-url";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { getFacebookConfig } from "@/lib/facebook";
import { PlatformAccount, VideoAsset } from "@/models";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cfg = getFacebookConfig(getAppUrl(request));

  let account: {
    accountName: string;
    handle: string;
    pageId: string;
    avatarUrl: string;
    followersCount: number;
    lastSyncedAt: string | null;
  } | null = null;

  let videos: Array<{
    id: string;
    title: string;
    aspectRatio: string;
    durationSec: number;
    status: string;
    updatedAt: string;
  }> = [];

  if (isDatabaseConfigured()) {
    await connectDB();
    const doc = await PlatformAccount.findOne({ platform: "facebook" }).lean();
    if (doc?.connected) {
      account = {
        accountName: doc.accountName,
        handle: doc.handle,
        pageId: doc.channelId || "",
        avatarUrl: doc.avatarUrl || "",
        followersCount: doc.subscriberCount ?? 0,
        lastSyncedAt: doc.lastSyncedAt ? new Date(doc.lastSyncedAt).toISOString() : null,
      };

      const assets = await VideoAsset.find({
        $or: [{ folder: "facebook" }, { folder: "shared" }, { folder: "all" }],
      })
        .sort({ createdAt: -1 })
        .lean();

      videos = assets.map((a) => ({
        id: a._id.toString(),
        title: a.title,
        aspectRatio: a.aspectRatio || "9:16",
        durationSec: a.durationSec || 0,
        status: a.platformStatus?.facebook?.status || "not_uploaded",
        updatedAt: a.updatedAt ? new Date(a.updatedAt).toISOString() : new Date().toISOString(),
      }));
    }
  }

  return NextResponse.json({
    configured: cfg.configured,
    hasDirectPageToken: cfg.hasDirectPageToken,
    envCheck: cfg.envCheck,
    redirectUri: cfg.redirectUri,
    connected: Boolean(account),
    account,
    videos,
  });
}
