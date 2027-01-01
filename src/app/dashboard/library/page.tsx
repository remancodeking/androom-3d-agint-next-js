"use client";

import {
  AlertCircle,
  CheckCircle2,
  CloudUpload,
  Download,
  ExternalLink,
  Film,
  Globe,
  Loader2,
  Pencil,
  PlaySquare,
  Plus,
  Search,
  Share2,
  Smartphone,
  Trash2,
  Tv2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  EditMediaModal,
  PlatformPlaceholderModal,
} from "@/components/library/MediaActionModals";
import {
  MediaCardPreview,
  MediaPlayerModal,
} from "@/components/library/MediaCardPreview";
import {
  PublishToYouTubeModal,
  type YouTubePublishMode,
} from "@/components/library/PublishToYouTubeModal";
import type { MediaCounts, MediaLibraryItem } from "@/components/library/types";
import { UploadMediaModal } from "@/components/library/UploadMediaModal";
import { UploadToPublicModal } from "@/components/library/UploadToPublicModal";
import { OtpConfirmModal } from "@/components/security/OtpConfirmModal";
import { TabDataActions } from "@/components/shared/TabDataActions";
import {
  Badge,
  type BadgeVariant,
  Button,
  Card,
  CardContent,
  EmptyState,
  Tabs,
} from "@/components/ui";
import type { ToastNotice } from "@/components/youtube/constants";
import { cn, formatShortDate, isRtlText } from "@/lib/utils";
import type { VideoLanguage } from "@/models";

type PlatformTab = "all" | "youtube" | "tiktok" | "facebook";
type StatusFilter = "all" | "not_uploaded" | "scheduled" | "uploaded" | "deleted";

function formatPlatformStatus(status: string): { label: string; variant: BadgeVariant } {
  if (status === "uploaded") return { label: "Uploaded", variant: "success" };
  if (status === "scheduled") return { label: "Scheduled", variant: "info" };
  if (status === "draft_sent") return { label: "Draft Sent", variant: "info" };
  if (status === "deleted") return { label: "Deleted", variant: "danger" };
  if (status === "failed") return { label: "Failed", variant: "danger" };
  return { label: "Not Uploaded", variant: "neutral" };
}

