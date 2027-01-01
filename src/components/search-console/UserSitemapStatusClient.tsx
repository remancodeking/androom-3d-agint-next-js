"use client";

import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Film,
  Info,
  Loader2,
  RefreshCw,
  RotateCcw,
  SearchCheck,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { VideoThumbnail } from "@/components/shared/VideoThumbnail";
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { SITE_CONFIG } from "@/config/siteConfig";
import { cn, formatShortDate } from "@/lib/utils";

interface UserSitemapItem {
  id: string;
  slug: string;
  title: string;
  videoType: "video" | "short";
  status: "draft" | "published" | "unlisted";
  thumbnailUrl: string;
  videoUrl: string;
  channelName: string;
  channelHandle: string;
  sitemapStatus: "pending_approval" | "approved" | "rejected";
  inSitemap: boolean;
  sitemapRequestedAt: string;
  sitemapReviewedAt: string | null;
  sitemapAdminNote: string;
  createdAt: string;
}

export function UserSitemapStatusClient() {
  const [items, setItems] = useState<UserSitemapItem[]>([]);
  const [counts, setCounts] = useState({ pending: 0, approved: 0, rejected: 0, total: 0 });
  const [loading, setLoading] = useState(true);
  const [reRequestingId, setReRequestingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/studio/sitemap-requests", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as {
          items?: UserSitemapItem[];
          counts?: { pending: number; approved: number; rejected: number; total: number };
        };
        setItems(json.items || []);
        if (json.counts) setCounts(json.counts);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleRequestReview = async (videoId: string) => {
    setReRequestingId(videoId);
    setNotice(null);
    try {
      const res = await fetch("/api/studio/sitemap-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ videoId }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setNotice({ type: "error", text: json.error || "Could not submit review request." });
        return;
      }
      setNotice({ type: "success", text: "Submitted video for administrator sitemap review." });
      await loadStatus();
    } finally {
      setReRequestingId(null);
    }
  };

  const renderBadge = (status: UserSitemapItem["sitemapStatus"], inSitemap: boolean) => {
    if (status === "approved" && inSitemap) {
      return (
        <Badge variant="success">
          <CheckCircle2 className="h-3 w-3" />
          <span>Approved (In Sitemap)</span>
        </Badge>
      );
    }
    if (status === "approved") {
      return (
        <Badge variant="info">
          <CheckCircle2 className="h-3 w-3" />
          <span>Approved (Publish to Include)</span>
        </Badge>
      );
    }
    if (status === "rejected") {
      return (
        <Badge variant="danger">
          <XCircle className="h-3 w-3" />
          <span>Rejected</span>
        </Badge>
      );
    }
    return (
      <Badge variant="warning">
        <Clock className="h-3 w-3" />
        <span>Pending Admin Approval</span>
      </Badge>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-sky-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-sky-400">
            <SearchCheck className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              My Video Sitemap Status
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Track Google Search sitemap approval status for your {SITE_CONFIG.name} videos and
              Shorts.
            </p>
          </div>
        </div>

        <Button variant="secondary" size="sm" disabled={loading} onClick={() => void loadStatus()}>
          <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
          <span>Refresh</span>
        </Button>
      </div>

      {/* Clear Policy Notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-sky-200/80 bg-sky-50/70 px-4 py-3 text-xs text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <p className="leading-relaxed">
          <strong>Videos are added to Google&apos;s sitemap after administrator approval.</strong>{" "}
          Newly uploaded or published videos enter the approval queue automatically. If a video is
          rejected, update it in Public Video Studio and click <strong>Request Review</strong>.
        </p>
      </div>

      {notice ? (
        <div
          className={cn(
            "flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs",
            notice.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
              : "border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300",
          )}
        >
          {notice.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      ) : null}

      {/* Summary Cards */}
      <div className="grid grid-cols-3 gap-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-zinc-500">Pending Approval</p>
            <p className="mt-1 text-2xl font-semibold text-amber-600 dark:text-amber-400">
              {loading ? "—" : counts.pending}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-zinc-500">Approved (In Sitemap)</p>
            <p className="mt-1 text-2xl font-semibold text-emerald-600 dark:text-emerald-400">
              {loading ? "—" : counts.approved}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-zinc-500">Rejected</p>
            <p className="mt-1 text-2xl font-semibold text-red-600 dark:text-red-400">
              {loading ? "—" : counts.rejected}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Videos Sitemap Status Table / Mobile Cards */}
      {loading ? (
        <Card>
          <CardContent className="flex items-center justify-center gap-2 py-12 text-xs text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading your video sitemap status...</span>
          </CardContent>
        </Card>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Film className="h-5 w-5" />}
          title="No videos submitted yet"
          description={`Upload and publish videos on ${SITE_CONFIG.name} to track their Google sitemap approval status here.`}
          action={
            <Link href="/dashboard/public-videos">
              <Button size="sm">Open Public Video Studio</Button>
            </Link>
          }
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            {/* Mobile View */}
            <div className="divide-y divide-zinc-100 md:hidden dark:divide-zinc-800/80">
              {items.map((item) => {
                const href = item.videoType === "short" ? `/shorts/${item.slug}` : `/watch/${item.slug}`;
                const canRequest = item.sitemapStatus === "rejected" || item.status === "draft";
                return (
                  <div key={item.id} className="space-y-2.5 p-4">
                    <div className="flex items-start gap-3">
                      <div className="h-14 w-24 shrink-0 overflow-hidden rounded-md border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
                        <VideoThumbnail
                          thumbnailUrl={item.thumbnailUrl}
                          videoUrl={item.videoUrl}
                          alt={item.title}
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <Link
                          href={href}
                          target="_blank"
                          className="line-clamp-2 text-xs font-semibold text-zinc-950 hover:underline dark:text-zinc-50"
                        >
                          {item.title}
                        </Link>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="neutral">{item.channelName}</Badge>
                          {renderBadge(item.sitemapStatus, item.inSitemap)}
                        </div>
                      </div>
                    </div>

                    {item.sitemapAdminNote ? (
                      <p className="rounded-lg bg-zinc-50 px-2.5 py-1.5 text-[11px] text-zinc-600 dark:bg-zinc-900 dark:text-zinc-300">
                        <strong>Admin Note:</strong> {item.sitemapAdminNote}
                      </p>
                    ) : null}

                    <div className="flex items-center justify-between text-[11px] text-zinc-500">
                      <span>
                        {item.sitemapReviewedAt
                          ? `Reviewed ${formatShortDate(item.sitemapReviewedAt)}`
                          : `Requested ${formatShortDate(item.sitemapRequestedAt)}`}
                      </span>
                      {canRequest ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={reRequestingId === item.id}
                          onClick={() => void handleRequestReview(item.id)}
                        >
                          {reRequestingId === item.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <RotateCcw className="h-3 w-3" />
                          )}
                          <span>Request Review</span>
                        </Button>
                      ) : null}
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
                    <TableHead>Video</TableHead>
                    <TableHead>Channel</TableHead>
                    <TableHead>Sitemap Status</TableHead>
                    <TableHead>Requested / Reviewed</TableHead>
                    <TableHead>Admin Note</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => {
                    const href =
                      item.videoType === "short" ? `/shorts/${item.slug}` : `/watch/${item.slug}`;
                    const canRequest = item.sitemapStatus === "rejected" || item.status === "draft";
                    return (
                      <TableRow key={item.id}>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <div className="h-11 w-20 shrink-0 overflow-hidden rounded border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
                              <VideoThumbnail
                                thumbnailUrl={item.thumbnailUrl}
                                videoUrl={item.videoUrl}
                                alt={item.title}
                              />
                            </div>
                            <div className="min-w-0">
                              <Link
                                href={href}
                                target="_blank"
                                className="inline-flex max-w-[240px] items-center gap-1 truncate text-xs font-semibold text-zinc-900 hover:underline dark:text-zinc-100"
                              >
                                <span className="truncate">{item.title}</span>
                                <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
                              </Link>
                              <p className="text-[10px] capitalize text-zinc-500">
                                {item.videoType} · {item.status}
                              </p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="neutral">{item.channelName}</Badge>
                        </TableCell>
                        <TableCell>{renderBadge(item.sitemapStatus, item.inSitemap)}</TableCell>
                        <TableCell className="text-xs text-zinc-500">
                          {item.sitemapReviewedAt ? (
                            <span>Reviewed {formatShortDate(item.sitemapReviewedAt)}</span>
                          ) : (
                            <span>Requested {formatShortDate(item.sitemapRequestedAt)}</span>
                          )}
                        </TableCell>
                        <TableCell className="max-w-[220px] truncate text-xs text-zinc-600 dark:text-zinc-400">
                          {item.sitemapAdminNote || "—"}
                        </TableCell>
                        <TableCell className="text-right">
                          {canRequest ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={reRequestingId === item.id}
                              onClick={() => void handleRequestReview(item.id)}
                            >
                              {reRequestingId === item.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <RotateCcw className="h-3.5 w-3.5" />
                              )}
                              <span>Request Review</span>
                            </Button>
                          ) : (
                            <span className="text-[11px] text-zinc-400">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
