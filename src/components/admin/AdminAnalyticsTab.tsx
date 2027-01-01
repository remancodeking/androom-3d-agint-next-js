"use client";

import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  Film,
  Loader2,
  RefreshCw,
  Smartphone,
  TrendingUp,
  Tv2,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { VideoThumbnail } from "@/components/shared/VideoThumbnail";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { cn } from "@/lib/utils";

interface AdminOverviewData {
  kpis: {
    totalUsers: number;
    adminUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    totalChannels: number;
    totalPublicVideos: number;
    totalLongVideos: number;
    totalShorts: number;
    totalViews: number;
    totalLikes: number;
    totalComments: number;
    totalProfileVisitors: number;
    pendingSitemapApprovals: number;
    approvedInSitemap: number;
    rejectedSitemap: number;
  };
  dailyTrends: Array<{
    date: string;
    signups: number;
    uploads: number;
    visitors: number;
  }>;
  topChannels: Array<{
    id: string;
    handle: string;
    displayName: string;
    avatarUrl: string;
    ownerName: string;
    ownerEmail: string;
    subscribersCount: number;
    videoCount: number;
    totalViews: number;
  }>;
  topVideos: Array<{
    id: string;
    slug: string;
    title: string;
    videoType: "video" | "short";
    status: string;
    sitemapStatus: string;
    inSitemap: boolean;
    thumbnailUrl: string;
    videoUrl: string;
    viewsCount: number;
    likesCount: number;
    commentsCount: number;
    channelName: string;
    channelHandle: string;
    uploaderEmail: string;
  }>;
}

