import { NextResponse, type NextRequest } from "next/server";
import { getAppUrl } from "@/lib/app-url";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  fetchFacebookPageInsights,
  fetchFacebookPageVideos,
  getFacebookConfig,
  verifyFacebookPageToken,
  type FacebookPageInsightsSummary,
  type RealFacebookVideo,
} from "@/lib/facebook";
import { PlatformAccount, VideoAsset } from "@/models";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cfg = getFacebookConfig(getAppUrl(request));
  const requestedId = request.nextUrl.searchParams.get("channelId")?.trim() || "";

  let accounts: Array<{
    id: string;
    accountName: string;
    handle: string;
    pageId: string;
    about: string;
    link: string;
    avatarUrl: string;
    bannerUrl: string;
    followersCount: number;
    fanCount: number;
    videoCount: number;
    viewCount: number;
    lastSyncedAt: string | null;
  }> = [];

  let selectedAccount: (typeof accounts)[number] | null = null;
  const liveVideos: RealFacebookVideo[] = [];
  let libraryVideos: Array<{
    id: string;
    title: string;
    thumbnailUrl: string;
    aspectRatio: string;
    durationSec: number;
    status: string;
    channelId: string | null;
    updatedAt: string;
  }> = [];

  let insights: FacebookPageInsightsSummary = {
    pageImpressions28d: null,
    pageVideoViews28d: null,
    pagePostEngagements28d: null,
  };
  let apiError: string | null = null;
  let tokenExpired = false;
  const warnings: string[] = [];
  const fanCountByPageId = new Map<string, number>();

  if (isDatabaseConfigured()) {
    await connectDB();
    const docs = await PlatformAccount.find({
      userId: session.sub,
      platform: "facebook",
      connected: true,
    })
      .select("+accessToken")
      .sort({ isDefault: -1, updatedAt: -1 });

    const isAllMode = requestedId === "all";
    if (requestedId && !isAllMode && docs.length > 0) {
      const ownedMatch = docs.find(
        (d) => d._id.toString() === requestedId || (d.channelId && d.channelId === requestedId),
      );
      if (!ownedMatch) {
        return NextResponse.json(
          { error: "Requested Facebook Page does not belong to your account." },
          { status: 403 },
        );
      }
    }
    const targetDocs =
      isAllMode
        ? docs
        : docs.length > 0
          ? [
              docs.find(
                (d) =>
                  d._id.toString() === requestedId ||
                  (d.channelId && d.channelId === requestedId),
              ) || docs[0],
            ]
          : [];

    let sumImpressions = 0;
    let hasImpressions = false;
    let sumVideoViews28d = 0;
    let hasVideoViews28d = false;
    let sumEngagements28d = 0;
    let hasEngagements28d = false;

    for (const doc of targetDocs) {
      const pageId = doc.channelId || "";
      const pageToken = decryptSecret(doc.accessToken || "");

      if (pageId && pageToken) {
        try {
          const [profile, vidsRes, pageInsights] = await Promise.all([
            verifyFacebookPageToken(pageId, pageToken).catch(() => null),
            fetchFacebookPageVideos(pageId, pageToken, doc.accountName, 50),
            fetchFacebookPageInsights(pageId, pageToken),
          ]);

          if (vidsRes.apiError && !apiError) {
            apiError = vidsRes.apiError;
          }
          if (vidsRes.tokenExpired) {
            tokenExpired = true;
          }
          if (vidsRes.warnings?.length) {
            warnings.push(...vidsRes.warnings);
          }

          liveVideos.push(...vidsRes.videos);

          const pageViewsSum = vidsRes.videos.reduce((acc, v) => acc + (v.viewCount || 0), 0);

          if (profile) {
            doc.accountName = profile.name;
            doc.handle = profile.handle;
            doc.description = profile.about || doc.description || "";
            doc.avatarUrl = profile.avatarUrl || doc.avatarUrl || "";
            doc.bannerUrl = profile.bannerUrl || doc.bannerUrl || "";
            doc.subscriberCount = profile.followersCount;
            fanCountByPageId.set(doc._id.toString(), profile.fanCount);
          }
          doc.videoCount = vidsRes.videos.length;
          doc.viewCount = pageViewsSum;
          doc.lastSyncedAt = new Date();
          await doc.save().catch(() => undefined);

          if (typeof pageInsights.pageImpressions28d === "number") {
            sumImpressions += pageInsights.pageImpressions28d;
            hasImpressions = true;
          }
          if (typeof pageInsights.pageVideoViews28d === "number") {
            sumVideoViews28d += pageInsights.pageVideoViews28d;
            hasVideoViews28d = true;
          }
          if (typeof pageInsights.pagePostEngagements28d === "number") {
            sumEngagements28d += pageInsights.pagePostEngagements28d;
            hasEngagements28d = true;
          }
        } catch (err) {
          if (!apiError) {
            apiError =
              err instanceof Error
                ? err.message
                : "Failed to sync live videos from Meta Graph API.";
          }
        }
      }
    }

    insights = {
      pageImpressions28d: hasImpressions ? sumImpressions : null,
      pageVideoViews28d: hasVideoViews28d ? sumVideoViews28d : null,
      pagePostEngagements28d: hasEngagements28d ? sumEngagements28d : null,
    };

    accounts = docs.map((doc) => ({
      id: doc._id.toString(),
      accountName: doc.accountName,
      handle: doc.handle,
      pageId: doc.channelId || "",
      about: doc.description || "",
      link: doc.handle?.startsWith("fb.com/")
        ? `https://www.facebook.com/${doc.handle.replace(/^fb\.com\//, "")}`
        : doc.channelId
          ? `https://www.facebook.com/${doc.channelId}`
          : "https://www.facebook.com",
      avatarUrl: doc.avatarUrl || "",
      bannerUrl: doc.bannerUrl || "",
      followersCount: doc.subscriberCount ?? 0,
      fanCount: fanCountByPageId.get(doc._id.toString()) ?? doc.subscriberCount ?? 0,
      videoCount: doc.videoCount ?? 0,
      viewCount: doc.viewCount ?? 0,
      lastSyncedAt: doc.lastSyncedAt ? new Date(doc.lastSyncedAt).toISOString() : null,
    }));

    if (accounts.length > 0) {
      if (isAllMode) {
        selectedAccount = {
          id: "all",
          accountName: `All Facebook Pages (${accounts.length})`,
          handle: accounts.map((a) => a.accountName).join(" · "),
          pageId: "all",
          about: `Combined live videos, Reels, and analytics across ${accounts.length} Facebook Pages.`,
          link: accounts[0].link,
          avatarUrl: accounts[0].avatarUrl,
          bannerUrl: accounts[0].bannerUrl,
          followersCount: accounts.reduce((s, a) => s + a.followersCount, 0),
          fanCount: accounts.reduce((s, a) => s + a.fanCount, 0),
          videoCount: liveVideos.length,
          viewCount: liveVideos.reduce((s, v) => s + v.viewCount, 0),
          lastSyncedAt: new Date().toISOString(),
        };
      } else {
        selectedAccount =
          accounts.find((a) => a.id === requestedId || a.pageId === requestedId) || accounts[0];
      }

      const libQuery: Record<string, unknown> =
        !isAllMode && selectedAccount
          ? {
              $and: [
                { userId: session.sub },
                { $or: [{ folder: "facebook" }, { folder: "shared" }, { folder: "all" }] },
                {
                  $or: [
                    { channelId: selectedAccount.id },
                    { channelId: null },
                    { channelId: { $exists: false } },
                  ],
                },
              ],
            }
          : {
              userId: session.sub,
              $or: [{ folder: "facebook" }, { folder: "shared" }, { folder: "all" }],
            };

      const assets = await VideoAsset.find(libQuery).sort({ createdAt: -1 }).limit(40).lean();

      libraryVideos = assets.map((a) => ({
        id: a._id.toString(),
        title: a.title,
        thumbnailUrl: a.thumbnailUrl || "",
        aspectRatio: a.aspectRatio || "9:16",
        durationSec: a.durationSec || 0,
        status: a.platformStatus?.facebook?.status || "not_uploaded",
        channelId: a.channelId ? a.channelId.toString() : null,
        updatedAt: a.updatedAt ? new Date(a.updatedAt).toISOString() : new Date().toISOString(),
      }));
    }
  }

  liveVideos.sort(
    (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
  );

  const totalViews = liveVideos.reduce((s, v) => s + v.viewCount, 0);
  const totalLikes = liveVideos.reduce((s, v) => s + v.likeCount, 0);
  const totalComments = liveVideos.reduce((s, v) => s + v.commentCount, 0);
  const totalShares = liveVideos.reduce((s, v) => s + (v.shareCount || 0), 0);
  const totalReels = liveVideos.filter((v) => v.isReel).length;
  const totalStandardVideos = liveVideos.filter((v) => !v.isReel).length;
  const avgViewsPerVideo = liveVideos.length > 0 ? Math.round(totalViews / liveVideos.length) : 0;
  const engagementRate =
    totalViews > 0
      ? Number((((totalLikes + totalComments + totalShares) / totalViews) * 100).toFixed(2))
      : 0;

  return NextResponse.json({
    configured: cfg.configured,
    hasDirectPageToken: cfg.hasDirectPageToken,
    envCheck: cfg.envCheck,
    redirectUri: cfg.redirectUri,
    connected: accounts.length > 0,
    selectedMode: requestedId === "all" ? "all" : "single",
    accounts,
    account: selectedAccount,
    videos: liveVideos,
    libraryVideos,
    analytics: {
      totalFollowers: selectedAccount?.followersCount ?? 0,
      totalPageLikes: selectedAccount?.fanCount ?? 0,
      totalViews,
      totalLikes,
      totalComments,
      totalShares,
      totalVideos: liveVideos.length,
      totalReels,
      totalStandardVideos,
      avgViewsPerVideo,
      engagementRate,
      ...insights,
    },
    tokenExpired,
    warnings,
    apiError,
  });
}
