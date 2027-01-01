"use client";

import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCode2,
  Loader2,
  RefreshCw,
  Search,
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
  Tabs,
} from "@/components/ui";
import { cn, formatShortDate } from "@/lib/utils";

type ApprovalFilter = "pending_approval" | "approved" | "rejected" | "all";

interface ApprovalItem {
  id: string;
  slug: string;
  title: string;
  videoType: "video" | "short";
  status: string;
  isPublic: boolean;
  publicPath: string;
  publicUrl: string;
  thumbnailUrl: string;
  videoUrl: string;
  channelName: string;
  channelHandle: string;
  uploaderName: string;
  uploaderEmail: string;
  sitemapStatus: "pending_approval" | "approved" | "rejected";
  inSitemap: boolean;
  sitemapRequestedAt: string;
  sitemapReviewedAt: string | null;
  sitemapAdminNote: string;
  viewsCount: number;
  createdAt: string;
}

export function AdminSitemapApprovalsTab() {
  const [filter, setFilter] = useState<ApprovalFilter>("pending_approval");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<ApprovalItem[]>([]);
  const [counts, setCounts] = useState({
    pending_approval: 0,
    approved: 0,
    rejected: 0,
    all: 0,
  });
  const [gscConfigured, setGscConfigured] = useState(false);
  const [autoPingGsc, setAutoPingGsc] = useState(false);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const showNotice = useCallback((type: "success" | "error", text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 6000);
  }, []);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ status: filter, q });
      const res = await fetch(`/api/admin/sitemap-approvals?${qs.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as {
          items?: ApprovalItem[];
          counts?: typeof counts;
          gscConfigured?: boolean;
        };
        setItems(json.items || []);
        if (json.counts) setCounts(json.counts);
        setGscConfigured(Boolean(json.gscConfigured));
      }
    } finally {
      setLoading(false);
    }
  }, [filter, q]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadQueue();
    }, q ? 200 : 0);
    return () => clearTimeout(timer);
  }, [loadQueue, q]);

  const handleDecision = async (item: ApprovalItem, action: "approve" | "reject") => {
    setBusyId(item.id);
    try {
      const adminNote = (notesById[item.id] ?? item.sitemapAdminNote ?? "").trim();
      const res = await fetch("/api/admin/sitemap-approvals", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          videoId: item.id,
          action,
          adminNote,
          resubmitSitemap: action === "approve" && autoPingGsc,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        gscPing?: { attempted: boolean; ok: boolean; message: string };
      };
      if (!res.ok) {
        showNotice("error", json.error || "Failed to update sitemap approval.");
        return;
      }

      const pingNote = json.gscPing?.attempted ? ` (${json.gscPing.message})` : "";
      showNotice(
        "success",
        action === "approve"
          ? `Approved "${item.title}" and added to /sitemap.xml.${pingNote}`
          : `Rejected "${item.title}" from /sitemap.xml.`,
      );
      await loadQueue();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
            Video Sitemap Approval Queue
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Videos only appear in{" "}
            <a
              href="/sitemap.xml"
              target="_blank"
              rel="noreferrer"
              className="font-mono underline hover:text-zinc-900 dark:hover:text-zinc-100"
            >
              /sitemap.xml
            </a>{" "}
            when Published AND Approved here.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoPingGsc}
              disabled={!gscConfigured}
              onChange={(e) => setAutoPingGsc(e.target.checked)}
              className="rounded"
            />
            <span>Auto-submit sitemap to GSC on approve</span>
          </label>
          <Button variant="secondary" size="sm" disabled={loading} onClick={() => void loadQueue()}>
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          </Button>
        </div>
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

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <Tabs<ApprovalFilter>
          value={filter}
          onChange={setFilter}
          options={[
            {
              value: "pending_approval",
              label: "Pending",
              icon: <Clock className="h-3.5 w-3.5" />,
              count: counts.pending_approval,
            },
            {
              value: "approved",
              label: "Approved",
              icon: <CheckCircle2 className="h-3.5 w-3.5" />,
              count: counts.approved,
            },
            {
              value: "rejected",
              label: "Rejected",
              icon: <XCircle className="h-3.5 w-3.5" />,
              count: counts.rejected,
            },
            { value: "all", label: "All", count: counts.all },
          ]}
        />

        <div className="relative w-full md:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter by title, channel, email..."
            className="h-9 w-full rounded-lg border border-zinc-200 bg-white pr-3 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
          />
        </div>
      </div>

      {loading ? (
        <Card>
          <CardContent className="flex items-center justify-center gap-2 py-12 text-xs text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading sitemap requests...</span>
          </CardContent>
        </Card>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<FileCode2 className="h-5 w-5" />}
          title="No videos in this queue"
          description={
            filter === "pending_approval"
              ? "All submitted user videos have been reviewed."
              : "No videos matched this sitemap approval filter."
          }
        />
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const isBusy = busyId === item.id;
            const noteValue = notesById[item.id] ?? item.sitemapAdminNote ?? "";
            return (
              <Card key={item.id}>
                <CardContent className="flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex min-w-0 flex-1 items-start gap-3.5">
                    <div className="h-16 w-28 shrink-0 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
                      <VideoThumbnail
                        thumbnailUrl={item.thumbnailUrl}
                        videoUrl={item.videoUrl}
                        alt={item.title}
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          href={item.publicPath}
                          target="_blank"
                          className="inline-flex items-center gap-1 text-sm font-semibold text-zinc-950 hover:underline dark:text-zinc-50"
                        >
                          <span className="truncate">{item.title}</span>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-60" />
                        </Link>
                        <Badge variant={item.videoType === "short" ? "info" : "neutral"}>
                          {item.videoType === "short" ? "Short" : "Video"}
                        </Badge>
                        <Badge
                          variant={
                            item.sitemapStatus === "approved"
                              ? "success"
                              : item.sitemapStatus === "rejected"
                                ? "danger"
                                : "warning"
                          }
                        >
                          {item.sitemapStatus === "approved"
                            ? "Approved (In Sitemap)"
                            : item.sitemapStatus === "rejected"
                              ? "Rejected"
                              : "Pending Approval"}
                        </Badge>
                      </div>

                      <p className="text-xs text-zinc-600 dark:text-zinc-400">
                        Channel: <strong>{item.channelName}</strong> (@{item.channelHandle}) ·
                        Uploader: <span className="font-mono text-[11px]">{item.uploaderEmail}</span>
                      </p>

                      <p className="truncate font-mono text-[11px] text-zinc-500">
                        {item.publicUrl} · Uploaded {formatShortDate(item.createdAt)} · Status:{" "}
                        <span className="capitalize">{item.status}</span>
                      </p>
                    </div>
                  </div>

                  {/* Admin Note + Approve / Reject Actions */}
                  <div className="flex w-full flex-col gap-2 lg:w-80 lg:shrink-0">
                    <input
                      value={noteValue}
                      onChange={(e) =>
                        setNotesById((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      placeholder="Optional admin note (shown to uploader)..."
                      disabled={isBusy}
                      className="h-8 w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        disabled={isBusy}
                        onClick={() => void handleDecision(item, "approve")}
                        className="flex-1"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        <span>Approve &amp; Add to Sitemap</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={isBusy}
                        onClick={() => void handleDecision(item, "reject")}
                        className="text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Reject</span>
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
