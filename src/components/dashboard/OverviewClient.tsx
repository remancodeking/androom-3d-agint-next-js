"use client";

import {
  AlertCircle,
  ArrowUpRight,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Clock,
  CloudUpload,
  ExternalLink,
  Eye,
  Film,
  Loader2,
  MessageSquare,
  PieChart as PieChartIcon,
  PlaySquare,
  RefreshCw,
  Share2,
  ThumbsUp,
  Tv2,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { cn, formatDuration, formatShortDate, isRtlText } from "@/lib/utils";

type SortMode = "views" | "likes" | "newest";

interface RankedVideo {
  id: string;
  title: string;
  thumbnailUrl: string;
  publishedAt: string;
  durationSec: number;
  isShort: boolean;
  privacyStatus: string;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  engagementRate: number;
  url: string;
  channelTitle?: string;
  channelHandle?: string;
}

interface OverviewScheduledEntry {
  id: string;
  title: string;
  platform: "youtube" | "tiktok" | "facebook";
  status: string;
  scheduledFor: string;
  channelName: string;
  aspectRatio: string;
  durationSec: number;
  url?: string;
}

interface OverviewYouTubeChannel {
  id: string;
  accountName: string;
  handle: string;
  subscriberCount: number;
  viewCount: number;
  videoCount: number;
}

interface OverviewPayload {
  ok?: boolean;
  syncedAt: string;
  activeChannelId?: string;
  youtubeChannels?: OverviewYouTubeChannel[];
  kpis: {
    libraryTotal: number;
    totalYouTubeViews: number;
    totalSubscribers: number;
    totalLikes?: number;
    totalComments?: number;
    totalFacebookViews?: number;
    totalFacebookFollowers?: number;
    published: number;
    scheduled: number;
    pending: number;
    deleted: number;
  };
  statusBreakdown: Array<{
    name: string;
    key: string;
    value: number;
  }>;
  platforms: {
    youtube: { connected: boolean; count?: number; accountName: string; handle: string };
    tiktok: { connected: boolean; count?: number; accountName: string; handle: string };
    facebook: { connected: boolean; count?: number; accountName: string; handle: string };
  };
  videos: RankedVideo[];
  scheduledItems?: OverviewScheduledEntry[];
  youtubeError?: string | null;
  error?: string;
}

const STATUS_COLORS: Record<string, string> = {
  uploaded: "#10b981",
  scheduled: "#0ea5e9",
  not_uploaded: "#71717a",
  deleted: "#ef4444",
};

function truncateLabel(text: string, max = 18): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function OverviewClient() {
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [channelFilter, setChannelFilter] = useState<string>("all");
  const [sortMode, setSortMode] = useState<SortMode>("views");

  const loadOverview = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);
      try {
        const qs =
          channelFilter && channelFilter !== "all"
            ? `?channelId=${encodeURIComponent(channelFilter)}`
            : "?channelId=all";
        const res = await fetch(`/api/overview${qs}`, { cache: "no-store" });
        const json = (await res.json().catch(() => null)) as OverviewPayload | null;
        if (!res.ok || !json) {
          setLoadError(json?.error || `Failed to load overview metrics (HTTP ${res.status}).`);
          return;
        }
        setData(json);
      } catch {
        setLoadError("Network error while loading Overview metrics.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [channelFilter],
  );

  useEffect(() => {
    void loadOverview(false);
  }, [loadOverview]);

  const sortedVideos = useMemo(() => {
    const list = [...(data?.videos ?? [])];
    if (sortMode === "likes") {
      return list.sort((a, b) => b.likeCount - a.likeCount || b.viewCount - a.viewCount);
    }
    if (sortMode === "newest") {
      return list.sort(
        (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
      );
    }
    return list.sort((a, b) => b.viewCount - a.viewCount || b.likeCount - a.likeCount);
  }, [data?.videos, sortMode]);

  const viewsBarData = useMemo(() => {
    return [...(data?.videos ?? [])]
      .sort((a, b) => b.viewCount - a.viewCount)
      .slice(0, 8)
      .map((v, idx) => ({
        rank: `#${idx + 1}`,
        label: truncateLabel(v.title, 16),
        fullTitle: v.title,
        views: v.viewCount,
        likes: v.likeCount,
      }));
  }, [data?.videos]);

  const nonZeroBreakdown = useMemo(
    () => (data?.statusBreakdown ?? []).filter((d) => d.value > 0),
    [data?.statusBreakdown],
  );

  const scheduledItems = useMemo(() => data?.scheduledItems ?? [], [data?.scheduledItems]);
  const ytChannels = useMemo(() => data?.youtubeChannels ?? [], [data?.youtubeChannels]);

  const kpis = useMemo(
    () => ({
      libraryTotal: Number(data?.kpis?.libraryTotal ?? 0),
      totalYouTubeViews: Number(data?.kpis?.totalYouTubeViews ?? 0),
      totalSubscribers: Number(data?.kpis?.totalSubscribers ?? 0),
      totalLikes: Number(data?.kpis?.totalLikes ?? 0),
      totalComments: Number(data?.kpis?.totalComments ?? 0),
      totalFacebookViews: Number(data?.kpis?.totalFacebookViews ?? 0),
      totalFacebookFollowers: Number(data?.kpis?.totalFacebookFollowers ?? 0),
      published: Number(data?.kpis?.published ?? 0),
      scheduled: Number(data?.kpis?.scheduled ?? 0),
      pending: Number(data?.kpis?.pending ?? 0),
      deleted: Number(data?.kpis?.deleted ?? 0),
    }),
    [data?.kpis],
  );

  const getOverviewExportData = useCallback(
    () => ({
      syncedAt: data?.syncedAt || null,
      channelFilter,
      kpis,
      statusBreakdown: data?.statusBreakdown ?? [],
      platforms: data?.platforms ?? null,
      youtubeChannels: ytChannels,
      scheduledItems,
      topVideos: sortedVideos.map((v, idx) => ({
        rank: idx + 1,
        id: v.id,
        title: v.title,
        channel: v.channelTitle || null,
        format: v.isShort ? "Short" : "Video",
        privacyStatus: v.privacyStatus,
        views: v.viewCount,
        likes: v.likeCount,
        comments: v.commentCount,
        engagementRatePct: v.engagementRate,
        publishedAt: v.publishedAt,
      })),
    }),
    [data?.syncedAt, data?.statusBreakdown, data?.platforms, channelFilter, kpis, ytChannels, scheduledItems, sortedVideos],
  );

  const formatOverviewTxt = useCallback(() => {
    const lines = [
      "AGENT STUDIO — OVERVIEW REPORT",
      `Generated: ${new Date().toISOString()}`,
      `Channel Scope: ${channelFilter}`,
      "",
      "KEY METRICS:",
      `  Library Videos: ${kpis.libraryTotal}`,
      `  YouTube Views: ${kpis.totalYouTubeViews.toLocaleString()} | Subscribers: ${kpis.totalSubscribers.toLocaleString()}`,
      `  YouTube Likes: ${kpis.totalLikes.toLocaleString()} | Comments: ${kpis.totalComments.toLocaleString()}`,
      `  Published / Scheduled / Pending / Deleted: ${kpis.published} / ${kpis.scheduled} / ${kpis.pending} / ${kpis.deleted}`,
      "",
      `SCHEDULED ITEMS (${scheduledItems.length}):`,
      ...(scheduledItems.length > 0
        ? scheduledItems.map(
            (s) =>
              `  - [${s.platform.toUpperCase()}] ${s.title} (${s.channelName}) · ${s.scheduledFor || "Queued"}`,
          )
        : ["  - None"]),
      "",
      `RANKED VIDEOS (${sortedVideos.length}):`,
      ...sortedVideos.map(
        (v, idx) =>
          `  #${idx + 1} ${v.title} | Views: ${v.viewCount.toLocaleString()} | Likes: ${v.likeCount.toLocaleString()} | Comments: ${v.commentCount.toLocaleString()} | Eng: ${v.engagementRate}%`,
      ),
    ];
    return lines.join("\n");
  }, [channelFilter, kpis, scheduledItems, sortedVideos]);

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Studio Overview
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Live MongoDB Media Library metrics, scheduled queue &amp; multi-channel YouTube performance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <TabDataActions
            tabKey="overview"
            tabLabel="Overview"
            getExportData={getOverviewExportData}
            formatTxtReport={formatOverviewTxt}
            disabled={loading}
          />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadOverview(true)}
            disabled={refreshing}
          >
            <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
            <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
          </Button>
          <Link href="/dashboard/library">
            <Button variant="secondary" size="sm">
              <Film className="h-4 w-4" />
              <span>Media Library</span>
            </Button>
          </Link>
          <Link href="/dashboard/youtube">
            <Button size="sm">
              <CloudUpload className="h-4 w-4" />
              <span>Upload Video</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Platform Connection Strip + Optional Channel Scope Selector */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/youtube"
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs transition-colors hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900/70 dark:hover:border-zinc-700"
          >
            <Tv2 className="h-4 w-4 text-red-500" />
            <span className="font-medium text-zinc-900 dark:text-zinc-100">YouTube:</span>
            {data?.platforms.youtube.connected ? (
              <Badge variant="success">
                <CheckCircle2 className="h-3 w-3" />
                <span>{data.platforms.youtube.accountName || "Connected"}</span>
              </Badge>
            ) : (
              <Badge variant="neutral">Not Connected</Badge>
            )}
          </Link>

          <Link
            href="/dashboard/tiktok"
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs transition-colors hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900/70 dark:hover:border-zinc-700"
          >
            <PlaySquare className="h-4 w-4 text-zinc-900 dark:text-zinc-100" />
            <span className="font-medium text-zinc-900 dark:text-zinc-100">TikTok:</span>
            {data?.platforms.tiktok.connected ? (
              <Badge variant="success">{data.platforms.tiktok.accountName || "Connected"}</Badge>
            ) : (
              <Badge variant="neutral">Not Connected</Badge>
            )}
          </Link>

          <Link
            href="/dashboard/facebook"
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs transition-colors hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900/70 dark:hover:border-zinc-700"
          >
            <Share2 className="h-4 w-4 text-blue-500" />
            <span className="font-medium text-zinc-900 dark:text-zinc-100">Facebook:</span>
            {data?.platforms.facebook.connected ? (
              <Badge variant="success">{data.platforms.facebook.accountName || "Connected"}</Badge>
            ) : (
              <Badge variant="neutral">Not Connected</Badge>
            )}
          </Link>
        </div>

        {ytChannels.length > 1 ? (
          <select
            aria-label="Filter Overview by YouTube channel"
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="h-8 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
          >
            <option value="all">All YouTube Channels ({ytChannels.length})</option>
            {ytChannels.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.accountName} ({ch.viewCount.toLocaleString()} views)
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {loadError ? (
        <div className="flex items-start justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={() => void loadOverview(true)}>
            Retry
          </Button>
        </div>
      ) : null}

      {data?.youtubeError ? (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>YouTube sync note: {data.youtubeError}</span>
        </div>
      ) : null}

      {/* Top 4 Real KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Library Videos
              </span>
              <Film className="h-4 w-4 shrink-0 text-zinc-400" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              {loading ? "—" : kpis.libraryTotal.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              Cloudinary &amp; MongoDB
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                YouTube Views
              </span>
              <Eye className="h-4 w-4 shrink-0 text-zinc-400" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              {loading ? "—" : kpis.totalYouTubeViews.toLocaleString()}
            </p>
            <p className="mt-1 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
              {data?.platforms.youtube.connected
                ? `${kpis.totalLikes.toLocaleString()} likes · ${kpis.totalComments.toLocaleString()} comments`
                : "Connect YouTube to sync"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Subscribers
              </span>
              <Users className="h-4 w-4 shrink-0 text-zinc-400" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              {loading ? "—" : kpis.totalSubscribers.toLocaleString()}
            </p>
            <p className="mt-1 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
              {data?.platforms.youtube.connected
                ? `${data.videos.length} live videos synced`
                : "Channel not connected"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Pub / Sched / Pend
              </span>
              <Clock className="h-4 w-4 shrink-0 text-zinc-400" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              {loading ? "—" : `${kpis.published} / ${kpis.scheduled} / ${kpis.pending}`}
            </p>
            <p className="mt-1 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
              {kpis.deleted > 0 ? `${kpis.deleted} deleted` : "Publishing breakdown"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Visual Analytics Charts (Recharts) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Bar Chart: Views per Video */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-zinc-500" />
                <CardTitle>Views per Video (Top Uploads)</CardTitle>
              </div>
              <CardDescription>Live YouTube view count across your top uploaded videos</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex h-60 items-center justify-center gap-2 text-xs text-zinc-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading chart data...</span>
              </div>
            ) : viewsBarData.length === 0 ? (
              <div className="flex h-60 flex-col items-center justify-center rounded-lg border border-dashed border-zinc-200 px-4 text-center dark:border-zinc-800">
                <BarChart3 className="h-5 w-5 text-zinc-400" />
                <p className="mt-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  No YouTube video views yet
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                  Publish your first Short or video to visualize per-video performance.
                </p>
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={viewsBarData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.18)" vertical={false} />
                    <XAxis
                      dataKey="rank"
                      tick={{ fontSize: 11, fill: "#71717a" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: "#71717a" }}
                      axisLine={false}
                      tickLine={false}
                      allowDecimals={false}
                    />
                    <Tooltip
                      cursor={{ fill: "rgba(113,113,122,0.08)" }}
                      contentStyle={{
                        backgroundColor: "#09090b",
                        border: "1px solid #27272a",
                        borderRadius: "8px",
                        fontSize: "12px",
                        color: "#f4f4f5",
                      }}
                      formatter={(val) => [Number(val ?? 0).toLocaleString(), "Views"]}
                      labelFormatter={(_label, payload) =>
                        String(payload?.[0]?.payload?.fullTitle || "")
                      }
                    />
                    <Bar dataKey="views" radius={[6, 6, 0, 0]} maxBarSize={44} fill="#10b981" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Donut Chart: Library & Publishing Status Breakdown */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <PieChartIcon className="h-4 w-4 text-zinc-500" />
              <CardTitle>Publishing Breakdown</CardTitle>
            </div>
            <CardDescription>Media Library status distribution</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex h-60 items-center justify-center gap-2 text-xs text-zinc-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading...</span>
              </div>
            ) : nonZeroBreakdown.length === 0 ? (
              <div className="flex h-60 flex-col items-center justify-center rounded-lg border border-dashed border-zinc-200 px-4 text-center dark:border-zinc-800">
                <PieChartIcon className="h-5 w-5 text-zinc-400" />
                <p className="mt-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  No library videos yet
                </p>
                <Link href="/dashboard/library" className="mt-3">
                  <Button variant="secondary" size="sm">
                    Go to Media Library
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="flex flex-col items-center">
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={nonZeroBreakdown}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={48}
                        outerRadius={72}
                        paddingAngle={3}
                        stroke="none"
                      >
                        {nonZeroBreakdown.map((entry) => (
                          <Cell
                            key={entry.key}
                            fill={STATUS_COLORS[entry.key] || "#71717a"}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#09090b",
                          border: "1px solid #27272a",
                          borderRadius: "8px",
                          fontSize: "12px",
                          color: "#f4f4f5",
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="mt-2 grid w-full grid-cols-2 gap-2 text-xs">
                  {(data?.statusBreakdown ?? []).map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between rounded-md border border-zinc-100 px-2.5 py-1.5 dark:border-zinc-800"
                    >
                      <span className="inline-flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: STATUS_COLORS[item.key] || "#71717a" }}
                        />
                        <span className="truncate">{item.name}</span>
                      </span>
                      <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                        {item.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Scheduled Posts & Publishing Queue (Visible on Both Desktop & Mobile) */}
      {scheduledItems.length > 0 ? (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-sky-500" />
                <CardTitle>Scheduled Posts &amp; Queue ({scheduledItems.length})</CardTitle>
              </div>
              <Badge variant="info">Live Schedule</Badge>
            </div>
            <CardDescription>
              Upcoming scheduled releases across YouTube, Facebook, and TikTok.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {scheduledItems.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-2 rounded-lg border border-zinc-200/80 p-3 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800/80"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    {item.title}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                    <Badge variant="info" className="uppercase">
                      {item.platform}
                    </Badge>
                    <span>{item.channelName}</span>
                    <span>·</span>
                    <span>{formatShortDate(item.scheduledFor)}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="neutral" className="capitalize">
                    {item.status.replace("_", " ")}
                  </Badge>
                  {item.url ? (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                    >
                      <span>Open</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : null}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* Top Performing / Ranked Videos (100% Desktop & Mobile Parity) */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Top Performing Videos (Ranked)</CardTitle>
            <CardDescription>
              Real YouTube rankings with views, likes, comments, and engagement rate.
            </CardDescription>
          </div>

          <div className="inline-flex self-start rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 sm:self-auto dark:border-zinc-800 dark:bg-zinc-950">
            {(
              [
                { id: "views", label: "Most Viewed" },
                { id: "likes", label: "Most Liked" },
                { id: "newest", label: "Newest" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSortMode(opt.id)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                  sortMode === opt.id
                    ? "bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50"
                    : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-zinc-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading ranked YouTube videos...</span>
            </div>
          ) : sortedVideos.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={<Tv2 className="h-5 w-5" />}
                title="No uploaded YouTube videos to rank yet"
                description="Once you publish videos or Shorts from your Media Library or YouTube tab, live rankings and engagement metrics will appear here."
                action={
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Link href="/dashboard/library">
                      <Button variant="secondary" size="sm">
                        <Film className="h-4 w-4" />
                        <span>Go to Media Library</span>
                      </Button>
                    </Link>
                    <Link href="/dashboard/youtube">
                      <Button size="sm">
                        <CloudUpload className="h-4 w-4" />
                        <span>Upload Video</span>
                        <ArrowUpRight className="h-4 w-4" />
                      </Button>
                    </Link>
                  </div>
                }
              />
            </div>
          ) : (
            <>
              {/* Mobile Responsive Cards (Zero Hidden Metrics) */}
              <div className="divide-y divide-zinc-100 md:hidden dark:divide-zinc-800/80">
                {sortedVideos.map((v, idx) => {
                  const rtl = isRtlText(v.title);
                  return (
                    <div key={v.id} className="space-y-2.5 p-3.5">
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 inline-flex h-6 w-7 shrink-0 items-center justify-center rounded bg-zinc-100 font-mono text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                          #{idx + 1}
                        </span>
                        <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded border border-zinc-200 bg-zinc-900 dark:border-zinc-800">
                          {v.thumbnailUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={v.thumbnailUrl}
                              alt={v.title}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-zinc-500">
                              <Film className="h-4 w-4" />
                            </div>
                          )}
                          <span className="absolute right-1 bottom-0.5 rounded bg-black/80 px-1 text-[9px] text-white">
                            {formatDuration(v.durationSec)}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p
                            dir={rtl ? "rtl" : "ltr"}
                            className={cn(
                              "line-clamp-2 text-sm font-medium leading-snug text-zinc-900 dark:text-zinc-100",
                              rtl && "font-urdu text-right",
                            )}
                          >
                            {v.title}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <Badge variant="neutral">{v.isShort ? "Short" : "Video"}</Badge>
                            <Badge
                              variant={
                                v.privacyStatus === "public"
                                  ? "success"
                                  : v.privacyStatus === "unlisted"
                                    ? "warning"
                                    : "neutral"
                              }
                              className="capitalize"
                            >
                              {v.privacyStatus}
                            </Badge>
                            {v.channelTitle ? (
                              <span className="truncate text-[11px] text-zinc-500">
                                {v.channelTitle}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-zinc-50/80 px-2.5 py-2 text-xs dark:bg-zinc-900/60">
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="inline-flex items-center gap-1 font-semibold text-zinc-900 dark:text-zinc-100">
                            <Eye className="h-3.5 w-3.5 text-zinc-400" />
                            {v.viewCount.toLocaleString()}
                          </span>
                          <span className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300">
                            <ThumbsUp className="h-3.5 w-3.5 text-zinc-400" />
                            {v.likeCount.toLocaleString()}
                          </span>
                          <span className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300">
                            <MessageSquare className="h-3.5 w-3.5 text-zinc-400" />
                            {v.commentCount.toLocaleString()}
                          </span>
                          <Badge variant={v.engagementRate >= 5 ? "success" : "neutral"}>
                            {v.engagementRate.toFixed(1)}%
                          </Badge>
                        </div>

                        <div className="flex items-center gap-2 text-[11px] text-zinc-500">
                          <span>{formatShortDate(v.publishedAt)}</span>
                          <a
                            href={v.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-zinc-700 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-zinc-100"
                          >
                            <span>Open</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Full Table */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-14">Rank</TableHead>
                      <TableHead>Video</TableHead>
                      <TableHead>Views</TableHead>
                      <TableHead>Likes</TableHead>
                      <TableHead>Comments</TableHead>
                      <TableHead>Engagement</TableHead>
                      <TableHead>Published</TableHead>
                      <TableHead className="text-right">Link</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sortedVideos.map((v, idx) => {
                      const rtl = isRtlText(v.title);
                      return (
                        <TableRow key={v.id}>
                          <TableCell className="font-semibold text-zinc-900 dark:text-zinc-100">
                            #{idx + 1}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-3">
                              <div className="relative h-10 w-16 shrink-0 overflow-hidden rounded border border-zinc-200 bg-zinc-900 dark:border-zinc-800">
                                {v.thumbnailUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={v.thumbnailUrl}
                                    alt={v.title}
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center text-zinc-500">
                                    <Film className="h-4 w-4" />
                                  </div>
                                )}
                                <span className="absolute right-1 bottom-0.5 rounded bg-black/80 px-1 text-[9px] text-white">
                                  {formatDuration(v.durationSec)}
                                </span>
                              </div>
                              <div className="min-w-0">
                                <p
                                  dir={rtl ? "rtl" : "ltr"}
                                  className={cn(
                                    "max-w-xs truncate text-sm font-medium text-zinc-900 dark:text-zinc-100",
                                    rtl && "font-urdu text-right",
                                  )}
                                >
                                  {v.title}
                                </p>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                  <Badge variant="neutral">{v.isShort ? "Short" : "Video"}</Badge>
                                  <Badge
                                    variant={
                                      v.privacyStatus === "public"
                                        ? "success"
                                        : v.privacyStatus === "unlisted"
                                          ? "warning"
                                          : "neutral"
                                    }
                                    className="capitalize"
                                  >
                                    {v.privacyStatus}
                                  </Badge>
                                  {v.channelTitle ? (
                                    <span className="text-[11px] text-zinc-500">
                                      {v.channelTitle}
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                            <span className="inline-flex items-center gap-1">
                              <Eye className="h-3.5 w-3.5 text-zinc-400" />
                              {v.viewCount.toLocaleString()}
                            </span>
                          </TableCell>
                          <TableCell className="text-xs">
                            <span className="inline-flex items-center gap-1">
                              <ThumbsUp className="h-3.5 w-3.5 text-zinc-400" />
                              {v.likeCount.toLocaleString()}
                            </span>
                          </TableCell>
                          <TableCell className="text-xs">
                            <span className="inline-flex items-center gap-1">
                              <MessageSquare className="h-3.5 w-3.5 text-zinc-400" />
                              {v.commentCount.toLocaleString()}
                            </span>
                          </TableCell>
                          <TableCell>
                            <Badge variant={v.engagementRate >= 5 ? "success" : "neutral"}>
                              {v.engagementRate.toFixed(1)}%
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-zinc-500">
                            {formatShortDate(v.publishedAt)}
                          </TableCell>
                          <TableCell className="text-right">
                            <a
                              href={v.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                            >
                              <span>Open</span>
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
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
  );
}
