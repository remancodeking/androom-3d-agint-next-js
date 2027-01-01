"use client";

import {
  AlertCircle,
  ArrowUpRight,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CloudUpload,
  ExternalLink,
  Eye,
  Film,
  LayoutGrid,
  Link2,
  Loader2,
  MessageSquare,
  PieChart as PieChartIcon,
  PlaySquare,
  RefreshCw,
  Search,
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
} from "@/components/ui";
import { cn, formatDuration, formatShortDate, isRtlText } from "@/lib/utils";

type SortMode = "views" | "likes" | "newest";
type OverviewSubTab = "summary" | "all" | "youtube" | "facebook" | "pending";

interface RankedVideo {
  id: string;
  platform?: "youtube" | "facebook";
  pageId?: string;
  title: string;
  thumbnailUrl: string;
  publishedAt: string;
  durationSec: number;
  isShort: boolean;
  privacyStatus: string;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  shareCount?: number;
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

interface PostUploadChecklistItem {
  assetId: string;
  title: string;
  mode: "short" | "video";
  channelName: string;
  youtubeVideoId: string;
  studioUrl: string;
  relatedVideoTitle: string;
  playlistTitle: string;
  infoCards: Array<{ type: string; label: string; timestamp: string }>;
  endScreenNotes: string;
  completed: boolean;
  updatedAt: string;
}

interface OverviewYouTubeChannel {
  id: string;
  accountName: string;
  handle: string;
  subscriberCount: number;
  viewCount: number;
  videoCount: number;
}

interface OverviewFacebookPage {
  id: string;
  pageId: string;
  accountName: string;
  handle: string;
  followersCount: number;
  viewCount: number;
  videoCount: number;
}

interface OverviewPayload {
  ok?: boolean;
  syncedAt: string;
  activeChannelId?: string;
  youtubeChannels?: OverviewYouTubeChannel[];
  facebookPages?: OverviewFacebookPage[];
  kpis: {
    libraryTotal: number;
    totalYouTubeViews: number;
    totalSubscribers: number;
    totalLikes?: number;
    totalComments?: number;
    totalFacebookViews?: number;
    totalFacebookFollowers?: number;
    totalFacebookLikes?: number;
    totalFacebookComments?: number;
    totalFacebookShares?: number;
    combinedViews?: number;
    combinedVideos?: number;
    published: number;
    scheduled: number;
    pending: number;
    deleted: number;
    pendingChecklists?: number;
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
  facebookVideos?: RankedVideo[];
  allVideos?: RankedVideo[];
  scheduledItems?: OverviewScheduledEntry[];
  checklists?: PostUploadChecklistItem[];
  youtubeError?: string | null;
  facebookError?: string | null;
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
  const [subTab, setSubTab] = useState<OverviewSubTab>("summary");
  const [sortMode, setSortMode] = useState<SortMode>("views");
  const [videoSearch, setVideoSearch] = useState("");
  const [commentsTarget, setCommentsTarget] = useState<CommentViewerTarget | null>(null);
  const [togglingChecklistId, setTogglingChecklistId] = useState<string | null>(null);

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

  const ytVideos = useMemo(
    () => (data?.videos ?? []).map((v) => ({ ...v, platform: "youtube" as const })),
    [data?.videos],
  );
  const fbVideos = useMemo(
    () => (data?.facebookVideos ?? []).map((v) => ({ ...v, platform: "facebook" as const })),
    [data?.facebookVideos],
  );
  const allVideos = useMemo(() => {
    if (data?.allVideos && data.allVideos.length > 0) return data.allVideos;
    return [...ytVideos, ...fbVideos];
  }, [data?.allVideos, ytVideos, fbVideos]);

  const sortAndFilter = useCallback(
    (rows: RankedVideo[]) => {
      const q = videoSearch.trim().toLowerCase();
      const filtered = q
        ? rows.filter(
            (v) =>
              v.title.toLowerCase().includes(q) ||
              (v.channelTitle || "").toLowerCase().includes(q),
          )
        : [...rows];

      if (sortMode === "likes") {
        return filtered.sort((a, b) => b.likeCount - a.likeCount || b.viewCount - a.viewCount);
      }
      if (sortMode === "newest") {
        return filtered.sort(
          (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
        );
      }
      return filtered.sort((a, b) => b.viewCount - a.viewCount || b.likeCount - a.likeCount);
    },
    [sortMode, videoSearch],
  );

  const sortedAllVideos = useMemo(() => sortAndFilter(allVideos), [allVideos, sortAndFilter]);
  const sortedYtVideos = useMemo(() => sortAndFilter(ytVideos), [ytVideos, sortAndFilter]);
  const sortedFbVideos = useMemo(() => sortAndFilter(fbVideos), [fbVideos, sortAndFilter]);

  const viewsBarData = useMemo(() => {
    return [...allVideos]
      .sort((a, b) => b.viewCount - a.viewCount)
      .slice(0, 8)
      .map((v, idx) => ({
        rank: `#${idx + 1}`,
        label: truncateLabel(v.title, 16),
        fullTitle: `${v.platform === "facebook" ? "[FB] " : "[YT] "}${v.title}`,
        views: v.viewCount,
        likes: v.likeCount,
        platform: v.platform || "youtube",
      }));
  }, [allVideos]);

  const nonZeroBreakdown = useMemo(
    () => (data?.statusBreakdown ?? []).filter((d) => d.value > 0),
    [data?.statusBreakdown],
  );

  const scheduledItems = useMemo(() => data?.scheduledItems ?? [], [data?.scheduledItems]);
  const checklists = useMemo(() => data?.checklists ?? [], [data?.checklists]);
  const pendingChecklistsCount = useMemo(
    () => checklists.filter((c) => !c.completed).length,
    [checklists],
  );
  const ytChannels = useMemo(() => data?.youtubeChannels ?? [], [data?.youtubeChannels]);
  const fbPages = useMemo(() => data?.facebookPages ?? [], [data?.facebookPages]);

  const kpis = useMemo(
    () => ({
      libraryTotal: Number(data?.kpis?.libraryTotal ?? 0),
      totalYouTubeViews: Number(data?.kpis?.totalYouTubeViews ?? 0),
      totalSubscribers: Number(data?.kpis?.totalSubscribers ?? 0),
      totalLikes: Number(data?.kpis?.totalLikes ?? 0),
      totalComments: Number(data?.kpis?.totalComments ?? 0),
      totalFacebookViews: Number(data?.kpis?.totalFacebookViews ?? 0),
      totalFacebookFollowers: Number(data?.kpis?.totalFacebookFollowers ?? 0),
      totalFacebookLikes: Number(data?.kpis?.totalFacebookLikes ?? 0),
      totalFacebookComments: Number(data?.kpis?.totalFacebookComments ?? 0),
      totalFacebookShares: Number(data?.kpis?.totalFacebookShares ?? 0),
      combinedViews:
        Number(data?.kpis?.combinedViews ?? 0) ||
        Number(data?.kpis?.totalYouTubeViews ?? 0) + Number(data?.kpis?.totalFacebookViews ?? 0),
      combinedVideos: Number(data?.kpis?.combinedVideos ?? allVideos.length),
      published: Number(data?.kpis?.published ?? 0),
      scheduled: Number(data?.kpis?.scheduled ?? 0),
      pending: Number(data?.kpis?.pending ?? 0),
      deleted: Number(data?.kpis?.deleted ?? 0),
    }),
    [data?.kpis, allVideos.length],
  );

  const handleToggleChecklist = async (assetId: string, nextCompleted: boolean) => {
    setTogglingChecklistId(assetId);
    try {
      const res = await fetch(`/api/media/${encodeURIComponent(assetId)}/checklist`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ completed: nextCompleted }),
      });
      if (res.ok) {
        setData((prev) =>
          prev
            ? {
                ...prev,
                checklists: (prev.checklists || []).map((c) =>
                  c.assetId === assetId ? { ...c, completed: nextCompleted } : c,
                ),
              }
            : prev,
        );
      }
    } finally {
      setTogglingChecklistId(null);
    }
  };

