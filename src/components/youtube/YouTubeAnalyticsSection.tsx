"use client";

import {
  BarChart3,
  Clock,
  Compass,
  Eye,
  Globe2,
  Heart,
  Link2,
  MonitorSmartphone,
  MousePointerClick,
  Share2,
  TrendingUp,
  UserPlus,
} from "lucide-react";
import { useMemo } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  MiniMetricBar,
  MiniSparkline,
  TrafficSourcesMiniList,
} from "@/components/shared/MiniCharts";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui";
import { formatDuration } from "@/lib/utils";
import type { RealYouTubeVideo, YouTubeAnalyticsBundle } from "@/lib/youtube";

const COUNTRY_NAMES =
  typeof Intl !== "undefined" && typeof Intl.DisplayNames === "function"
    ? new Intl.DisplayNames(["en"], { type: "region" })
    : null;

function resolveCountryName(code: string): string {
  const clean = code.trim().toUpperCase();
  if (!clean) return "Unknown";
  try {
    return COUNTRY_NAMES?.of(clean) || clean;
  } catch {
    return clean;
  }
}

export interface YouTubeAnalyticsSectionProps {
  analytics: YouTubeAnalyticsBundle;
  videos: RealYouTubeVideo[];
  channelViewCount: number;
}

export function formatWatchTime(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || Number.isNaN(minutes)) return "—";
  if (minutes >= 60) {
    const hrs = Math.floor(minutes / 60);
    const rem = Math.round(minutes % 60);
    return rem > 0 ? `${hrs.toLocaleString()}h ${rem}m` : `${hrs.toLocaleString()}h`;
  }
  return `${Math.round(minutes * 10) / 10}m`;
}