export default function MediaLibraryPage() {
  const [items, setItems] = useState<MediaLibraryItem[]>([]);
  const [counts, setCounts] = useState<MediaCounts>({
    all: 0,
    youtube: 0,
    tiktok: 0,
    facebook: 0,
    uploaded: 0,
    scheduled: 0,
    pending: 0,
    deleted: 0,
  });
  const [cloudinaryReady, setCloudinaryReady] = useState(true);
  const [loading, setLoading] = useState(true);

  const [platformTab, setPlatformTab] = useState<PlatformTab>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [langFilter, setLangFilter] = useState<VideoLanguage | "all">("all");
  const [search, setSearch] = useState("");

  // Modals & per-card thumbnail replacement
  const [uploadOpen, setUploadOpen] = useState(false);
  const [playingItem, setPlayingItem] = useState<MediaLibraryItem | null>(null);
  const [publishYtTarget, setPublishYtTarget] = useState<{
    item: MediaLibraryItem;
    mode: YouTubePublishMode;
  } | null>(null);
  const [editingItem, setEditingItem] = useState<MediaLibraryItem | null>(null);
  const [publicPublishItem, setPublicPublishItem] = useState<MediaLibraryItem | null>(null);
  const [placeholderTarget, setPlaceholderTarget] = useState<{
    platform: "tiktok" | "facebook";
    item: MediaLibraryItem;
  } | null>(null);
  const [deletingItem, setDeletingItem] = useState<MediaLibraryItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const thumbInputRef = useRef<HTMLInputElement>(null);
  const [thumbTargetId, setThumbTargetId] = useState<string | null>(null);
  const [thumbUploadingId, setThumbUploadingId] = useState<string | null>(null);
  const [legacyMigrationCount, setLegacyMigrationCount] = useState<number>(0);
  const [migratingToR2, setMigratingToR2] = useState(false);

  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const pushToast = useCallback((type: ToastNotice["type"], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6000);
  }, []);

  const loadMedia = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        platform: platformTab,
        status: statusFilter,
        language: langFilter,
        search,
      });
      const res = await fetch(`/api/media?${params.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as {
          cloudinaryConfigured: boolean;
          counts: MediaCounts;
          items: MediaLibraryItem[];
        };
        setCloudinaryReady(json.cloudinaryConfigured);
        setCounts(json.counts);
        setItems(json.items || []);
      }
    } finally {
      setLoading(false);
    }
  }, [platformTab, statusFilter, langFilter, search]);

  const checkLegacyMigration = useCallback(async () => {
    try {
      const res = await fetch("/api/media/migrate-r2", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as { pendingCount?: number };
        setLegacyMigrationCount(Number(json.pendingCount || 0));
      }
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadMedia();
    }, search ? 220 : 0);
    return () => clearTimeout(timer);
  }, [loadMedia, search]);

  useEffect(() => {
    void checkLegacyMigration();
  }, [checkLegacyMigration]);

  const handleMigrateToR2 = async () => {
    setMigratingToR2(true);
    try {
      const res = await fetch("/api/media/migrate-r2", { method: "POST" });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        checked?: number;
        migrated?: number;
        failed?: number;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        pushToast("error", json.error || "Failed to migrate videos to Cloudflare R2.");
        return;
      }
      if ((json.checked ?? 0) === 0) {
        pushToast("success", json.message || "All videos are already on Cloudflare R2.");
      } else if ((json.failed ?? 0) > 0) {
        pushToast(
          "error",
          json.message || `Migrated ${json.migrated ?? 0}, failed ${json.failed ?? 0}.`,
        );
      } else {
        pushToast(
          "success",
          json.message || `Migrated ${json.migrated ?? 0} video(s) to Cloudflare R2!`,
        );
      }
      await Promise.all([loadMedia(), checkLegacyMigration()]);
    } catch {
      pushToast("error", "Network error while migrating videos to Cloudflare R2.");
    } finally {
      setMigratingToR2(false);
    }
  };

  const handleThumbReplace = async (file: File) => {
    if (!thumbTargetId) return;
    if (file.size > 5 * 1024 * 1024) {
      pushToast("error", "Thumbnail must be 5 MB or smaller.");
      return;
    }

    setThumbUploadingId(thumbTargetId);
    try {
      const fd = new FormData();
      fd.append("thumbnail", file);
      const res = await fetch(`/api/media/${encodeURIComponent(thumbTargetId)}`, {
        method: "PATCH",
        body: fd,
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        pushToast("error", json.error || "Failed to update thumbnail.");
        return;
      }
      pushToast("success", "Attached thumbnail updated on Cloudflare R2!");
      await loadMedia();
    } catch {
      pushToast("error", "Network error while uploading thumbnail.");
    } finally {
      setThumbUploadingId(null);
      setThumbTargetId(null);
      if (thumbInputRef.current) thumbInputRef.current.value = "";
    }
  };

  const handleDeleteWithOtp = async (otpProof: string) => {
    if (!deletingItem) return;
    setDeleteBusy(true);
    try {
      const res = await fetch(`/api/media/${encodeURIComponent(deletingItem.id)}`, {
        method: "DELETE",
        headers: { "x-otp-proof": otpProof },
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        pushToast("error", json.error || "Failed to delete video.");
        return;
      }
      pushToast("success", `Deleted "${deletingItem.title}" from Cloudflare R2 & MongoDB.`);
      setDeletingItem(null);
      await loadMedia();
    } catch {
      pushToast("error", "Network error while deleting media asset.");
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Hidden input for quick per-card thumbnail replacement */}
      <input
        ref={thumbInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleThumbReplace(file);
        }}
      />

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Media Library
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Cloudflare R2 master videos with hover/click preview, attached thumbnails, and YouTube Shorts &amp; Video sync.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TabDataActions
            tabKey="media"
            tabLabel="Media Library"
            getExportData={() => ({
              cloudinaryReady,
              filters: { platformTab, statusFilter, langFilter, search },
              counts,
              items: items.map((it) => ({
                id: it.id,
                title: it.title,
                language: it.language,
                folder: it.folder,
                aspectRatio: it.aspectRatio,
                durationSec: it.durationSec,
                youtubeStatus: it.platformStatus.youtube.status,
                youtubeScheduledFor: it.platformStatus.youtube.scheduledFor || null,
                tiktokStatus: it.platformStatus.tiktok.status,
                facebookStatus: it.platformStatus.facebook.status,
                createdAt: it.createdAt,
              })),
            })}
            onNotice={(msg) => pushToast("success", msg)}
            disabled={loading}
          />
          <Badge variant={cloudinaryReady ? "success" : "warning"}>
            {cloudinaryReady ? "Cloudflare R2 Connected" : "Cloudflare R2 Keys Missing"}
          </Badge>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handleMigrateToR2()}
            disabled={migratingToR2}
            className={
              legacyMigrationCount > 0
                ? "border-amber-400 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-500/50 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25"
                : undefined
            }
            title="Auto-check and migrate any older Cloudinary videos & thumbnails into Cloudflare R2"
          >
            {migratingToR2 ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CloudUpload className="h-4 w-4" />
            )}
            <span>
              {migratingToR2
                ? "Migrating to R2..."
                : legacyMigrationCount > 0
                  ? `Migrate to R2 (${legacyMigrationCount})`
                  : "Check & Migrate to R2"}
            </span>
          </Button>
          <Button size="sm" onClick={() => setUploadOpen(true)} disabled={!cloudinaryReady}>
            <Plus className="h-4 w-4" />
            <span>Upload Video</span>
          </Button>
        </div>
      </div>

      {/* Temporary Legacy Cloudinary -> Cloudflare R2 Migration Banner */}
      {legacyMigrationCount > 0 ? (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-amber-500/40 dark:bg-amber-500/10">
          <div className="flex items-start gap-2.5">
            <CloudUpload className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="text-xs">
              <p className="font-semibold text-amber-900 dark:text-amber-200">
                {legacyMigrationCount} legacy Cloudinary video{legacyMigrationCount === 1 ? "" : "s"} found
              </p>
              <p className="text-amber-800/80 dark:text-amber-300/80">
                Click once to automatically transfer all older Cloudinary videos &amp; thumbnails into your Cloudflare R2 bucket and update database URLs.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            onClick={() => void handleMigrateToR2()}
            disabled={migratingToR2}
            className="shrink-0"
          >
            {migratingToR2 ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CloudUpload className="h-4 w-4" />
            )}
            <span>{migratingToR2 ? "Migrating to R2..." : `Migrate All to R2 (${legacyMigrationCount})`}</span>
          </Button>
        </div>
      ) : null}

      {/* Folder / Platform Tabs with Live Counts */}
      <Tabs<PlatformTab>
        value={platformTab}
        onChange={setPlatformTab}
        options={[
          { value: "all", label: "All", count: counts.all },
          { value: "youtube", label: "YouTube", count: counts.youtube },
          { value: "tiktok", label: "TikTok", count: counts.tiktok },
          { value: "facebook", label: "Facebook", count: counts.facebook },
        ]}
      />

      {/* Filter & Search Bar */}
      <Card>
        <CardContent className="flex flex-col gap-3 p-3.5 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              placeholder="Search videos by title, description, or tags..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 w-full rounded-lg border border-zinc-200 bg-white pr-3 pl-9 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by upload status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
            >
              <option value="all">Status: All ({counts.all})</option>
              <option value="not_uploaded">Not Uploaded ({counts.pending})</option>
              <option value="scheduled">Scheduled ({counts.scheduled})</option>
              <option value="uploaded">Uploaded ({counts.uploaded})</option>
              <option value="deleted">Deleted ({counts.deleted})</option>
            </select>

            <select
              aria-label="Filter by language"
              value={langFilter}
              onChange={(e) => setLangFilter(e.target.value as VideoLanguage | "all")}
              className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
            >
              <option value="all">Language: All</option>
              <option value="ur">UR · Urdu</option>
              <option value="en">EN · English</option>
              <option value="ar">AR · Arabic</option>
            </select>
          </div>
        </CardContent>
      </Card>

      {/* Video Cards Grid */}
      {loading ? (
        <Card>
          <CardContent className="flex items-center justify-center gap-2 py-14 text-xs text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading Media Library...</span>
          </CardContent>
        </Card>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Film className="h-5 w-5" />}
          title={counts.all === 0 ? "Your Media Library is empty" : "No videos match these filters"}
          description={
            counts.all === 0
              ? "Upload your first rendered MP4 video to Cloudflare R2 with an optional custom thumbnail, then publish directly as a YouTube Video or Short."
              : "Try resetting your search, platform tab, or status filter."
          }
          action={
            counts.all === 0 ? (
              <Button size="sm" onClick={() => setUploadOpen(true)} disabled={!cloudinaryReady}>
                <CloudUpload className="h-4 w-4" />
                <span>Upload Your First Video</span>
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setPlatformTab("all");
                  setStatusFilter("all");
                  setLangFilter("all");
                  setSearch("");
                }}
              >
                Reset Filters
              </Button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => {
            const rtl = isRtlText(item.title);
            const ytState = formatPlatformStatus(item.platformStatus.youtube.status);
            const ttState = formatPlatformStatus(item.platformStatus.tiktok.status);
            const fbState = formatPlatformStatus(item.platformStatus.facebook.status);
            const ytUploaded = item.platformStatus.youtube.status === "uploaded";
            const ytScheduled = item.platformStatus.youtube.status === "scheduled";

            return (
              <Card key={item.id} className="flex flex-col overflow-hidden">
                {/* Interactive Hover-to-Play + Click-to-Play Card Preview */}
                <MediaCardPreview
                  item={item}
                  isUploadingThumb={thumbUploadingId === item.id}
                  onChangeThumbnail={() => {
                    setThumbTargetId(item.id);
                    thumbInputRef.current?.click();
                  }}
                  onOpenPlayer={() => setPlayingItem(item)}
                />

                {/* Card Body */}
                <CardContent className="flex flex-1 flex-col justify-between gap-3.5 p-4">
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3
                        dir={rtl ? "rtl" : "ltr"}
                        className={cn(
                          "line-clamp-2 flex-1 text-sm font-semibold text-zinc-900 dark:text-zinc-100",
                          rtl && "font-urdu text-right",
                        )}
                      >
                        {item.title}
                      </h3>
                      <div className="flex shrink-0 items-center gap-0.5">
                        {item.platformStatus.youtube.url ? (
                          <a
                            href={item.platformStatus.youtube.url}
                            target="_blank"
                            rel="noreferrer"
                            title="Open on YouTube"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        ) : null}
                        <a
                          href={`/api/media/${encodeURIComponent(item.id)}/download`}
                          download={`${(item.title || "video").replace(/\.mp4$/i, "")}.mp4`}
                          title="Download MP4"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </a>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          title="Edit metadata"
                          onClick={() => setEditingItem(item)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                          title="Delete from Cloudinary & Library"
                          onClick={() => setDeletingItem(item)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>

                    {item.description ? (
                      <p
                        dir={isRtlText(item.description) ? "rtl" : "ltr"}
                        className={cn(
                          "line-clamp-2 text-xs text-zinc-500 dark:text-zinc-400",
                          isRtlText(item.description) && "font-urdu text-right",
                        )}
                      >
                        {item.description}
                      </p>
                    ) : null}

                    {/* Per-Platform Status Pills */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <Badge variant={ytState.variant}>YT: {ytState.label}</Badge>
                      <Badge variant={ttState.variant}>TT: {ttState.label}</Badge>
                      <Badge variant={fbState.variant}>FB: {fbState.label}</Badge>
                    </div>

                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Folder: <span className="capitalize">{item.folder}</span> · Added{" "}
                      {formatShortDate(item.createdAt)}
                    </p>
                  </div>

                  {/* Direct Action Buttons: Move to R2 (if legacy) + Upload to Public + YouTube Video/Short + TikTok/Facebook */}
                  <div className="space-y-1.5 border-t border-zinc-100 pt-3 dark:border-zinc-800/80">
                    {/cloudinary\.com/i.test(item.cloudinaryUrl || "") ||
                    /cloudinary\.com/i.test(item.thumbnailUrl || "") ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={migratingToR2}
                        onClick={() => void handleMigrateToR2()}
                        className="w-full border-amber-400 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-500/50 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25"
                      >
                        {migratingToR2 ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                        ) : (
                          <CloudUpload className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span>{migratingToR2 ? "Migrating to R2..." : "Move to Cloudflare R2"}</span>
                      </Button>
                    ) : null}

                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => setPublicPublishItem(item)}
                      className="w-full"
                    >
                      <Globe className="h-3.5 w-3.5 shrink-0" />
                      <span>Upload to Public</span>
                    </Button>

                    <div className="grid grid-cols-2 gap-1.5">
                      <Button
                        size="sm"
                        variant={ytUploaded || ytScheduled ? "secondary" : "secondary"}
                        onClick={() => setPublishYtTarget({ item, mode: "video" })}
                        className="px-2"
                      >
                        <Tv2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          {ytUploaded || ytScheduled ? "Re-upload YT" : "Upload Video"}
                        </span>
                      </Button>

                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setPublishYtTarget({ item, mode: "short" })}
                        className="px-2"
                      >
                        <Smartphone className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">Upload Short</span>
                      </Button>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setPlaceholderTarget({ platform: "tiktok", item })}
                      >
                        <PlaySquare className="h-3.5 w-3.5 shrink-0" />
                        <span>TikTok</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setPlaceholderTarget({ platform: "facebook", item })}
                      >
                        <Share2 className="h-3.5 w-3.5 shrink-0" />
                        <span>Facebook</span>
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Full Video Preview Player Modal (Click-to-Play with Audio) */}
      <MediaPlayerModal
        item={playingItem}
        onClose={() => setPlayingItem(null)}
        onPublishVideo={(item) => setPublishYtTarget({ item, mode: "video" })}
        onPublishShort={(item) => setPublishYtTarget({ item, mode: "short" })}
      />

      {/* Upload / Publish / Edit / Placeholder Modals */}
      <UploadMediaModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={(msg) => {
          pushToast("success", msg);
          void loadMedia();
        }}
        onError={(msg) => pushToast("error", msg)}
      />

      <PublishToYouTubeModal
        item={publishYtTarget?.item ?? null}
        mode={publishYtTarget?.mode ?? "video"}
        onClose={() => setPublishYtTarget(null)}
        onPublished={(msg) => {
          pushToast("success", msg);
          void loadMedia();
        }}
        onError={(msg) => pushToast("error", msg)}
      />

      <UploadToPublicModal
        item={publicPublishItem}
        onClose={() => setPublicPublishItem(null)}
        onPublished={(msg) => pushToast("success", msg)}
        onError={(msg) => pushToast("error", msg)}
      />

      <EditMediaModal
        item={editingItem}
        onClose={() => setEditingItem(null)}
        onSaved={(msg) => {
          pushToast("success", msg);
          void loadMedia();
        }}
        onError={(msg) => pushToast("error", msg)}
      />

      <PlatformPlaceholderModal
        target={placeholderTarget}
        onClose={() => setPlaceholderTarget(null)}
      />

      {/* OTP-Protected Delete Confirmation Modal */}
      <OtpConfirmModal
        open={Boolean(deletingItem)}
        onClose={() => !deleteBusy && setDeletingItem(null)}
        action="delete_video"
        targetId={deletingItem?.id || ""}
        title="Delete Video from Cloudinary & Library?"
        description={`Verify 6-digit Email OTP to permanently delete "${deletingItem?.title || ""}" from Cloudinary & MongoDB.`}
        confirmLabel="Verify & Delete"
        danger
        onVerified={handleDeleteWithOtp}
      />

      {/* Toast Stack */}
      {toasts.length > 0 ? (
        <div className="fixed right-4 bottom-4 z-50 flex max-w-sm flex-col gap-2">
          {toasts.map((t) => (
            <div
              key={t.id}
              role="status"
              className={cn(
                "flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs shadow-lg",
                t.type === "success" &&
                  "border-emerald-200 bg-white text-emerald-800 dark:border-emerald-500/30 dark:bg-zinc-950 dark:text-emerald-300",
                t.type === "error" &&
                  "border-red-200 bg-white text-red-800 dark:border-red-500/30 dark:bg-zinc-950 dark:text-red-300",
                t.type === "info" &&
                  "border-zinc-200 bg-white text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200",
              )}
            >
              {t.type === "error" ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <span className="flex-1 leading-relaxed">{t.message}</span>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
