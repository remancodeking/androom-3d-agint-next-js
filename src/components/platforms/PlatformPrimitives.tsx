import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Film,
  Loader2,
  PlaySquare,
  Share2,
  Tv2,
} from "lucide-react";
import type React from "react";
import { Badge, type BadgeVariant } from "@/components/ui";
import type { MockUploadJob } from "@/lib/mock-data";
import { cn, formatShortDate, isRtlText } from "@/lib/utils";
import type { PlatformName, UploadJobStatus, VideoLanguage, VideoStatus } from "@/models";

const STATUS_MAP: Record<
  VideoStatus | UploadJobStatus | "none",
  { label: string; variant: BadgeVariant }
> = {
  published: { label: "Published", variant: "success" },
  uploaded: { label: "Uploaded", variant: "success" },
  completed: { label: "Completed", variant: "success" },
  scheduled: { label: "Scheduled", variant: "info" },
  pending: { label: "Pending", variant: "warning" },
  uploading: { label: "Uploading", variant: "info" },
  processing: { label: "Processing", variant: "info" },
  dry_run: { label: "Dry Run", variant: "neutral" },
  draft: { label: "Draft", variant: "neutral" },
  failed: { label: "Failed", variant: "danger" },
  none: { label: "Not queued", variant: "neutral" },
};

export function StatusBadge({ status }: { status: VideoStatus | UploadJobStatus | "none" }) {
  const cfg = STATUS_MAP[status] ?? STATUS_MAP.none;
  return (
    <Badge variant={cfg.variant}>
      {status === "published" || status === "uploaded" ? (
        <CheckCircle2 className="h-3 w-3 shrink-0" />
      ) : status === "failed" ? (
        <AlertCircle className="h-3 w-3 shrink-0" />
      ) : status === "uploading" ? (
        <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
      ) : status === "scheduled" || status === "pending" ? (
        <Clock className="h-3 w-3 shrink-0" />
      ) : null}
      <span>{cfg.label}</span>
    </Badge>
  );
}

export function LanguageBadge({ language }: { language: VideoLanguage }) {
  const label = language === "ur" ? "UR · Urdu" : language === "ar" ? "AR · Arabic" : "EN · English";
  return <Badge variant="neutral">{label}</Badge>;
}

export function PlatformIcon({
  platform,
  className = "h-4 w-4",
}: {
  platform: PlatformName;
  className?: string;
}) {
  if (platform === "youtube") {
    return <Tv2 className={cn("text-red-500", className)} />;
  }
  if (platform === "tiktok") {
    return <PlaySquare className={cn("text-zinc-900 dark:text-zinc-100", className)} />;
  }
  return <Share2 className={cn("text-blue-500", className)} />;
}

export function PlatformPill({
  platform,
  status,
}: {
  platform: PlatformName;
  status: UploadJobStatus | "none";
}) {
  const shortLabel = platform === "youtube" ? "YT" : platform === "tiktok" ? "TT" : "FB";
  const dotClass =
    status === "uploaded"
      ? "bg-emerald-500"
      : status === "scheduled"
        ? "bg-sky-500"
        : status === "pending" || status === "uploading"
          ? "bg-amber-500"
          : status === "failed"
            ? "bg-red-500"
            : "bg-zinc-300 dark:bg-zinc-700";

  return (
    <span
      title={`${platform.toUpperCase()}: ${status}`}
      className="inline-flex items-center gap-1.5 rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", dotClass)} />
      {shortLabel}
    </span>
  );
}

export function UploadPreviewCard({
  title,
  language,
  durationLabel,
  aspectRatio,
}: {
  title: string;
  language: VideoLanguage;
  durationLabel: string;
  aspectRatio: "9:16" | "16:9";
}) {
  const rtl = isRtlText(title);
  return (
    <div className="flex items-center gap-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-zinc-200 bg-zinc-100 text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
        <Film className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p
          dir={rtl ? "rtl" : "ltr"}
          className={cn(
            "truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100",
            rtl && "font-urdu text-right",
          )}
        >
          {title}
        </p>
        <div className="mt-1 flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
          <span>{aspectRatio}</span>
          <span>•</span>
          <span>{durationLabel}</span>
          <span>•</span>
          <span className="uppercase">{language}</span>
        </div>
      </div>
    </div>
  );
}

export function QueueRowTitle({ job }: { job: MockUploadJob }) {
  const rtl = isRtlText(job.videoTitle);
  return (
    <div className="min-w-0">
      <p
        dir={rtl ? "rtl" : "ltr"}
        className={cn(
          "max-w-[260px] truncate text-sm font-medium text-zinc-900 dark:text-zinc-100 sm:max-w-[340px]",
          rtl && "font-urdu text-right",
        )}
      >
        {job.videoTitle}
      </p>
      <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
        {job.format} · Updated {formatShortDate(job.updatedAt)}
      </p>
    </div>
  );
}
