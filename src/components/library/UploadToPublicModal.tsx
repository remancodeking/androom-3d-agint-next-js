"use client";

import {
  Camera,
  CheckCircle2,
  Globe,
  ImagePlus,
  Loader2,
  Smartphone,
  Tv2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { VideoThumbnail } from "@/components/shared/VideoThumbnail";
import { Button, Input, Modal, Textarea } from "@/components/ui";
import { SITE_CONFIG } from "@/config/siteConfig";
import { captureVideoFrameAsFile } from "@/lib/video-frame";
import type { MediaLibraryItem } from "./types";

interface StudioChannelOption {
  id: string;
  handle: string;
  displayName: string;
  r2Folder: string;
  avatarUrl: string;
}

interface StudioPlaylistOption {
  id: string;
  title: string;
}

export interface UploadToPublicModalProps {
  item: MediaLibraryItem | null;
  onClose: () => void;
  onPublished: (message: string) => void;
  onError: (message: string) => void;
}

export function UploadToPublicModal({
  item,
  onClose,
  onPublished,
  onError,
}: UploadToPublicModalProps) {
  const thumbInputRef = useRef<HTMLInputElement>(null);

  const [loadingChannels, setLoadingChannels] = useState(false);
  const [channels, setChannels] = useState<StudioChannelOption[]>([]);
  const [playlists, setPlaylists] = useState<StudioPlaylistOption[]>([]);
  const [selectedChannelId, setSelectedChannelId] = useState("");

  const [title, setTitle] = useState("");
  const [articleContent, setArticleContent] = useState("");
  const [videoType, setVideoType] = useState<"video" | "short">("video");
  const [playlistId, setPlaylistId] = useState("");
  const [status, setStatus] = useState<"published" | "draft" | "unlisted">("published");

  const [thumbnailUrl, setThumbnailUrl] = useState("");
  const [thumbnailR2Key, setThumbnailR2Key] = useState("");
  const [uploadingThumb, setUploadingThumb] = useState(false);
  const [capturingFrame, setCapturingFrame] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Reset form when item opens
  useEffect(() => {
    if (!item) return;
    setTitle(item.title || "");
    setArticleContent(item.description || "");
    setVideoType(item.aspectRatio === "9:16" ? "short" : "video");
    setPlaylistId("");
    setStatus("published");
    setThumbnailUrl(item.thumbnailUrl || "");
    setThumbnailR2Key(item.thumbnailPublicId || "");

    let cancelled = false;
    setLoadingChannels(true);
    fetch("/api/studio/public-videos", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          json: {
            channels?: StudioChannelOption[];
            profile?: StudioChannelOption;
            playlists?: StudioPlaylistOption[];
          } | null,
        ) => {
          if (cancelled || !json) return;
          const list = json.channels || (json.profile ? [json.profile] : []);
          setChannels(list);
          setSelectedChannelId(json.profile?.id || list[0]?.id || "");
          setPlaylists(json.playlists || []);
        },
      )
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoadingChannels(false);
      });

    return () => {
      cancelled = true;
    };
  }, [item]);

  // Reload playlists when selected Vidbrix channel changes
  useEffect(() => {
    if (!item || !selectedChannelId) return;
    let cancelled = false;
    fetch(`/api/studio/public-videos?channelId=${encodeURIComponent(selectedChannelId)}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { playlists?: StudioPlaylistOption[] } | null) => {
        if (cancelled || !json) return;
        setPlaylists(json.playlists || []);
        setPlaylistId("");
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [item, selectedChannelId]);

  const uploadThumbnailFile = async (file: File) => {
    if (!selectedChannelId) {
      onError("Please select a Vidbrix channel first.");
      return;
    }
    setUploadingThumb(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("kind", "thumbnail");
      fd.append("channelId", selectedChannelId);
      const res = await fetch("/api/studio/r2-upload", { method: "POST", body: fd });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        key?: string;
        r2Key?: string;
        public_url?: string;
        publicUrl?: string;
        secure_url?: string;
      };
      const uploadedKey = json.key || json.r2Key || "";
      if (!res.ok || !uploadedKey) {
        onError(json.error || "Thumbnail upload failed.");
        return;
      }
      setThumbnailR2Key(uploadedKey);
      setThumbnailUrl(
        json.public_url ||
          json.publicUrl ||
          json.secure_url ||
          `/api/public/media?key=${encodeURIComponent(uploadedKey)}`,
      );
    } catch {
      onError("Network error while uploading thumbnail.");
    } finally {
      setUploadingThumb(false);
      if (thumbInputRef.current) thumbInputRef.current.value = "";
    }
  };

  const handleCapture2_5sFrame = async () => {
    if (!item) return;
    setCapturingFrame(true);
    try {
      const streamUrl = item.cloudinaryPublicId
        ? `/api/public/media?key=${encodeURIComponent(item.cloudinaryPublicId)}`
        : item.cloudinaryUrl;
      const file = await captureVideoFrameAsFile(streamUrl, 2.5, `${item.slug || "frame"}-thumb.jpg`);
      if (!file) {
        onError("Auto frame capture is unavailable for this source. Upload an image or leave blank for automatic 2.5s player preview.");
        return;
      }
      await uploadThumbnailFile(file);
    } finally {
      setCapturingFrame(false);
    }
  };

  const handlePublish = async () => {
    if (!item) return;
    if (!selectedChannelId) {
      onError("Please select a Vidbrix channel.");
      return;
    }
    if (!title.trim()) {
      onError("Please enter a video title.");
      return;
    }

    const isExternalLegacyVideo =
      /^https?:\/\//i.test(item.cloudinaryUrl || "") &&
      !(item.cloudinaryUrl || "").includes("/api/media/r2-file") &&
      !(item.cloudinaryUrl || "").includes("/api/public/media");

    setSubmitting(true);
    try {
      const res = await fetch("/api/studio/public-videos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelId: selectedChannelId,
          title: title.trim(),
          articleContent: articleContent.trim(),
          videoType,
          aspectRatio: videoType === "short" ? "9:16" : "16:9",
          r2VideoKey: isExternalLegacyVideo ? "" : item.cloudinaryPublicId || "",
          videoUrl: item.cloudinaryUrl || "",
          thumbnailUrl: thumbnailUrl.trim(),
          thumbnailR2Key: thumbnailR2Key.trim(),
          durationSec: item.durationSec || 0,
          playlistId: playlistId || null,
          status,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        video?: { slug?: string; videoType?: string };
      };
      if (!res.ok) {
        onError(json.error || `Failed to publish to ${SITE_CONFIG.name}.`);
        return;
      }
      const chName =
        channels.find((c) => c.id === selectedChannelId)?.displayName || SITE_CONFIG.name;
      onPublished(
        `Published "${title.trim()}" to ${chName} (${status}) on ${SITE_CONFIG.name}!`,
      );
      onClose();
    } catch {
      onError(`Network error while publishing to ${SITE_CONFIG.name}.`);
    } finally {
      setSubmitting(false);
    }
  };

  const previewStreamUrl = item
    ? /^https?:\/\//i.test(item.cloudinaryUrl || "") &&
      !(item.cloudinaryUrl || "").includes("/api/media/r2-file") &&
      !(item.cloudinaryUrl || "").includes("/api/public/media")
      ? item.cloudinaryUrl
      : item.cloudinaryPublicId
        ? `/api/media/r2-file?key=${encodeURIComponent(item.cloudinaryPublicId)}`
        : item.cloudinaryUrl
    : "";

  return (
    <Modal
      open={Boolean(item)}
      onClose={() => !submitting && onClose()}
      title={`Upload to ${SITE_CONFIG.name} Public`}
      description={`Publish this Media Library video directly to one of your ${SITE_CONFIG.name} (${SITE_CONFIG.domain}) channels.`}
      className="max-w-2xl"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={() => void handlePublish()}
            disabled={submitting || loadingChannels || !selectedChannelId}
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Globe className="h-4 w-4" />
            )}
            <span>{submitting ? "Publishing..." : `Publish to ${SITE_CONFIG.name}`}</span>
          </Button>
        </>
      }
    >
      {item ? (
        <div className="space-y-4">
          <input
            ref={thumbInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void uploadThumbnailFile(file);
            }}
          />

          {/* Channel Selector + Thumbnail Live Preview */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <p className="mb-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Thumbnail Preview
              </p>
              <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
                <VideoThumbnail
                  thumbnailUrl={thumbnailUrl}
                  videoUrl={previewStreamUrl}
                  alt={title || item.title}
                />
                {!thumbnailUrl ? (
                  <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">
                    Auto 2.5s frame
                  </span>
                ) : (
                  <span className="pointer-events-none absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded bg-emerald-600/90 px-1.5 py-0.5 text-[10px] font-medium text-white">
                    <CheckCircle2 className="h-2.5 w-2.5" />
                    Custom
                  </span>
                )}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={uploadingThumb || capturingFrame}
                  onClick={() => thumbInputRef.current?.click()}
                  className="flex-1 text-[11px]"
                >
                  {uploadingThumb ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="h-3.5 w-3.5" />
                  )}
                  <span>Upload</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={uploadingThumb || capturingFrame}
                  onClick={() => void handleCapture2_5sFrame()}
                  className="flex-1 text-[11px]"
                  title="Capture frame at 2.5 seconds and upload to R2"
                >
                  {capturingFrame ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Camera className="h-3.5 w-3.5" />
                  )}
                  <span>2.5s Frame</span>
                </Button>
              </div>
            </div>

            <div className="space-y-3 sm:col-span-7">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Target {SITE_CONFIG.name} Channel
                </label>
                {loadingChannels ? (
                  <div className="flex h-9 items-center gap-2 rounded-lg border border-zinc-200 px-3 text-xs text-zinc-500 dark:border-zinc-800">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Loading your channels...</span>
                  </div>
                ) : (
                  <select
                    value={selectedChannelId}
                    onChange={(e) => setSelectedChannelId(e.target.value)}
                    className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-sm text-zinc-900 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                  >
                    {channels.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.displayName} (@{ch.handle})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setVideoType("video")}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    videoType === "video"
                      ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                      : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
                  }`}
                >
                  <Tv2 className="h-3.5 w-3.5" />
                  <span>Long Video (16:9)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVideoType("short")}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    videoType === "short"
                      ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                      : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>Short (9:16)</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Playlist
                  </label>
                  <select
                    value={playlistId}
                    onChange={(e) => setPlaylistId(e.target.value)}
                    className="h-9 rounded-lg border border-zinc-200 bg-white px-2 text-xs text-zinc-900 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                  >
                    <option value="">No Playlist</option>
                    {playlists.map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pl.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Visibility Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) =>
                      setStatus(e.target.value as "published" | "draft" | "unlisted")
                    }
                    className="h-9 rounded-lg border border-zinc-200 bg-white px-2 text-xs text-zinc-900 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                  >
                    <option value="published">Published (Live on {SITE_CONFIG.name})</option>
                    <option value="draft">Draft (Private)</option>
                    <option value="unlisted">Unlisted (Direct Link Only)</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          <Input
            label="Public Video Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Enter title for Vidbrix viewers..."
            required
          />

          <Textarea
            label="Article / Description"
            rows={5}
            value={articleContent}
            onChange={(e) => setArticleContent(e.target.value)}
            placeholder="Write the companion essay, breakdown notes, or description..."
          />
        </div>
      ) : null}
    </Modal>
  );
}