export function YouTubeAnalyticsSection({
  analytics,
  videos,
  channelViewCount,
}: YouTubeAnalyticsSectionProps) {
  const totals = analytics.totals;

  const fallbackLikes = useMemo(
    () => videos.reduce((sum, v) => sum + Number(v.likeCount || 0), 0),
    [videos],
  );
  const fallbackComments = useMemo(
    () => videos.reduce((sum, v) => sum + Number(v.commentCount || 0), 0),
    [videos],
  );
  const fallbackViews = useMemo(() => {
    const vidSum = videos.reduce((sum, v) => sum + Number(v.viewCount || 0), 0);
    return Math.max(channelViewCount, vidSum);
  }, [videos, channelViewCount]);

  const dailyViewValues = useMemo(() => {
    if (analytics.dailyTrend.length > 0) {
      return analytics.dailyTrend.map((d) => d.views);
    }
    return [...videos]
      .sort((a, b) => new Date(a.publishedAt).getTime() - new Date(b.publishedAt).getTime())
      .slice(-12)
      .map((v) => v.viewCount);
  }, [analytics.dailyTrend, videos]);

  const dailyWatchValues = useMemo(() => {
    return analytics.dailyTrend.map((d) => d.watchTimeMin);
  }, [analytics.dailyTrend]);

  const videoChartFallback = useMemo(() => {
    return [...videos]
      .sort((a, b) => b.viewCount - a.viewCount)
      .slice(0, 8)
      .map((v, i) => ({
        label: `#${i + 1}`,
        fullTitle: v.title,
        views: v.viewCount,
      }));
  }, [videos]);

  const hasDailyTrend = analytics.available && analytics.dailyTrend.length > 0;
  const viewsDisplay =
    totals.views !== null ? totals.views.toLocaleString() : fallbackViews.toLocaleString();
  const likesDisplay =
    totals.likes !== null ? totals.likes.toLocaleString() : fallbackLikes.toLocaleString();
  const commentsDisplay =
    totals.comments !== null ? totals.comments.toLocaleString() : fallbackComments.toLocaleString();

  return (
    <div className="space-y-3">
      {/* Subtle Scope Upgrade Prompt if yt-analytics.readonly hasn't been granted yet */}
      {analytics.scopeMissing ? (
        <div className="flex flex-col gap-2 rounded-lg border border-zinc-200 bg-zinc-50/90 px-3.5 py-2.5 text-xs text-zinc-600 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-300">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-3.5 w-3.5 shrink-0 text-amber-500" />
            <span>
              Reconnect YouTube once to unlock 28-day Studio Watch Time, Retention %, Traffic
              Sources, Shares &amp; Subscribers Gained.
            </span>
          </div>
          <a href="/api/auth/youtube/connect" className="shrink-0">
            <Button variant="secondary" size="sm" className="h-7 px-2.5 text-[11px]">
              <Link2 className="h-3 w-3" />
              <span>Grant Analytics Access</span>
            </Button>
          </a>
        </div>
      ) : null}

      {/* Compact 4-Card Studio Analytics Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {/* 1. Views & 28d Sparkline */}
        <Card>
          <CardContent className="p-3.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                {totals.views !== null ? `Views (${analytics.rangeDays}d)` : "Total Views"}
              </span>
              <Eye className="h-3.5 w-3.5 text-emerald-500" />
            </div>
            <div className="mt-2 flex items-end justify-between gap-2">
              <p className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                {viewsDisplay}
              </p>
              <MiniSparkline
                values={dailyViewValues}
                color="#10b981"
                width={64}
                height={22}
                ariaLabel="Views trend"
              />
            </div>
            <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              {totals.subscribersGained !== null ? (
                <span className="inline-flex items-center gap-1">
                  <UserPlus className="h-3 w-3 text-emerald-500" />
                  +{totals.subscribersGained.toLocaleString()} subs ({analytics.rangeDays}d)
                </span>
              ) : (
                `${videos.length} synced videos`
              )}
            </p>
          </CardContent>
        </Card>

        {/* 2. Watch Time & Retention % */}
        <Card>
          <CardContent className="p-3.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Watch Time ({analytics.rangeDays}d)
              </span>
              <Clock className="h-3.5 w-3.5 text-sky-500" />
            </div>
            <div className="mt-2 flex items-end justify-between gap-2">
              <p className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                {totals.estimatedMinutesWatched !== null
                  ? formatWatchTime(totals.estimatedMinutesWatched)
                  : analytics.scopeMissing
                    ? "—"
                    : "Processing..."}
              </p>
              {dailyWatchValues.length > 0 ? (
                <MiniSparkline
                  values={dailyWatchValues}
                  color="#0ea5e9"
                  width={64}
                  height={22}
                  ariaLabel="Watch time trend"
                />
              ) : null}
            </div>
            <p className="mt-1 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
              Avg Dur:{" "}
              <span className="font-medium text-zinc-700 dark:text-zinc-300">
                {totals.averageViewDurationSec !== null
                  ? formatDuration(totals.averageViewDurationSec)
                  : "—"}
              </span>{" "}
              · Ret:{" "}
              <span className="font-medium text-zinc-700 dark:text-zinc-300">
                {totals.averageViewPercentage !== null
                  ? `${totals.averageViewPercentage}%`
                  : "—"}
              </span>
            </p>
          </CardContent>
        </Card>

        {/* 3. Thumbnail Impressions & CTR % */}
        <Card>
          <CardContent className="p-3.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Impressions &amp; CTR
              </span>
              <MousePointerClick className="h-3.5 w-3.5 text-amber-500" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <p className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                {totals.impressions !== null
                  ? totals.impressions.toLocaleString()
                  : analytics.available
                    ? "Processing..."
                    : "—"}
              </p>
              {totals.ctr !== null ? (
                <Badge variant="info">{totals.ctr}% CTR</Badge>
              ) : null}
            </div>
            <p className="mt-1 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
              {totals.ctr !== null
                ? `Click-through rate (${analytics.rangeDays}d)`
                : "CTR: — (Studio finalizing)"}
            </p>
          </CardContent>
        </Card>

        {/* 4. Engagement (Likes, Comments, Shares) */}
        <Card>
          <CardContent className="p-3.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Engagement
              </span>
              <Heart className="h-3.5 w-3.5 text-rose-500" />
            </div>
            <p className="mt-2 text-xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              {likesDisplay}
              <span className="ml-1 text-xs font-normal text-zinc-500">likes</span>
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-zinc-500 dark:text-zinc-400">
              <span>{commentsDisplay} comments</span>
              <span>·</span>
              <span className="inline-flex items-center gap-0.5">
                <Share2 className="h-3 w-3" />
                {totals.shares !== null ? `${totals.shares.toLocaleString()} shares` : "— shares"}
              </span>
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Compact Visual Row: Trend Mini-Chart + Traffic Sources */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-zinc-500" />
                <CardTitle className="text-sm">
                  {hasDailyTrend
                    ? `Views Trend (Last ${analytics.rangeDays} Days)`
                    : "Per-Video Views Distribution"}
                </CardTitle>
              </div>
              <Badge variant="neutral">
                {hasDailyTrend ? "YouTube Analytics v2" : "Data API v3"}
              </Badge>
            </div>
            <CardDescription>
              {hasDailyTrend
                ? "Daily channel views pulled live from YouTube Analytics API"
                : "Top uploaded videos ranked by live view count"}
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-1">
            {hasDailyTrend ? (
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={analytics.dailyTrend}
                    margin={{ top: 6, right: 8, left: -18, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="ytViewsGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#10b981" stopOpacity={0.3} />
                        <stop offset="100%" stopColor="#10b981" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="rgba(113,113,122,0.16)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(v: string) => v.slice(5)}
                      tick={{ fontSize: 10, fill: "#71717a" }}
                      axisLine={false}
                      tickLine={false}
                      minTickGap={22}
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
                      dataKey="views"
                      stroke="#10b981"
                      strokeWidth={2}
                      fill="url(#ytViewsGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : videoChartFallback.length > 0 ? (
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={videoChartFallback}
                    margin={{ top: 6, right: 8, left: -18, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="rgba(113,113,122,0.16)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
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
                    <Bar dataKey="views" fill="#10b981" radius={[5, 5, 0, 0]} maxBarSize={36} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-zinc-200 text-xs text-zinc-500 dark:border-zinc-800">
                No view history recorded yet.
              </div>
            )}
          </CardContent>
        </Card>

        {/* Traffic Sources Breakdown */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <Compass className="h-4 w-4 text-zinc-500" />
              <CardTitle className="text-sm">Traffic Sources</CardTitle>
            </div>
            <CardDescription>
              Suggested, Browse, Search, Shorts Feed &amp; External ({analytics.rangeDays}d)
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-1">
            <TrafficSourcesMiniList
              sources={analytics.trafficSources}
              emptyLabel={
                analytics.scopeMissing
                  ? "Grant Analytics access above to view traffic sources."
                  : "Processing traffic sources..."
              }
            />
          </CardContent>
        </Card>
      </div>

      {/* Country / Geography & Device Types Analytics Row */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {/* Top Countries (dimensions=country) */}
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe2 className="h-4 w-4 text-zinc-500" />
                <CardTitle className="text-sm">Audience Geography (Top Countries)</CardTitle>
              </div>
              <Badge variant="neutral">
                {(analytics.countries || []).length} countries ({analytics.rangeDays}d)
              </Badge>
            </div>
            <CardDescription>
              Channel views, watch time, retention &amp; subscribers gained by country (YouTube Analytics API).
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-1">
            {analytics.countries && analytics.countries.length > 0 ? (
              <div className="space-y-2.5">
                {analytics.countries.slice(0, 10).map((c) => (
                  <div key={c.country} className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="inline-flex h-5 w-8 shrink-0 items-center justify-center rounded border border-zinc-200 bg-zinc-50 font-mono text-[10px] font-semibold text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                          {c.country}
                        </span>
                        <span className="truncate font-medium text-zinc-900 dark:text-zinc-100">
                          {resolveCountryName(c.country)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {c.views.toLocaleString()} views ({c.sharePct}%)
                        </span>
                        <span>{formatWatchTime(c.watchTimeMin)}</span>
                        {c.averageViewPercentage > 0 ? (
                          <span>{c.averageViewPercentage}% ret</span>
                        ) : null}
                        {c.subscribersGained > 0 ? (
                          <span className="text-emerald-600 dark:text-emerald-400">
                            +{c.subscribersGained} subs
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <MiniMetricBar percent={c.sharePct} colorClass="bg-sky-500" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-zinc-200 px-3 py-6 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                {analytics.scopeMissing
                  ? "Reconnect YouTube above (yt-analytics.readonly) to unlock country-level geography analytics."
                  : "Country analytics are processing or no country data is recorded in this 28-day window yet."}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Device Types Breakdown (dimensions=deviceType) */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <MonitorSmartphone className="h-4 w-4 text-zinc-500" />
              <CardTitle className="text-sm">Device Types</CardTitle>
            </div>
            <CardDescription>
              Mobile, Desktop, TV &amp; Tablet playback ({analytics.rangeDays}d)
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-1">
            {analytics.deviceTypes && analytics.deviceTypes.length > 0 ? (
              <div className="space-y-2.5">
                {analytics.deviceTypes.map((d) => (
                  <div key={d.deviceType} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-zinc-800 dark:text-zinc-200">
                        {d.label}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                        {d.views.toLocaleString()} ({d.sharePct}%)
                      </span>
                    </div>
                    <MiniMetricBar percent={d.sharePct} colorClass="bg-emerald-500" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-zinc-200 px-3 py-6 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                {analytics.scopeMissing
                  ? "Grant Analytics access to view device breakdown."
                  : "Processing device breakdown..."}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