export function AdminAnalyticsTab({
  onJumpToApprovals,
}: {
  onJumpToApprovals?: () => void;
}) {
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/overview", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as AdminOverviewData;
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const k = data?.kpis;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
            Platform-Wide System Analytics
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Live database metrics across all users, channels, videos, Shorts, and sitemap queues.
          </p>
        </div>
        <Button variant="secondary" size="sm" disabled={loading} onClick={() => void loadOverview()}>
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          <span>Refresh</span>
        </Button>
      </div>

      {/* 8 Platform KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span>Total Users</span>
              <Users className="h-4 w-4 text-sky-500" />
            </div>
            <p className="mt-1.5 text-2xl font-semibold text-zinc-950 dark:text-zinc-50">
              {loading ? "—" : (k?.totalUsers ?? 0).toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              {k?.adminUsers ?? 0} admins · {k?.suspendedUsers ?? 0} suspended
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span>Total Channels</span>
              <Tv2 className="h-4 w-4 text-indigo-500" />
            </div>
            <p className="mt-1.5 text-2xl font-semibold text-zinc-950 dark:text-zinc-50">
              {loading ? "—" : (k?.totalChannels ?? 0).toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">Creator profiles across Vidbrix</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span>Public Videos</span>
              <Film className="h-4 w-4 text-emerald-500" />
            </div>
            <p className="mt-1.5 text-2xl font-semibold text-zinc-950 dark:text-zinc-50">
              {loading ? "—" : (k?.totalPublicVideos ?? 0).toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              {k?.totalLongVideos ?? 0} long · {k?.totalShorts ?? 0} Shorts
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span>Total Shorts</span>
              <Smartphone className="h-4 w-4 text-rose-500" />
            </div>
            <p className="mt-1.5 text-2xl font-semibold text-zinc-950 dark:text-zinc-50">
              {loading ? "—" : (k?.totalShorts ?? 0).toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">9:16 vertical Shorts</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span>Total Views</span>
              <Eye className="h-4 w-4 text-sky-500" />
            </div>
            <p className="mt-1.5 text-2xl font-semibold text-zinc-950 dark:text-zinc-50">
              {loading ? "—" : (k?.totalViews ?? 0).toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              {(k?.totalLikes ?? 0).toLocaleString()} likes · {(k?.totalComments ?? 0).toLocaleString()} comments
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span>Profile Visitors</span>
              <TrendingUp className="h-4 w-4 text-emerald-500" />
            </div>
            <p className="mt-1.5 text-2xl font-semibold text-zinc-950 dark:text-zinc-50">
              {loading ? "—" : (k?.totalProfileVisitors ?? 0).toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">Channel &amp; watch page sessions</p>
          </CardContent>
        </Card>

        <Card
          className={cn(
            onJumpToApprovals && "cursor-pointer transition-colors hover:border-amber-400",
          )}
          onClick={onJumpToApprovals}
        >
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span>Pending Sitemap</span>
              <Clock className="h-4 w-4 text-amber-500" />
            </div>
            <p className="mt-1.5 text-2xl font-semibold text-amber-600 dark:text-amber-400">
              {loading ? "—" : (k?.pendingSitemapApprovals ?? 0).toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">Awaiting admin approval</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span>Approved In Sitemap</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            </div>
            <p className="mt-1.5 text-2xl font-semibold text-emerald-600 dark:text-emerald-400">
              {loading ? "—" : (k?.approvedInSitemap ?? 0).toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              {k?.rejectedSitemap ?? 0} rejected
            </p>
          </CardContent>
        </Card>
      </div>

      {/* 14-Day Platform Growth Chart */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">14-Day Platform Activity</CardTitle>
          <CardDescription>Daily user signups, video uploads, and visitor sessions</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex h-60 items-center justify-center text-xs text-zinc-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading trends...
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={data?.dailyTrends ?? []}
                  margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.16)" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(d: string) => d.slice(5)}
                    tick={{ fontSize: 10, fill: "#71717a" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: "#71717a" }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#09090b",
                      border: "1px solid #27272a",
                      borderRadius: "8px",
                      fontSize: "12px",
                      color: "#f4f4f5",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="visitors"
                    name="Visitors"
                    stroke="#0ea5e9"
                    fill="#0ea5e9"
                    fillOpacity={0.14}
                  />
                  <Area
                    type="monotone"
                    dataKey="uploads"
                    name="Uploads"
                    stroke="#10b981"
                    fill="#10b981"
                    fillOpacity={0.2}
                  />
                  <Area
                    type="monotone"
                    dataKey="signups"
                    name="Signups"
                    stroke="#f59e0b"
                    fill="#f59e0b"
                    fillOpacity={0.2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Leaderboards: Top Channels & Top Videos */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Top Channels</CardTitle>
            <CardDescription>Ranked by views and subscribers across all creators</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Channel</TableHead>
                    <TableHead className="text-right">Subs</TableHead>
                    <TableHead className="text-right">Videos</TableHead>
                    <TableHead className="text-right">Views</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(data?.topChannels ?? []).length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="py-8 text-center text-xs text-zinc-500">
                        No channels found yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    (data?.topChannels ?? []).map((ch) => (
                      <TableRow key={ch.id}>
                        <TableCell>
                          <div className="flex items-center gap-2.5">
                            {ch.avatarUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={ch.avatarUrl}
                                alt={ch.displayName}
                                className="h-7 w-7 rounded-full object-cover"
                              />
                            ) : (
                              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-zinc-200 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                                {ch.displayName.slice(0, 1).toUpperCase()}
                              </span>
                            )}
                            <div className="min-w-0">
                              <Link
                                href={`/channel/${ch.handle}`}
                                target="_blank"
                                className="block max-w-[180px] truncate text-xs font-semibold text-zinc-900 hover:underline dark:text-zinc-100"
                              >
                                {ch.displayName}
                              </Link>
                              <p className="truncate text-[10px] text-zinc-500">
                                @{ch.handle} · {ch.ownerEmail}
                              </p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          {ch.subscribersCount.toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          {ch.videoCount.toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs font-semibold">
                          {ch.totalViews.toLocaleString()}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Top Videos &amp; Shorts</CardTitle>
            <CardDescription>Highest performing public uploads platform-wide</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Video</TableHead>
                    <TableHead>Sitemap</TableHead>
                    <TableHead className="text-right">Views</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(data?.topVideos ?? []).length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={3} className="py-8 text-center text-xs text-zinc-500">
                        No videos uploaded yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    (data?.topVideos ?? []).map((v) => (
                      <TableRow key={v.id}>
                        <TableCell>
                          <div className="flex items-center gap-2.5">
                            <div className="h-9 w-16 shrink-0 overflow-hidden rounded border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
                              <VideoThumbnail
                                thumbnailUrl={v.thumbnailUrl}
                                videoUrl={v.videoUrl}
                                alt={v.title}
                              />
                            </div>
                            <div className="min-w-0">
                              <Link
                                href={v.videoType === "short" ? `/shorts/${v.slug}` : `/watch/${v.slug}`}
                                target="_blank"
                                className="inline-flex max-w-[190px] items-center gap-1 truncate text-xs font-semibold text-zinc-900 hover:underline dark:text-zinc-100"
                              >
                                <span className="truncate">{v.title}</span>
                                <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
                              </Link>
                              <p className="truncate text-[10px] text-zinc-500">
                                {v.channelName} · {v.videoType === "short" ? "Short" : "Video"}
                              </p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              v.sitemapStatus === "approved"
                                ? "success"
                                : v.sitemapStatus === "rejected"
                                  ? "danger"
                                  : "warning"
                            }
                          >
                            {v.sitemapStatus === "approved"
                              ? "In Sitemap"
                              : v.sitemapStatus === "rejected"
                                ? "Rejected"
                                : "Pending"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs font-semibold">
                          {v.viewsCount.toLocaleString()}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
