"use client";

import {
  Check,
  Film,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Search,
  Smartphone,
  Tv2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { PickerMediaItem, PickerMediaKind } from "@/app/api/media/r2-picker/route";
import { VideoThumbnail } from "@/components/shared/VideoThumbnail";
import { Badge, Button, EmptyState, Modal } from "@/components/ui";
import { cn, formatDuration, formatShortDate } from "@/lib/utils";

export type MediaPickerFilter = "all" | "video" | "short" | "image";

export type SelectedR2Media = PickerMediaItem;

export interface MediaPickerModalProps {
  open: boolean;
  onClose: () => void;
  onSelect: (media: SelectedR2Media) => void;
  /** Optional channel ID to scope channel R2 folders to a specific owned channel */
  channelId?: string;
  /** Initial tab filter */
  defaultFilter?: MediaPickerFilter;
  /** If set, restricts visible tabs to only video/short or only image */
  accept?: "all" | "video" | "image";
  title?: string;
  description?: string;
  confirmLabel?: string;
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function kindBadgeLabel(kind: PickerMediaKind): string {
  if (kind === "short") return "Short";
  if (kind === "image") return "Image";
  return "Video";
}

export function MediaPickerModal({
  open,
  onClose,
  onSelect,
  channelId,
  defaultFilter,
  accept = "all",
  title = "Select from Cloudflare R2 Media",
  description = "Browse and search your uploaded videos, Shorts, thumbnails, and images stored in Cloudflare R2.",
  confirmLabel = "Select Media",
}: MediaPickerModalProps) {
  const initialTab: MediaPickerFilter =
    defaultFilter || (accept === "image" ? "image" : accept === "video" ? "video" : "all");

  const [filter, setFilter] = useState<MediaPickerFilter>(initialTab);
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<PickerMediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setFilter(initialTab);
      setSearch("");
      setSelectedId(null);
      setError(null);
    }
  }, [open, initialTab]);

  const loadItems = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      qs.set("type", filter === "video" && accept === "video" ? "video" : filter);
      if (search.trim()) qs.set("q", search.trim());
      if (channelId) qs.set("channelId", channelId);

      const res = await fetch(`/api/media/r2-picker?${qs.toString()}`, { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as {
        items?: PickerMediaItem[];
        error?: string;
      };
      if (!res.ok) {
        setError(json.error || "Failed to load Cloudflare R2 media.");
        setItems([]);
        return;
      }
      let next = json.items || [];
      if (accept === "video") {
        next = next.filter((i) => i.kind === "video" || i.kind === "short");
      } else if (accept === "image") {
        next = next.filter((i) => i.kind === "image");
      }
      setItems(next);
    } catch {
      setError("Network error while loading Cloudflare R2 media.");
    } finally {
      setLoading(false);
    }
  }, [open, filter, search, channelId, accept]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      void loadItems();
    }, search ? 200 : 0);
    return () => clearTimeout(t);
  }, [open, loadItems, search]);

  const selectedItem = items.find((i) => i.id === selectedId) || null;

  const filterButtons: Array<{ id: MediaPickerFilter; label: string }> =
    accept === "image"
      ? [{ id: "image", label: "Thumbnails & Images" }]
      : accept === "video"
        ? [
            { id: "video", label: "All Videos & Shorts" },
            { id: "short", label: "Shorts (9:16)" },
          ]
        : [
            { id: "all", label: "All" },
            { id: "video", label: "Videos" },
            { id: "short", label: "Shorts" },
            { id: "image", label: "Thumbnails / Images" },
          ];

  return (
    <Modal open={open} onClose={onClose} title={title} description={description} size="xl">
      <div className="space-y-4">
        {/* Top Search & Filter Bar */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by title, filename, folder, or tag..."
              className="h-9 w-full rounded-lg border border-zinc-200 bg-white pr-3 pl-9 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {filterButtons.map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilter(btn.id)}
                className={cn(
                  "rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                  filter === btn.id
                    ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                    : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-900",
                )}
              >
                {btn.label}
              </button>
            ))}

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void loadItems()}
              disabled={loading}
              title="Refresh Cloudflare R2 list"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            </Button>
          </div>
        </div>

        {error ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            {error}
          </div>
        ) : null}

        {/* Media Grid */}
        <div className="max-h-[420px] overflow-y-auto pr-1">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-14 text-xs text-zinc-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading your Cloudflare R2 media...</span>
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={accept === "image" ? <ImageIcon className="h-5 w-5" /> : <Film className="h-5 w-5" />}
              title="No matching R2 media found"
              description={
                search
                  ? "Try clearing your search or switching the filter tab."
                  : "Upload a video or image first, then select it here anytime."
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => {
                const isSelected = selectedId === item.id;
                const sizeLabel = formatFileSize(item.sizeBytes);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    onDoubleClick={() => {
                      onSelect(item);
                      onClose();
                    }}
                    className={cn(
                      "group relative flex flex-col overflow-hidden rounded-xl border text-left transition-all cursor-pointer",
                      isSelected
                        ? "border-zinc-900 ring-2 ring-zinc-900/20 dark:border-zinc-100 dark:ring-zinc-100/20"
                        : "border-zinc-200 hover:border-zinc-400 dark:border-zinc-800 dark:hover:border-zinc-600",
                    )}
                  >
                    {/* Preview */}
                    <div className="relative aspect-video w-full overflow-hidden bg-zinc-950">
                      {item.kind === "image" ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.thumbnailUrl || item.url}
                          alt={item.title}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                        />
                      ) : (
                        <VideoThumbnail
                          thumbnailUrl={item.thumbnailUrl}
                          videoUrl={item.url}
                          alt={item.title}
                          className="h-full w-full"
                        />
                      )}

                      {/* Kind badge */}
                      <div className="absolute top-2 left-2 flex items-center gap-1">
                        <span className="inline-flex items-center gap-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          {item.kind === "short" ? (
                            <Smartphone className="h-2.5 w-2.5" />
                          ) : item.kind === "image" ? (
                            <ImageIcon className="h-2.5 w-2.5" />
                          ) : (
                            <Tv2 className="h-2.5 w-2.5" />
                          )}
                          {kindBadgeLabel(item.kind)}
                        </span>
                      </div>

                      {/* Selected checkmark */}
                      {isSelected ? (
                        <span className="absolute top-2 right-2 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white shadow-sm">
                          <Check className="h-3.5 w-3.5" />
                        </span>
                      ) : null}

                      {/* Duration or Size */}
                      {item.durationSec > 0 || sizeLabel ? (
                        <span className="absolute right-2 bottom-2 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-white">
                          {item.durationSec > 0 ? formatDuration(item.durationSec) : sizeLabel}
                        </span>
                      ) : null}
                    </div>

                    {/* Metadata */}
                    <div className="flex flex-1 flex-col justify-between gap-1 bg-white p-2.5 dark:bg-zinc-900">
                      <p className="line-clamp-1 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {item.title}
                      </p>
                      <p className="truncate font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                        {item.filename}
                      </p>
                      <div className="mt-1 flex items-center justify-between gap-1.5 text-[10px] text-zinc-500 dark:text-zinc-400">
                        <Badge variant="neutral" className="text-[9px]">
                          {item.folder}
                        </Badge>
                        <span>{formatShortDate(item.createdAt)}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-col gap-2 border-t border-zinc-100 pt-3 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800/80">
          <div className="min-w-0 text-[11px] text-zinc-500 dark:text-zinc-400">
            {selectedItem ? (
              <span className="block truncate">
                Selected: <strong className="text-zinc-900 dark:text-zinc-100">{selectedItem.title}</strong>{" "}
                <code className="text-[10px]">({selectedItem.r2Key})</code>
              </span>
            ) : (
              <span>Click any item to select it, or double-click to choose immediately.</span>
            )}
          </div>
          <div className="flex items-center justify-end gap-2 shrink-0">
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!selectedItem}
              onClick={() => {
                if (selectedItem) {
                  onSelect(selectedItem);
                  onClose();
                }
              }}
            >
              <Check className="h-3.5 w-3.5" />
              <span>{confirmLabel}</span>
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