  const getOverviewExportData = useCallback(
    () => ({
      syncedAt: data?.syncedAt || null,
      activeSubTab: subTab,
      channelFilter,
      kpis,
      statusBreakdown: data?.statusBreakdown ?? [],
      platforms: data?.platforms ?? null,
      youtubeChannels: ytChannels,
      facebookPages: fbPages,
      scheduledItems,
      checklists,
      allVideos: sortedAllVideos.map((v, idx) => ({
        rank: idx + 1,
        platform: v.platform || "youtube",
        id: v.id,
        title: v.title,
        channel: v.channelTitle || null,
        format: v.isShort ? (v.platform === "facebook" ? "Reel" : "Short") : "Video",
        status: v.privacyStatus,
        views: v.viewCount,
        likes: v.likeCount,
        comments: v.commentCount,
        shares: v.shareCount ?? 0,
        engagementRatePct: v.engagementRate,
        publishedAt: v.publishedAt,
      })),
    }),
    [
      data?.syncedAt,
      data?.statusBreakdown,
      data?.platforms,
      subTab,
      channelFilter,
      kpis,
      ytChannels,
      fbPages,
      scheduledItems,
      checklists,
      sortedAllVideos,
    ],
  );

  const formatOverviewTxt = useCallback(() => {
    const lines = [
      "AGENT STUDIO — MULTI-PLATFORM OVERVIEW REPORT",
      `Generated: ${new Date().toISOString()}`,
      `Channel Scope: ${channelFilter}`,
      "",
      "COMBINED METRICS:",
      `  Combined Views (YT + FB): ${kpis.combinedViews.toLocaleString()} (${kpis.combinedVideos} live videos/Reels)`,
      `  YouTube: ${kpis.totalYouTubeViews.toLocaleString()} views | ${kpis.totalSubscribers.toLocaleString()} subscribers | ${ytVideos.length} videos`,
      `  Facebook: ${kpis.totalFacebookViews.toLocaleString()} views | ${kpis.totalFacebookFollowers.toLocaleString()} followers | ${fbVideos.length} videos/Reels | ${kpis.totalFacebookShares.toLocaleString()} shares`,
      `  Media Library (R2): ${kpis.libraryTotal} total (Published: ${kpis.published} | Scheduled: ${kpis.scheduled} | Pending: ${kpis.pending})`,
      `  Pending Post-Upload Studio Checklists: ${pendingChecklistsCount}`,
      "",
      `ALL VIDEOS & REELS (${sortedAllVideos.length}):`,
      ...sortedAllVideos.map(
        (v, idx) =>
          `  #${idx + 1} [${(v.platform || "youtube").toUpperCase()}] ${v.title} | Views: ${v.viewCount.toLocaleString()} | Likes: ${v.likeCount.toLocaleString()} | Comments: ${v.commentCount.toLocaleString()} | Eng: ${v.engagementRate}%`,
      ),
    ];
    return lines.join("\n");
  }, [channelFilter, kpis, ytVideos.length, fbVideos.length, pendingChecklistsCount, sortedAllVideos]);

