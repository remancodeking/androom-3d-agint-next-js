"use client";

import {
  AlertCircle,
  BarChart3,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Eye,
  Film,
  Heart,
  Link2,
  Loader2,
  MessageCircle,
  PlayCircle,
  RefreshCw,
  Search,
  Settings,
  Share2,
  TrendingUp,
  Unlink,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useChannelContext } from "@/components/channels/ChannelContext";
import { PlatformAccountSelector } from "@/components/channels/PlatformAccountSelector";
import { OtpConfirmModal } from "@/components/security/OtpConfirmModal";
import {
  CommentsViewerModal,
  type CommentViewerTarget,
} from "@/components/shared/CommentsViewerModal";
import { TabDataActions } from "@/components/shared/TabDataActions";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
} from "@/components/ui";
import type { RealFacebookVideo } from "@/lib/facebook";
import { cn, copyToClipboard, formatDuration, formatShortDate, isRtlText } from "@/lib/utils";

type FacebookTab = "reels" | "analytics" | "videos" | "scheduled";

interface FacebookAccountInfo {
  id: string;
  accountName: string;
  handle: string;
  pageId: string;
  about: string;
  link: string;
  avatarUrl: string;
  bannerUrl: string;
  followersCount: number;
  fanCount?: number;
  videoCount: number;
  viewCount: number;
  lastSyncedAt: string | null;
}

interface FacebookLibraryItem {
  id: string;
  title: string;
  thumbnailUrl: string;
  aspectRatio: string;
  durationSec: number;
  status: string;
  channelId: string | null;
  updatedAt: string;
}

interface FacebookStatusData {
  configured: boolean;
  hasDirectPageToken: boolean;
  envCheck: {
    appId: boolean;
    appSecret: boolean;
    pageId: boolean;
    pageAccessToken: boolean;
  };
  redirectUri: string;
  connected: boolean;
  selectedMode: "single" | "all";
  accounts: FacebookAccountInfo[];
  account: FacebookAccountInfo | null;
  videos: RealFacebookVideo[];
  libraryVideos: FacebookLibraryItem[];
  analytics: {
    totalFollowers: number;
    totalPageLikes?: number;
    totalViews: number;
    totalLikes: number;
    totalComments: number;
    totalShares?: number;
    totalVideos: number;
    totalReels: number;
    totalStandardVideos: number;
    avgViewsPerVideo: number;
    engagementRate: number;
    pageImpressions28d: number | null;
    pageVideoViews28d: number | null;
    pagePostEngagements28d: number | null;
  };
  tokenExpired?: boolean;
  warnings?: string[];
  apiError: string | null;
}