  const renderVideoCollection = (
    rows: RankedVideo[],
    title: string,
    description: string,
    emptyTitle: string,
  ) => (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              placeholder="Search videos..."
              value={videoSearch}
              onChange={(e) => setVideoSearch(e.target.value)}
              className="h-8 w-44 rounded-lg border border-zinc-200 bg-white pr-2.5 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>
          <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-800 dark:bg-zinc-950">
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
        </div>
      </CardHeader>

      <CardContent className="p-0">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading live videos across platforms...</span>
          </div>
        ) : rows.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<Film className="h-5 w-5" />}
              title={emptyTitle}
              description="Publish videos from Media Library or sync your connected YouTube channels and Facebook Pages to see live metrics here."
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
            {/* Mobile Responsive Cards (100% Desktop Parity) */}
            <div className="divide-y divide-zinc-100 md:hidden dark:divide-zinc-800/80">
              {rows.map((v, idx) => {
                const rtl = isRtlText(v.title);
                const isFb = v.platform === "facebook";
                return (
                  <div key={`${v.platform || "yt"}-${v.id}`} className="space-y-2.5 p-3.5">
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
                            referrerPolicy="no-referrer"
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
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
                          <Badge variant={isFb ? "info" : "danger"}>
                            {isFb ? "Facebook" : "YouTube"}
                          </Badge>
                          <Badge variant="neutral">
                            {v.isShort ? (isFb ? "Reel" : "Short") : "Video"}
                          </Badge>
                          {v.channelTitle ? (
                            <span className="truncate">{v.channelTitle}</span>
                          ) : null}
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
                          <ThumbsUp className="h-3.5 w-3.5 text-zinc-400" />
                          {v.likeCount.toLocaleString()}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setCommentsTarget({
                              platform: isFb ? "facebook" : "youtube",
                              videoId: v.id,
                              pageId: v.pageId,
                              videoTitle: v.title,
                              videoUrl: v.url,
                              commentCount: v.commentCount,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono font-medium text-sky-600 hover:bg-sky-50 dark:text-sky-400 dark:hover:bg-sky-500/10 cursor-pointer"
                          title="View live comments"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          <span>{v.commentCount.toLocaleString()}</span>
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="neutral">{v.engagementRate}% eng</Badge>
                        <a
                          href={v.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-0.5 text-[11px] font-medium text-sky-600 hover:underline dark:text-sky-400"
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
                    <TableHead className="w-10">#</TableHead>
                    <TableHead>Video / Reel</TableHead>
                    <TableHead>Platform</TableHead>
                    <TableHead>Views</TableHead>
                    <TableHead>Likes</TableHead>
                    <TableHead>Comments</TableHead>
                    <TableHead>Engagement</TableHead>
                    <TableHead className="text-right">Published</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((v, idx) => {
                    const rtl = isRtlText(v.title);
                    const isFb = v.platform === "facebook";
                    return (
                      <TableRow key={`${v.platform || "yt"}-${v.id}`}>
                        <TableCell className="font-mono text-xs font-semibold text-zinc-500">
                          {idx + 1}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <div className="relative h-11 w-20 shrink-0 overflow-hidden rounded border border-zinc-200 bg-zinc-900 dark:border-zinc-800">
                              {v.thumbnailUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={v.thumbnailUrl}
                                  alt={v.title}
                                  referrerPolicy="no-referrer"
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
                              <a
                                href={v.url}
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
                              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                                <Badge variant="neutral">
                                  {v.isShort ? (isFb ? "Reel" : "Short") : "Video"}
                                </Badge>
                                {v.channelTitle ? (
                                  <span className="truncate">{v.channelTitle}</span>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={isFb ? "info" : "danger"}>
                            {isFb ? "Facebook" : "YouTube"}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs font-semibold">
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
                                platform: isFb ? "facebook" : "youtube",
                                videoId: v.id,
                                pageId: v.pageId,
                                videoTitle: v.title,
                                videoUrl: v.url,
                                commentCount: v.commentCount,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-sky-600 transition-colors hover:bg-sky-50 hover:text-sky-700 dark:text-sky-400 dark:hover:bg-sky-500/10 cursor-pointer"
                            title="View live comments & replies"
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                            <span>{v.commentCount.toLocaleString()}</span>
                          </button>
                        </TableCell>
                        <TableCell className="text-xs">
                          <Badge variant="neutral">{v.engagementRate}%</Badge>
                        </TableCell>
                        <TableCell className="text-right text-xs text-zinc-500">
                          <div className="inline-flex items-center gap-2">
                            <span>{formatShortDate(v.publishedAt)}</span>
                            <a
                              href={v.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
                              title="Open live video"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          </div>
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
  );

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Studio Overview
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Complete cross-platform view of all YouTube videos, Facebook Reels/Videos, R2 library &amp; Studio checklists.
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

      {/* Platform Connection Strip + Optional YouTube Channel Scope */}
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

      {/* Explicit Error / Sync Notice Banners (Zero Silent Failures) */}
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
          <span>YouTube sync notice: {data.youtubeError}</span>
        </div>
      ) : null}

      {data?.facebookError ? (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Facebook sync notice: {data.facebookError}</span>
        </div>
      ) : null}

      {/* Overview Multi-Sub-Tabs */}
      <Tabs<OverviewSubTab>
        value={subTab}
        onChange={setSubTab}
        options={[
          {
            value: "summary",
            label: "Summary / KPIs",
            icon: <LayoutGrid className="h-4 w-4" />,
          },
          {
            value: "all",
            label: "All Videos",
            icon: <Film className="h-4 w-4" />,
            count: allVideos.length,
          },
          {
            value: "youtube",
            label: "YouTube",
            icon: <Tv2 className="h-4 w-4" />,
            count: ytVideos.length,
          },
          {
            value: "facebook",
            label: "Facebook / Reels",
            icon: <Share2 className="h-4 w-4" />,
            count: fbVideos.length,
          },
          {
            value: "pending",
            label: "Pending / Checklist",
            icon: <ClipboardCheck className="h-4 w-4" />,
            count: scheduledItems.length + pendingChecklistsCount,
          },
        ]}
      />

      {/* SUB-TAB 1: Summary / KPIs */}
      {subTab === "summary" ? (
        <div className="space-y-5">
          {/* Cross-Platform KPI Grid */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Combined Views
                  </span>
                  <Eye className="h-4 w-4 shrink-0 text-emerald-500" />
                </div>
                <p className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                  {loading ? "—" : kpis.combinedViews.toLocaleString()}
                </p>
                <p className="mt-1 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                  {kpis.combinedVideos} live videos &amp; Reels
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    YouTube Views
                  </span>
                  <Tv2 className="h-4 w-4 shrink-0 text-red-500" />
                </div>
                <p className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                  {loading ? "—" : kpis.totalYouTubeViews.toLocaleString()}
                </p>
                <p className="mt-1 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                  {kpis.totalSubscribers.toLocaleString()} subs · {ytVideos.length} videos
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Facebook Views
                  </span>
                  <Share2 className="h-4 w-4 shrink-0 text-blue-500" />
                </div>
                <p className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                  {loading ? "—" : kpis.totalFacebookViews.toLocaleString()}
                </p>
                <p className="mt-1 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                  {kpis.totalFacebookFollowers.toLocaleString()} followers · {fbVideos.length} items
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Library (R2)
                  </span>
                  <Film className="h-4 w-4 shrink-0 text-zinc-400" />
                </div>
                <p className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                  {loading ? "—" : kpis.libraryTotal.toLocaleString()}
                </p>
                <p className="mt-1 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                  {kpis.published} pub · {kpis.pending} pending
                </p>
              </CardContent>
            </Card>

            <Card className="col-span-2 lg:col-span-1">
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Studio Checklists
                  </span>
                  <ClipboardCheck className="h-4 w-4 shrink-0 text-sky-500" />
                </div>
                <p className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                  {loading ? "—" : pendingChecklistsCount}
                </p>
                <p className="mt-1 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                  {scheduledItems.length} scheduled posts
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Visual Analytics Charts (Cross-Platform Top Uploads + Publishing Breakdown) */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-zinc-500" />
                  <CardTitle>Top Videos &amp; Reels (YouTube + Facebook)</CardTitle>
                </div>
                <CardDescription>
                  Live view counts across your highest-performing cross-platform uploads
                </CardDescription>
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
                      No cross-platform video views yet
                    </p>
                  </div>
                ) : (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={viewsBarData}
                        margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="rgba(113,113,122,0.18)"
                          vertical={false}
                        />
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
                        <Bar dataKey="views" radius={[6, 6, 0, 0]} maxBarSize={44}>
                          {viewsBarData.map((entry, idx) => (
                            <Cell
                              key={`${entry.rank}-${idx}`}
                              fill={entry.platform === "facebook" ? "#3b82f6" : "#10b981"}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>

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

          {/* Quick Preview of Top Combined Videos */}
          {renderVideoCollection(
            sortedAllVideos.slice(0, 10),
            "Top Performing Content (YouTube + Facebook)",
            `Showing top ${Math.min(10, sortedAllVideos.length)} of ${allVideos.length} live videos & Reels. Switch to "All Videos" tab for the complete list.`,
            "No live YouTube or Facebook videos synced yet",
          )}
        </div>
      ) : null}

      {/* SUB-TAB 2: All Videos (Complete Un-truncated YT + FB) */}
      {subTab === "all"
        ? renderVideoCollection(
            sortedAllVideos,
            `All Live Videos & Reels (${sortedAllVideos.length})`,
            "Complete un-truncated feed across all connected YouTube channels and Facebook Pages. Click any comment count to inspect live comments.",
            "No videos found across YouTube or Facebook",
          )
        : null}

      {/* SUB-TAB 3: YouTube */}
      {subTab === "youtube"
        ? renderVideoCollection(
            sortedYtVideos,
            `YouTube Videos & Shorts (${sortedYtVideos.length})`,
            `${kpis.totalYouTubeViews.toLocaleString()} views · ${kpis.totalSubscribers.toLocaleString()} subscribers across ${ytChannels.length} connected channel(s).`,
            "No uploaded YouTube videos found",
          )
        : null}

      {/* SUB-TAB 4: Facebook / Reels */}
      {subTab === "facebook" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Card>
              <CardContent className="p-3.5">
                <p className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500">
                  <Users className="h-3.5 w-3.5 text-blue-500" />
                  <span>Page Followers</span>
                </p>
                <p className="mt-1 text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                  {kpis.totalFacebookFollowers.toLocaleString()}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5">
                <p className="text-[11px] font-medium text-zinc-500">Facebook Video Views</p>
                <p className="mt-1 text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                  {kpis.totalFacebookViews.toLocaleString()}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5">
                <p className="text-[11px] font-medium text-zinc-500">Likes &amp; Comments</p>
                <p className="mt-1 text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                  {kpis.totalFacebookLikes.toLocaleString()} /{" "}
                  {kpis.totalFacebookComments.toLocaleString()}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5">
                <p className="text-[11px] font-medium text-zinc-500">Shares</p>
                <p className="mt-1 text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                  {kpis.totalFacebookShares.toLocaleString()}
                </p>
              </CardContent>
            </Card>
          </div>

          {renderVideoCollection(
            sortedFbVideos,
            `Facebook Reels & Videos (${sortedFbVideos.length})`,
            "Complete live Facebook Page Reels and Videos. Click any comment count to view live comments.",
            "No Facebook Reels or Videos synced yet",
          )}
        </div>
      ) : null}

      {/* SUB-TAB 5: Pending / Post-Upload Studio Checklists & Scheduled Posts */}
      {subTab === "pending" ? (
        <div className="space-y-4">
          {/* Post-Upload YouTube Studio Action Checklists */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ClipboardCheck className="h-4 w-4 text-sky-500" />
                  <CardTitle>
                    Post-Upload YouTube Studio Checklists ({checklists.length})
                  </CardTitle>
                </div>
                <Badge variant={pendingChecklistsCount > 0 ? "warning" : "success"}>
                  {pendingChecklistsCount} pending
                </Badge>
              </div>
              <CardDescription>
                Shorts Related Videos, Info Cards (&ldquo;i&rdquo; button), and End Screen plans
                saved during upload — open directly in YouTube Studio to apply in seconds.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {checklists.length === 0 ? (
                <EmptyState
                  icon={<ClipboardCheck className="h-5 w-5" />}
                  title="No post-upload Studio checklists"
                  description="When you plan a Shorts Related Video, Info Cards, or End Screen while uploading from Media Library, it appears here with a 1-click YouTube Studio link."
                />
              ) : (
                checklists.map((item) => {
                  const busy = togglingChecklistId === item.assetId;
                  return (
                    <div
                      key={item.assetId}
                      className={cn(
                        "rounded-xl border p-3.5 transition-colors",
                        item.completed
                          ? "border-zinc-200/60 bg-zinc-50/50 opacity-75 dark:border-zinc-800/60 dark:bg-zinc-900/30"
                          : "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950/60",
                      )}
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="flex items-start gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={item.completed}
                            disabled={busy}
                            onChange={(e) =>
                              void handleToggleChecklist(item.assetId, e.target.checked)
                            }
                            aria-label={`Mark ${item.title} checklist completed`}
                            className="mt-1 h-4 w-4 shrink-0 accent-emerald-600 cursor-pointer"
                          />
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p
                                className={cn(
                                  "text-sm font-semibold text-zinc-900 dark:text-zinc-100",
                                  item.completed && "line-through text-zinc-500",
                                )}
                              >
                                {item.title}
                              </p>
                              <Badge variant={item.mode === "short" ? "info" : "neutral"}>
                                {item.mode === "short" ? "Short" : "Long Video"}
                              </Badge>
                              <Badge variant={item.completed ? "success" : "warning"}>
                                {item.completed ? "Done" : "Pending Studio Action"}
                              </Badge>
                            </div>

                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Channel: <strong>{item.channelName}</strong> · Updated{" "}
                              {formatShortDate(item.updatedAt)}
                            </p>

                            <div className="space-y-1 text-xs text-zinc-700 dark:text-zinc-300">
                              {item.relatedVideoTitle ? (
                                <p className="flex items-center gap-1.5">
                                  <Link2 className="h-3.5 w-3.5 shrink-0 text-sky-500" />
                                  <span>
                                    Related Video: <strong>{item.relatedVideoTitle}</strong>
                                  </span>
                                </p>
                              ) : null}
                              {item.playlistTitle ? (
                                <p className="text-emerald-700 dark:text-emerald-400">
                                  ✓ Playlist assigned via API: <strong>{item.playlistTitle}</strong>
                                </p>
                              ) : null}
                              {item.infoCards.length > 0 ? (
                                <div>
                                  <p className="font-medium">
                                    Info Cards ({item.infoCards.length}):
                                  </p>
                                  <ul className="mt-0.5 space-y-0.5 pl-4 text-[11px] text-zinc-600 dark:text-zinc-400">
                                    {item.infoCards.map((c, idx) => (
                                      <li key={idx}>
                                        <code>{c.timestamp || "00:00"}</code> [{c.type}] — {c.label}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              ) : null}
                              {item.endScreenNotes ? (
                                <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                                  <strong>End Screen:</strong> {item.endScreenNotes}
                                </p>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <a href={item.studioUrl} target="_blank" rel="noreferrer">
                            <Button size="sm" variant="secondary">
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>Open in YouTube Studio</span>
                            </Button>
                          </a>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          {/* Scheduled Posts Queue */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-sky-500" />
                  <CardTitle>Scheduled Posts &amp; Queue ({scheduledItems.length})</CardTitle>
                </div>
                <Badge variant="info">
                  <Clock className="h-3 w-3" />
                  <span>Live Schedule</span>
                </Badge>
              </div>
              <CardDescription>
                Upcoming scheduled releases across YouTube, Facebook, and TikTok.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {scheduledItems.length === 0 ? (
                <EmptyState
                  icon={<CalendarClock className="h-5 w-5" />}
                  title="No scheduled posts in queue"
                  description="Schedule videos from Media Library to see upcoming release dates here."
                />
              ) : (
                scheduledItems.map((item) => (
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
                ))
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Shared Interactive Comments Viewer Modal */}
      <CommentsViewerModal
        target={commentsTarget}
        onClose={() => setCommentsTarget(null)}
      />
    </div>
  );
}