function truncateLabel(text: string, max = 16): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function FacebookPageContent() {
  const searchParams = useSearchParams();
  const connectedParam = searchParams.get("connected") === "1";
  const errorParam = searchParams.get("error");

  const [data, setData] = useState<FacebookStatusData | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [disconnectOtpOpen, setDisconnectOtpOpen] = useState(false);
  const [checklistOpen, setChecklistOpen] = useState(false);
  // Reels (9:16) appears FIRST (before Analytics) and opens as default
  const [tab, setTab] = useState<FacebookTab>("reels");
  const [search, setSearch] = useState("");
  const [copiedPageId, setCopiedPageId] = useState(false);
  const [commentsTarget, setCommentsTarget] = useState<CommentViewerTarget | null>(null);
  const [bannerBroken, setBannerBroken] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);

  const {
    channels,
    selectedByPlatform,
    selectPlatformAccount,
    openChannelSettings,
    refreshChannels,
  } = useChannelContext();
  const selectedFacebookId = selectedByPlatform.facebook;

  const loadStatus = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setSyncing(true);
      else setLoading(true);
      try {
        const url = selectedFacebookId
          ? `/api/facebook/status?channelId=${encodeURIComponent(selectedFacebookId)}`
          : "/api/facebook/status";
        const res = await fetch(url, { cache: "no-store" });
        if (res.ok) {
          const json = (await res.json()) as FacebookStatusData;
          setData(json);
        }
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [selectedFacebookId],
  );

  useEffect(() => {
    void loadStatus(false);
    if (connectedParam) {
      void refreshChannels();
    }
  }, [loadStatus, connectedParam, refreshChannels]);

  useEffect(() => {
    setBannerBroken(false);
  }, [data?.account?.bannerUrl]);

  useEffect(() => {
    setAvatarBroken(false);
  }, [data?.account?.avatarUrl]);

  const handleDisconnectWithOtp = async (otpProof: string) => {
    const targetId =
      data?.account?.id && data.account.id !== "all"
        ? data.account.id
        : selectedFacebookId && selectedFacebookId !== "all"
          ? selectedFacebookId
          : "";
    await fetch("/api/auth/facebook/disconnect", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-otp-proof": otpProof,
      },
      body: JSON.stringify({ channelId: targetId || undefined }),
    });
    await refreshChannels();
    await loadStatus(false);
  };

  const isConfigured = data?.configured ?? false;
  const isConnected = data?.connected ?? false;
  const liveVideos = useMemo(() => data?.videos ?? [], [data?.videos]);
  const libraryVideos = useMemo(() => data?.libraryVideos ?? [], [data?.libraryVideos]);
  const analytics = data?.analytics;

  const filteredLiveVideos = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return liveVideos;
    return liveVideos.filter(
      (v) =>
        v.title.toLowerCase().includes(q) ||
        v.description.toLowerCase().includes(q) ||
        v.id.toLowerCase().includes(q),
    );
  }, [liveVideos, search]);

  const reels = useMemo(
    () => filteredLiveVideos.filter((v) => v.isReel || v.aspectRatio === "9:16"),
    [filteredLiveVideos],
  );
  const standardVideos = useMemo(
    () => filteredLiveVideos.filter((v) => !v.isReel && v.aspectRatio !== "9:16"),
    [filteredLiveVideos],
  );
  const scheduledLive = useMemo(
    () => liveVideos.filter((v) => v.status === "scheduled" || v.status === "processing"),
    [liveVideos],
  );

  const chartData = useMemo(() => {
    return [...liveVideos]
      .sort((a, b) => b.viewCount - a.viewCount)
      .slice(0, 8)
      .map((v) => ({
        name: truncateLabel(v.title, 15),
        fullTitle: v.title,
        views: v.viewCount,
        likes: v.likeCount,
      }));
  }, [liveVideos]);

  const topVideos = useMemo(() => {
    return [...liveVideos]
      .sort((a, b) => b.viewCount - a.viewCount || b.likeCount - a.likeCount)
      .slice(0, 6);
  }, [liveVideos]);

  const activeMongoPage = useMemo(
    () =>
      channels.find((c) => c.platform === "facebook" && c.id === data?.account?.id) ||
      channels.find((c) => c.platform === "facebook" && c.id === selectedFacebookId) ||
      null,
    [channels, data?.account?.id, selectedFacebookId],
  );

  const renderLiveVideoTable = (rows: RealFacebookVideo[], emptyTitle: string) => {
    if (rows.length === 0) {
      return (
        <EmptyState
          icon={<Film className="h-5 w-5" />}
          title={emptyTitle}
          description="Click Sync Now to pull the latest live uploads from your connected Facebook Page, or upload a new video from Media Library."
          action={
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => void loadStatus(true)}>
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Sync Now</span>
              </Button>
              <Link href="/dashboard/library">
                <Button size="sm">Open Media Library</Button>
              </Link>
            </div>
          }
        />
      );
    }

    return (
      <Card>
        <CardContent className="p-0">
          {/* Mobile Responsive Cards (100% Desktop Parity) */}
          <div className="divide-y divide-zinc-100 md:hidden dark:divide-zinc-800/80">
            {rows.map((v) => {
              const rtl = isRtlText(v.title);
              return (
                <div key={v.id} className="space-y-2.5 p-3.5">
                  <div className="flex items-start gap-3">
                    {v.thumbnailUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={v.thumbnailUrl}
                        alt={v.title}
                        referrerPolicy="no-referrer"
                        className="h-14 w-20 shrink-0 rounded-md border border-zinc-200 object-cover dark:border-zinc-800"
                      />
                    ) : (
                      <span className="flex h-14 w-20 shrink-0 items-center justify-center rounded-md border border-zinc-200 bg-zinc-100 text-zinc-400 dark:border-zinc-800 dark:bg-zinc-900">
                        <PlayCircle className="h-4 w-4" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <a
                        href={v.permalinkUrl}
                        target="_blank"
                        rel="noreferrer"
                        dir={rtl ? "rtl" : "ltr"}
                        className={cn(
                          "line-clamp-2 text-sm font-medium leading-snug text-zinc-900 hover:underline dark:text-zinc-100",
                          rtl && "font-urdu text-right",
                        )}
                      >
                        {v.title}
                      </a>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Badge variant={v.isReel ? "info" : "neutral"}>
                          {v.isReel ? "Reel 9:16" : "Video"}
                        </Badge>
                        <Badge
                          variant={
                            v.status === "published"
                              ? "success"
                              : v.status === "scheduled"
                                ? "info"
                                : "warning"
                          }
                          className="capitalize"
                        >
                          {v.status}
                        </Badge>
                        <span className="text-[11px] text-zinc-500">
                          {formatDuration(v.durationSec)}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-zinc-50/80 px-2.5 py-2 text-xs dark:bg-zinc-900/60">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center gap-1 font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                        <Eye className="h-3.5 w-3.5 text-zinc-400" />
                        {v.viewCount.toLocaleString()}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-zinc-600 dark:text-zinc-300">
                        <Heart className="h-3.5 w-3.5 text-zinc-400" />
                        {v.likeCount.toLocaleString()}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCommentsTarget({
                            platform: "facebook",
                            videoId: v.id,
                            pageId: v.pageId,
                            videoTitle: v.title,
                            videoUrl: v.permalinkUrl,
                            commentCount: v.commentCount,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono font-medium text-blue-600 transition-colors hover:bg-blue-50 hover:text-blue-700 dark:text-blue-400 dark:hover:bg-blue-500/10 cursor-pointer"
                        title="View live Facebook comments & replies"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>{v.commentCount.toLocaleString()}</span>
                      </button>
                      <span className="inline-flex items-center gap-1 font-mono text-zinc-600 dark:text-zinc-300">
                        <Share2 className="h-3.5 w-3.5 text-zinc-400" />
                        {(v.shareCount ?? 0).toLocaleString()}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-zinc-500">
                      <span>{formatShortDate(v.scheduledFor || v.publishedAt)}</span>
                      <a
                        href={v.permalinkUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-0.5 text-blue-600 hover:underline dark:text-blue-400"
                      >
                        <span>Open</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Video / Reel</TableHead>
                  <TableHead>Format</TableHead>
                  <TableHead>Views</TableHead>
                  <TableHead>Likes</TableHead>
                  <TableHead>Comments</TableHead>
                  <TableHead>Shares</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Published</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((v) => {
                  const rtl = isRtlText(v.title);
                  return (
                    <TableRow key={v.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          {v.thumbnailUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={v.thumbnailUrl}
                              alt={v.title}
                              referrerPolicy="no-referrer"
                              className="h-11 w-16 shrink-0 rounded-md border border-zinc-200 object-cover dark:border-zinc-800"
                            />
                          ) : (
                            <span className="flex h-11 w-16 shrink-0 items-center justify-center rounded-md border border-zinc-200 bg-zinc-100 text-zinc-400 dark:border-zinc-800 dark:bg-zinc-900">
                              <PlayCircle className="h-4 w-4" />
                            </span>
                          )}
                          <div className="min-w-0">
                            <a
                              href={v.permalinkUrl}
                              target="_blank"
                              rel="noreferrer"
                              dir={rtl ? "rtl" : "ltr"}
                              className={cn(
                                "block max-w-xs truncate text-sm font-medium text-zinc-900 hover:underline dark:text-zinc-100",
                                rtl && "font-urdu text-right",
                              )}
                            >
                              {v.title}
                            </a>
                            <div className="mt-0.5 flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                              <span>{formatDuration(v.durationSec)}</span>
                              {v.pageName && data?.selectedMode === "all" ? (
                                <span>· {v.pageName}</span>
                              ) : null}
                              <a
                                href={v.permalinkUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-0.5 text-blue-600 hover:underline dark:text-blue-400"
                              >
                                <span>Open</span>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={v.isReel ? "info" : "neutral"}>
                          {v.isReel ? "Reel 9:16" : "Video"}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs font-medium">
                        {v.viewCount.toLocaleString()}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {v.likeCount.toLocaleString()}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            setCommentsTarget({
                              platform: "facebook",
                              videoId: v.id,
                              pageId: v.pageId,
                              videoTitle: v.title,
                              videoUrl: v.permalinkUrl,
                              commentCount: v.commentCount,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-blue-600 transition-colors hover:bg-blue-50 hover:text-blue-700 dark:text-blue-400 dark:hover:bg-blue-500/10 cursor-pointer"
                          title="View live Facebook comments & replies"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>{v.commentCount.toLocaleString()}</span>
                        </button>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {(v.shareCount ?? 0).toLocaleString()}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            v.status === "published"
                              ? "success"
                              : v.status === "scheduled"
                                ? "info"
                                : "warning"
                          }
                          className="capitalize"
                        >
                          {v.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right text-xs text-zinc-500">
                        {formatShortDate(v.scheduledFor || v.publishedAt)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-blue-500 dark:border-zinc-800 dark:bg-zinc-900">
            <Share2 className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              Facebook
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Live Facebook Page videos, Reels (9:16), analytics, and scheduled publishing via Meta
              Graph API.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <TabDataActions
            tabKey="facebook"
            tabLabel="Facebook"
            getExportData={() => ({
              connected: isConnected,
              activeSubTab: tab,
              account: data?.account ?? null,
              analytics: analytics ?? null,
              reelsCount: reels.length,
              videosCount: standardVideos.length,
              scheduledCount: scheduledLive.length,
              videos: liveVideos,
              libraryQueue: libraryVideos,
            })}
            disabled={loading}
          />
          <PlatformAccountSelector
            platform="facebook"
            selectedId={selectedFacebookId}
            onSelect={(id) => selectPlatformAccount("facebook", id)}
            connectHref="/api/auth/facebook/connect"
            connectDisabled={!isConfigured}
            align="right"
          />
          {isConnected ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={syncing}
              onClick={() => void loadStatus(true)}
            >
              <RefreshCw className={cn("h-4 w-4", syncing && "animate-spin")} />
              <span>{syncing ? "Syncing..." : "Sync Now"}</span>
            </Button>
          ) : null}
          <Badge variant={isConnected ? "success" : isConfigured ? "info" : "warning"}>
            {loading
              ? "Checking..."
              : isConnected
                ? "Page Connected"
                : isConfigured
                  ? "Ready to Connect"
                  : "Not Connected"}
          </Badge>
        </div>
      </div>

      {connectedParam ? (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>Facebook Page verified and synced with live videos &amp; analytics.</span>
        </div>
      ) : null}

      {errorParam ? (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorParam}</span>
        </div>
      ) : null}

      {data?.tokenExpired ? (
        <div className="flex flex-col gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800 sm:flex-row sm:items-center sm:justify-between dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong>Facebook Page access token expired or revoked.</strong> Reconnect your
              Facebook Page to resume syncing Reels, videos, comments, and insights.
            </span>
          </div>
          {isConfigured ? (
            <a href="/api/auth/facebook/connect" className="shrink-0">
              <Button size="sm" variant="danger">
                <Link2 className="h-3.5 w-3.5" />
                <span>Reconnect Facebook Page</span>
              </Button>
            </a>
          ) : null}
        </div>
      ) : null}

      {data?.apiError ? (
        <div className="flex flex-col gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-800 sm:flex-row sm:items-center sm:justify-between dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong>Meta Graph API permission needed for this Page:</strong> {data.apiError}. Click{" "}
              <strong>Reconnect &amp; Grant Permissions</strong> and make sure this Page is checked
              with <code>pages_read_engagement</code> &amp; <code>pages_read_user_content</code>{" "}
              enabled.
            </span>
          </div>
          {isConfigured ? (
            <a href="/api/auth/facebook/connect" className="shrink-0">
              <Button size="sm" variant="secondary">
                <Link2 className="h-3.5 w-3.5" />
                <span>Reconnect &amp; Grant Permissions</span>
              </Button>
            </a>
          ) : null}
        </div>
      ) : null}

      {data?.warnings && data.warnings.length > 0 && !data.apiError ? (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Partial sync notice: {data.warnings.join(" · ")}</span>
        </div>
      ) : null}

      {loading ? (
        <Card>
          <CardContent className="flex items-center justify-center gap-2 py-14 text-xs text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Syncing live Facebook Page videos &amp; analytics...</span>
          </CardContent>
        </Card>
      ) : !isConnected ? (
        <Card>
          <CardContent className="mx-auto flex max-w-lg flex-col items-center px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-blue-500 dark:border-zinc-800 dark:bg-zinc-900">
              <Share2 className="h-6 w-6" />
            </div>

            <h3 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
              Connect Facebook Page
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              Meta Graph API connects to <strong>Facebook Pages</strong> (not personal profiles) to
              sync existing Page Videos &amp; Reels, view live analytics, and publish new posts.
            </p>

            <div className="mt-4">
              <Badge variant={isConfigured ? "success" : "warning"}>
                {isConfigured
                  ? data?.hasDirectPageToken
                    ? "Page Token Ready"
                    : "OAuth App Ready"
                  : "API Keys Not Set"}
              </Badge>
            </div>

            <div className="mt-5">
              {isConfigured ? (
                <a href="/api/auth/facebook/connect">
                  <Button size="md">
                    <Link2 className="h-4 w-4" />
                    <span>
                      {data?.hasDirectPageToken
                        ? "Verify & Connect Facebook Page"
                        : "Connect Facebook Page"}
                    </span>
                  </Button>
                </a>
              ) : (
                <div className="space-y-2.5">
                  <Button size="md" variant="secondary" disabled>
                    <Link2 className="h-4 w-4" />
                    <span>Connect Facebook Page</span>
                  </Button>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Add <code className="rounded bg-zinc-100 px-1 py-0.5 dark:bg-zinc-800">FACEBOOK_PAGE_ID</code>{" "}
                    &amp;{" "}
                    <code className="rounded bg-zinc-100 px-1 py-0.5 dark:bg-zinc-800">FACEBOOK_PAGE_ACCESS_TOKEN</code>{" "}
                    (or Meta App keys) in{" "}
                    <code className="rounded bg-zinc-100 px-1 py-0.5 dark:bg-zinc-800">.env.local</code>.
                  </p>
                </div>
              )}
            </div>

            <div className="mt-6 w-full rounded-lg border border-zinc-200 bg-zinc-50/70 text-left dark:border-zinc-800 dark:bg-zinc-950/60">
              <button
                type="button"
                onClick={() => setChecklistOpen((v) => !v)}
                className="flex w-full items-center justify-between px-4 py-3 text-xs font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer"
              >
                <span>Setup Checklist (.env.local)</span>
                {checklistOpen ? (
                  <ChevronUp className="h-4 w-4 text-zinc-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-zinc-400" />
                )}
              </button>
              {checklistOpen ? (
                <div className="space-y-2.5 border-t border-zinc-200 px-4 py-3 text-xs text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
                  <div className="flex items-center justify-between">
                    <code>FACEBOOK_APP_ID</code>
                    <Badge variant={data?.envCheck.appId ? "success" : "neutral"}>
                      {data?.envCheck.appId ? "Set" : "Missing"}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <code>FACEBOOK_APP_SECRET</code>
                    <Badge variant={data?.envCheck.appSecret ? "success" : "neutral"}>
                      {data?.envCheck.appSecret ? "Set" : "Missing"}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <code>FACEBOOK_PAGE_ID</code>
                    <Badge variant={data?.envCheck.pageId ? "success" : "neutral"}>
                      {data?.envCheck.pageId ? "Set" : "Missing"}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <code>FACEBOOK_PAGE_ACCESS_TOKEN</code>
                    <Badge variant={data?.envCheck.pageAccessToken ? "success" : "neutral"}>
                      {data?.envCheck.pageAccessToken ? "Set" : "Missing"}
                    </Badge>
                  </div>
                  <p className="border-t border-zinc-200 pt-2.5 text-[11px] leading-relaxed dark:border-zinc-800">
                    OAuth Callback URI: <code>{data?.redirectUri}</code>
                  </p>
                </div>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : (
        /* Connected Facebook Page Studio Workspace */
        <>
          {/* Page Hero Card with Cover Banner, Avatar, Live KPI Strip & Actions */}
          <Card className="overflow-visible">
            {data?.account?.bannerUrl && !bannerBroken ? (
              <div className="relative h-32 w-full overflow-hidden rounded-t-xl border-b border-zinc-200 bg-zinc-950 sm:h-40 dark:border-zinc-800">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={data.account.bannerUrl}
                  alt={`${data.account.accountName} cover`}
                  referrerPolicy="no-referrer"
                  onError={() => setBannerBroken(true)}
                  className="h-full w-full object-cover"
                />
              </div>
            ) : (
              <div className="flex h-20 w-full items-center justify-center rounded-t-xl border-b border-zinc-200 bg-zinc-100 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-500">
                Facebook Page Studio · Live Meta Graph Sync
              </div>
            )}

            <CardContent className="p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3.5 min-w-0">
                  {data?.account?.avatarUrl && !avatarBroken ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={data.account.avatarUrl}
                      alt={data.account.accountName}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarBroken(true)}
                      className="h-14 w-14 shrink-0 rounded-full border border-zinc-200 object-cover dark:border-zinc-800"
                    />
                  ) : (
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-zinc-100 text-blue-500 dark:border-zinc-800 dark:bg-zinc-900">
                      <Share2 className="h-6 w-6" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-base font-semibold text-zinc-950 dark:text-zinc-50">
                        {data?.account?.accountName}
                      </h3>
                      {data?.account?.link && data.account.id !== "all" ? (
                        <a
                          href={data.account.link}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                        >
                          <span>Open on Facebook</span>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      ) : null}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <span>{data?.account?.handle}</span>
                      {data?.account?.pageId && data.account.pageId !== "all" ? (
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await copyToClipboard(data.account?.pageId || "");
                            if (ok) {
                              setCopiedPageId(true);
                              setTimeout(() => setCopiedPageId(false), 1800);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          {copiedPageId ? (
                            <Check className="h-3 w-3 text-emerald-500" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>
                            {copiedPageId ? "Copied!" : `Page ID: ${data.account.pageId}`}
                          </span>
                        </button>
                      ) : null}
                      {data?.account?.lastSyncedAt ? (
                        <span>· Synced {formatShortDate(data.account.lastSyncedAt)}</span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isConfigured ? (
                    <a href="/api/auth/facebook/connect">
                      <Button variant="secondary" size="sm">
                        <Link2 className="h-4 w-4" />
                        <span>Add Page</span>
                      </Button>
                    </a>
                  ) : null}
                  {data?.account?.id !== "all" ? (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => setDisconnectOtpOpen(true)}
                    >
                      <Unlink className="h-4 w-4" />
                      <span>Disconnect</span>
                    </Button>
                  ) : null}
                  {activeMongoPage ? (
                    <Button
                      variant="secondary"
                      size="icon"
                      title={`Settings for ${activeMongoPage.accountName}`}
                      aria-label="Facebook Page settings"
                      onClick={() => openChannelSettings(activeMongoPage)}
                    >
                      <Settings className="h-4 w-4" />
                    </Button>
                  ) : null}
                </div>
              </div>

              {/* Hero Live KPI Strip */}
              <div className="mt-5 grid grid-cols-2 gap-3 border-t border-zinc-100 pt-4 sm:grid-cols-5 dark:border-zinc-800/80">
                <div>
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    <Users className="h-3.5 w-3.5 text-blue-500" />
                    <span>Page Followers</span>
                  </p>
                  <p className="mt-1 text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                    {(analytics?.totalFollowers ?? 0).toLocaleString()}
                  </p>
                  {typeof analytics?.totalPageLikes === "number" && analytics.totalPageLikes > 0 ? (
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {analytics.totalPageLikes.toLocaleString()} Page likes
                    </p>
                  ) : null}
                </div>
                <div>
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    <Eye className="h-3.5 w-3.5" />
                    <span>Total Video Views</span>
                  </p>
                  <p className="mt-1 text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                    {(analytics?.totalViews ?? 0).toLocaleString()}
                  </p>
                </div>
                <div>
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    <Film className="h-3.5 w-3.5" />
                    <span>Videos &amp; Reels</span>
                  </p>
                  <p className="mt-1 text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                    {(analytics?.totalVideos ?? 0).toLocaleString()}
                    <span className="ml-1.5 text-xs font-normal text-zinc-500">
                      ({analytics?.totalReels ?? 0} Reels)
                    </span>
                  </p>
                </div>
                <div>
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Total Shares</span>
                  </p>
                  <p className="mt-1 text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                    {(analytics?.totalShares ?? 0).toLocaleString()}
                  </p>
                </div>
                <div>
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    <TrendingUp className="h-3.5 w-3.5" />
                    <span>Engagement Rate</span>
                  </p>
                  <p className="mt-1 text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                    {analytics?.engagementRate ?? 0}%
                  </p>
                </div>
              </div>

              {/* Meta Followers API Transparency Note */}
              <p className="mt-3 rounded-lg border border-zinc-200/70 bg-zinc-50/70 px-3 py-2 text-[11px] text-zinc-600 dark:border-zinc-800/80 dark:bg-zinc-900/50 dark:text-zinc-400">
                Meta Graph API provides Page follower counts and aggregate metrics, but does not
                expose a full list of individual Page followers.
              </p>
            </CardContent>
          </Card>

          {/* Tabs + Search (Reels FIRST, BEFORE Analytics) */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Tabs<FacebookTab>
              value={tab}
              onChange={setTab}
              options={[
                {
                  value: "reels",
                  label: "Reels (9:16)",
                  icon: <PlayCircle className="h-4 w-4" />,
                  count: reels.length,
                },
                {
                  value: "analytics",
                  label: "Analytics",
                  icon: <BarChart3 className="h-4 w-4" />,
                },
                {
                  value: "videos",
                  label: "Videos",
                  icon: <Film className="h-4 w-4" />,
                  count: standardVideos.length,
                },
                {
                  value: "scheduled",
                  label: "Scheduled & Queue",
                  icon: <CalendarClock className="h-4 w-4" />,
                  count: scheduledLive.length + libraryVideos.length,
                },
              ]}
            />

            {tab === "reels" || tab === "videos" ? (
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search Page videos..."
                  className="pl-9"
                />
              </div>
            ) : null}
          </div>

          {tab === "analytics" ? (
            <div className="space-y-4">
              {/* Secondary Analytics Metrics */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <Card>
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                      <span>Page Followers</span>
                      <Users className="h-4 w-4 text-blue-500" />
                    </div>
                    <p className="mt-2 text-2xl font-semibold text-zinc-950 dark:text-zinc-50">
                      {(analytics?.totalFollowers ?? 0).toLocaleString()}
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      {typeof analytics?.totalPageLikes === "number"
                        ? `${analytics.totalPageLikes.toLocaleString()} Page likes`
                        : "Aggregate Page audience"}
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                      <span>Total Likes</span>
                      <Heart className="h-4 w-4 text-rose-500" />
                    </div>
                    <p className="mt-2 text-2xl font-semibold text-zinc-950 dark:text-zinc-50">
                      {(analytics?.totalLikes ?? 0).toLocaleString()}
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-500">Across synced Page videos</p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                      <span>Comments &amp; Shares</span>
                      <MessageCircle className="h-4 w-4 text-blue-500" />
                    </div>
                    <p className="mt-2 text-2xl font-semibold text-zinc-950 dark:text-zinc-50">
                      {(analytics?.totalComments ?? 0).toLocaleString()}
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      {(analytics?.totalShares ?? 0).toLocaleString()} shares across videos
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                      <span>Avg Views / Video</span>
                      <Eye className="h-4 w-4 text-emerald-500" />
                    </div>
                    <p className="mt-2 text-2xl font-semibold text-zinc-950 dark:text-zinc-50">
                      {(analytics?.avgViewsPerVideo ?? 0).toLocaleString()}
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      {analytics?.pageVideoViews28d !== null &&
                      analytics?.pageVideoViews28d !== undefined
                        ? `28d Page video views: ${analytics.pageVideoViews28d.toLocaleString()}`
                        : "Calculated from live videos"}
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                      <span>28d Impressions</span>
                      <TrendingUp className="h-4 w-4 text-amber-500" />
                    </div>
                    <p className="mt-2 text-2xl font-semibold text-zinc-950 dark:text-zinc-50">
                      {analytics?.pageImpressions28d !== null &&
                      analytics?.pageImpressions28d !== undefined
                        ? analytics.pageImpressions28d.toLocaleString()
                        : "—"}
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      {analytics?.pagePostEngagements28d !== null &&
                      analytics?.pagePostEngagements28d !== undefined
                        ? `28d Engagements: ${analytics.pagePostEngagements28d.toLocaleString()}`
                        : "Requires read_insights scope"}
                    </p>
                  </CardContent>
                </Card>
              </div>

              {/* Views per Video Chart + Top Performing List */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <Card className="lg:col-span-2">
                  <CardHeader>
                    <CardTitle>Views per Video &amp; Reel (Top Uploads)</CardTitle>
                    <CardDescription>
                      Live Meta Graph API view counts across your Facebook Page videos &amp; Reels.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {chartData.length === 0 ? (
                      <div className="flex h-60 flex-col items-center justify-center rounded-lg border border-dashed border-zinc-200 text-center dark:border-zinc-800">
                        <BarChart3 className="h-6 w-6 text-zinc-400" />
                        <p className="mt-2 text-xs font-medium text-zinc-600 dark:text-zinc-300">
                          No live Facebook video views yet
                        </p>
                        <p className="mt-0.5 text-[11px] text-zinc-500">
                          Publish or sync your Page videos to see per-video performance here.
                        </p>
                      </div>
                    ) : (
                      <div className="h-64 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                            <XAxis
                              dataKey="name"
                              tick={{ fontSize: 11, fill: "#71717a" }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <YAxis
                              tick={{ fontSize: 11, fill: "#71717a" }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: "#09090b",
                                border: "1px solid #27272a",
                                borderRadius: "8px",
                                fontSize: "12px",
                                color: "#fafafa",
                              }}
                            />
                            <Bar dataKey="views" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Top Performing</CardTitle>
                    <CardDescription>Ranked by live Facebook views</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {topVideos.length === 0 ? (
                      <p className="py-8 text-center text-xs text-zinc-500">
                        No Page videos found yet.
                      </p>
                    ) : (
                      topVideos.map((v, idx) => (
                        <a
                          key={v.id}
                          href={v.permalinkUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-2.5 rounded-lg border border-zinc-200/80 p-2 transition-colors hover:bg-zinc-50 dark:border-zinc-800/80 dark:hover:bg-zinc-900/70"
                        >
                          <span className="w-4 shrink-0 text-center font-mono text-[11px] font-semibold text-zinc-400">
                            {idx + 1}
                          </span>
                          {v.thumbnailUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={v.thumbnailUrl}
                              alt={v.title}
                              referrerPolicy="no-referrer"
                              className="h-9 w-12 shrink-0 rounded object-cover"
                            />
                          ) : (
                            <span className="flex h-9 w-12 shrink-0 items-center justify-center rounded bg-zinc-100 text-zinc-400 dark:bg-zinc-900">
                              <PlayCircle className="h-4 w-4" />
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">
                              {v.title}
                            </p>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              {v.viewCount.toLocaleString()} views · {v.likeCount.toLocaleString()} likes
                            </p>
                          </div>
                        </a>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          ) : tab === "reels" ? (
            renderLiveVideoTable(reels, "No Facebook Reels found on this Page")
          ) : tab === "videos" ? (
            renderLiveVideoTable(standardVideos, "No standard Videos found on this Page")
          ) : (
            <div className="space-y-4">
              {scheduledLive.length > 0 ? (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    Scheduled on Facebook ({scheduledLive.length})
                  </h3>
                  {renderLiveVideoTable(scheduledLive, "No scheduled Facebook posts")}
                </div>
              ) : null}

              <Card>
                <CardHeader>
                  <CardTitle>Media Library Queue for Facebook</CardTitle>
                  <CardDescription>
                    Videos stored in Cloudflare R2 Media Library ready to publish to this Facebook Page.
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  {libraryVideos.length === 0 ? (
                    <div className="p-6">
                      <EmptyState
                        icon={<Film className="h-5 w-5" />}
                        title="No queued videos in Media Library"
                        description="Upload videos in Media Library to queue Reels (9:16) or Videos for your Facebook Page."
                        action={
                          <Link href="/dashboard/library">
                            <Button size="sm">Open Media Library</Button>
                          </Link>
                        }
                      />
                    </div>
                  ) : (
                    <>
                      <div className="divide-y divide-zinc-100 md:hidden dark:divide-zinc-800/80">
                        {libraryVideos.map((v) => {
                          const rtl = isRtlText(v.title);
                          return (
                            <div key={v.id} className="space-y-1.5 p-3.5">
                              <p
                                dir={rtl ? "rtl" : "ltr"}
                                className={cn(
                                  "line-clamp-2 text-sm font-medium text-zinc-900 dark:text-zinc-100",
                                  rtl && "font-urdu text-right",
                                )}
                              >
                                {v.title}
                              </p>
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
                                <div className="flex items-center gap-1.5">
                                  <Badge variant={v.aspectRatio === "9:16" ? "info" : "neutral"}>
                                    {v.aspectRatio}
                                  </Badge>
                                  <Badge variant={v.status === "uploaded" ? "success" : "neutral"}>
                                    {v.status}
                                  </Badge>
                                  <span>{formatDuration(v.durationSec)}</span>
                                </div>
                                <span>{formatShortDate(v.updatedAt)}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <div className="hidden md:block">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Title</TableHead>
                              <TableHead>Format</TableHead>
                              <TableHead>Duration</TableHead>
                              <TableHead>Status</TableHead>
                              <TableHead className="text-right">Updated</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {libraryVideos.map((v) => {
                              const rtl = isRtlText(v.title);
                              return (
                                <TableRow key={v.id}>
                                  <TableCell>
                                    <p
                                      dir={rtl ? "rtl" : "ltr"}
                                      className={cn(
                                        "max-w-xs truncate text-sm font-medium text-zinc-900 dark:text-zinc-100",
                                        rtl && "font-urdu text-right",
                                      )}
                                    >
                                      {v.title}
                                    </p>
                                  </TableCell>
                                  <TableCell>
                                    <Badge variant={v.aspectRatio === "9:16" ? "info" : "neutral"}>
                                      {v.aspectRatio}
                                    </Badge>
                                  </TableCell>
                                  <TableCell className="text-xs">
                                    {formatDuration(v.durationSec)}
                                  </TableCell>
                                  <TableCell>
                                    <Badge variant={v.status === "uploaded" ? "success" : "neutral"}>
                                      {v.status}
                                    </Badge>
                                  </TableCell>
                                  <TableCell className="text-right text-xs text-zinc-500">
                                    {formatShortDate(v.updatedAt)}
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </>
      )}

      <CommentsViewerModal
        target={commentsTarget}
        onClose={() => setCommentsTarget(null)}
      />

      <OtpConfirmModal
        open={disconnectOtpOpen}
        onClose={() => setDisconnectOtpOpen(false)}
        action="disconnect_channel"
        targetId={data?.account?.id && data.account.id !== "all" ? data.account.id : "facebook"}
        title={`Disconnect ${data?.account?.accountName || "Facebook Page"}?`}
        description="Verify 6-digit Email OTP to disconnect this Facebook Page."
        confirmLabel="Verify & Disconnect"
        danger
        onVerified={handleDisconnectWithOtp}
      />
    </div>
  );
}

export default function FacebookPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center gap-2 p-6 text-xs text-zinc-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Loading Facebook Page workspace...</span>
        </div>
      }
    >
      <FacebookPageContent />
    </Suspense>
  );
}
