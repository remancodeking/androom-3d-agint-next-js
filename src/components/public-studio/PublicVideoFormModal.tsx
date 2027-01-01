"use client";

import {
  AlertCircle,
  CloudUpload,
  Film,
  FolderSearch,
  Image as ImageIcon,
  Loader2,
  Save,
  Smartphone,
  Tv2,
} from "lucide-react";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import { HtmlArticleEditor } from "@/components/public-studio/HtmlArticleEditor";
import { MediaPickerModal } from "@/components/shared/MediaPickerModal";
import { Button, Input, Modal, Select } from "@/components/ui";
import { cn, formatDuration } from "@/lib/utils";
import type {
  PublicAspectRatio,
  PublicVideoStatus,
  PublicVideoType,
} from "@/models/PublicVideo";

export interface StudioPlaylistOption {
  id: string;
  title: string;
  description: string;
  isPublic: boolean;
  videoCount: number;
}

export interface StudioPublicVideoRow {
  id: string;
  slug: string;
  title: string;
  articleContent: string;
  articleSnippet: string;
  readingMinutes: number;
  videoType: PublicVideoType;
  aspectRatio: PublicAspectRatio;
  r2VideoKey: string;
  videoUrl: string;
  publicStreamUrl: string;
  thumbnailUrl: string;
  publicThumbnailUrl: string;
  thumbnailR2Key: string;
  durationSec: number;
  playlistId: string | null;
  playlistTitle: string | null;
  playlistOrder: number;
  status: PublicVideoStatus;
  isPublic: boolean;
  viewsCount: number;
  likesCount: number;
  commentsCount: number;
  visitorCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PublicVideoFormModalProps {
  open: boolean;
  channelId: string;
  channelName: string;
  channelR2Folder: string;
  editing: StudioPublicVideoRow | null;
  playlists: StudioPlaylistOption[];
  onClose: () => void;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}

export function PublicVideoFormModal({
  open,
  channelId,
  channelName,
  channelR2Folder,
  editing,
  playlists,
  onClose,
  onSaved,
  onError,
}: PublicVideoFormModalProps) {
  const videoFileRef = useRef<HTMLInputElement>(null);
  const thumbFileRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState("");
  const [videoType, setVideoType] = useState<PublicVideoType>("video");
  const [aspectRatio, setAspectRatio] = useState<PublicAspectRatio>("16:9");
  const [videoUrl, setVideoUrl] = useState("");
  const [r2VideoKey, setR2VideoKey] = useState("");
  const [thumbnailUrl, setThumbnailUrl] = useState("");
  const [thumbnailR2Key, setThumbnailR2Key] = useState("");
  const [durationSec, setDurationSec] = useState<number>(0);
  const [playlistId, setPlaylistId] = useState("");
  const [playlistOrder, setPlaylistOrder] = useState<number>(0);
  const [articleContent, setArticleContent] = useState("");
  const [status, setStatus] = useState<PublicVideoStatus>("published");
  const [articleError, setArticleError] = useState<string | null>(null);
  const [r2PickerMode, setR2PickerMode] = useState<"video" | "image" | null>(null);

  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadingThumb, setUploadingThumb] = useState(false);
  const [saving, setSaving] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setInlineError(null);
    setArticleError(null);
    setR2PickerMode(null);
    if (editing) {
      setTitle(editing.title);
      setVideoType(editing.videoType || "video");
      setAspectRatio(editing.aspectRatio || (editing.videoType === "short" ? "9:16" : "16:9"));
      setVideoUrl(editing.publicStreamUrl || editing.videoUrl);
      setR2VideoKey(editing.r2VideoKey);
      setThumbnailUrl(editing.publicThumbnailUrl || editing.thumbnailUrl);
      setThumbnailR2Key(editing.thumbnailR2Key);
      setDurationSec(editing.durationSec);
      setPlaylistId(editing.playlistId || "");
      setPlaylistOrder(editing.playlistOrder || 0);
      setArticleContent(editing.articleContent || "");
      setStatus(editing.status);
    } else {
      setTitle("");
      setVideoType("video");
      setAspectRatio("16:9");
      setVideoUrl("");
      setR2VideoKey("");
      setThumbnailUrl("");
      setThumbnailR2Key("");
      setDurationSec(0);
      setPlaylistId("");
      setPlaylistOrder(0);
      setArticleContent("");
      setStatus("published");
    }
  }, [open, editing]);

  const probeLocalVideoMetadata = (file: File) => {
    try {
      const objUrl = URL.createObjectURL(file);
      const vid = document.createElement("video");
      vid.preload = "metadata";
      vid.src = objUrl;
      vid.onloadedmetadata = () => {
        if (Number.isFinite(vid.duration) && vid.duration > 0) {
          setDurationSec(Math.round(vid.duration));
        }
        if (vid.videoWidth > 0 && vid.videoHeight > 0) {
          if (vid.videoHeight > vid.videoWidth) {
            setAspectRatio("9:16");
          } else if (vid.videoWidth === vid.videoHeight) {
            setAspectRatio("1:1");
          } else {
            setAspectRatio("16:9");
          }
        }
        URL.revokeObjectURL(objUrl);
      };
      vid.onerror = () => URL.revokeObjectURL(objUrl);
    } catch {
      // Ignore metadata probe errors
    }
  };

  const uploadToChannelR2 = async (file: File, kind: "video" | "short" | "thumbnail") => {
    setInlineError(null);
    if (kind === "thumbnail") setUploadingThumb(true);
    else {
      setUploadingVideo(true);
      probeLocalVideoMetadata(file);
    }

    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("channelId", channelId);
      fd.append("kind", kind);
      if (kind === "thumbnail" && thumbnailR2Key) {
        fd.append("replaceOldKey", thumbnailR2Key);
      } else if (kind !== "thumbnail" && r2VideoKey) {
        fd.append("replaceOldKey", r2VideoKey);
      }

      const res = await fetch("/api/studio/r2-upload", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        public_url?: string;
        secure_url?: string;
        key?: string;
      };
      if (!res.ok || !json.key) {
        setInlineError(json.error || `Failed to upload ${kind} to Cloudflare R2.`);
        return;
      }

      const url = json.public_url || json.secure_url || "";
      if (kind === "thumbnail") {
        setThumbnailUrl(url);
        setThumbnailR2Key(json.key);
      } else {
        setVideoUrl(url);
        setR2VideoKey(json.key);
        if (!title.trim()) {
          setTitle(file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
        }
      }
    } catch {
      setInlineError(`Network error uploading ${kind} to R2.`);
    } finally {
      if (kind === "thumbnail") setUploadingThumb(false);
      else setUploadingVideo(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInlineError(null);
    setArticleError(null);

    if (!title.trim()) {
      setInlineError("Video title is required.");
      return;
    }
    if (!videoUrl.trim() && !r2VideoKey.trim()) {
      setInlineError("Upload a video to your channel's R2 folder or select one from Cloudflare R2.");
      return;
    }
    const strippedArticle = articleContent
      .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .trim();
    const hasImg = /<img\s[^>]*src=["'][^"']+["']/i.test(articleContent);
    if (status === "published" && !strippedArticle && !hasImg) {
      const msg = "Companion article is required before publishing. Write an article or switch status to Draft.";
      setArticleError(msg);
      setInlineError(msg);
      return;
    }

    setSaving(true);
    try {
      const endpoint = editing
        ? `/api/studio/public-videos/${encodeURIComponent(editing.id)}`
        : "/api/studio/public-videos";
      const method = editing ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelId,
          title: title.trim(),
          videoType,
          aspectRatio,
          videoUrl: videoUrl.trim(),
          r2VideoKey: r2VideoKey.trim(),
          thumbnailUrl: thumbnailUrl.trim(),
          thumbnailR2Key: thumbnailR2Key.trim(),
          durationSec: Number(durationSec || 0),
          playlistId: videoType === "video" ? playlistId || null : null,
          playlistOrder: Number(playlistOrder || 0),
          articleContent,
          status,
        }),
      });

      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = json.error || "Failed to save video.";
        setInlineError(msg);
        onError(msg);
        return;
      }

      onSaved(
        editing
          ? `Updated "${title.trim()}".`
          : `Created ${videoType === "short" ? "Short" : "Video"} "${title.trim()}" (${status}).`,
      );
      onClose();
    } catch {
      const msg = "Network error while saving video.";
      setInlineError(msg);
      onError(msg);
    } finally {
      setSaving(false);
    }
  };

  const targetR2FolderPreview =
    videoType === "short"
      ? `channels/${channelR2Folder}/shorts/`
      : `channels/${channelR2Folder}/videos/`;

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title={editing ? "Edit Public Video / Short" : `Upload to ${channelName}`}
      description={`Uploads directly into Cloudflare R2: ${targetR2FolderPreview}`}
      className="max-w-2xl"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            size="sm"
            type="submit"
            form="studio-public-video-form"
            disabled={saving || uploadingVideo || uploadingThumb}
          >
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                <span>{editing ? "Save Changes" : "Publish / Save"}</span>
              </>
            )}
          </Button>
        </>
      }
    >
      <form id="studio-public-video-form" onSubmit={handleSubmit} className="space-y-4">
        {inlineError ? (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{inlineError}</span>
          </div>
        ) : null}

        {/* Format Selector: Long Video vs Short */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-800 dark:bg-zinc-950">
            <button
              type="button"
              disabled={saving || uploadingVideo}
              onClick={() => {
                setVideoType("video");
                setAspectRatio("16:9");
              }}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                videoType === "video"
                  ? "bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50"
                  : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400",
              )}
            >
              <Tv2 className="h-3.5 w-3.5" />
              <span>Long Video (16:9)</span>
            </button>
            <button
              type="button"
              disabled={saving || uploadingVideo}
              onClick={() => {
                setVideoType("short");
                setAspectRatio("9:16");
              }}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                videoType === "short"
                  ? "bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50"
                  : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400",
              )}
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span>Short (9:16 Vertical)</span>
            </button>
          </div>

          <span className="font-mono text-[10px] text-zinc-500">
            R2: {targetR2FolderPreview}
          </span>
        </div>

        {/* Title */}
        <Input
          id="pv-title"
          label="Title *"
          placeholder={
            videoType === "short"
              ? "e.g., How an MCB Trips in 0.03 Seconds"
              : "e.g., Inside an AI Data Center: What Happens in 1 Second?"
          }
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={saving}
          required
        />

        {/* Direct Per-Channel Cloudflare R2 Upload */}
        <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              <Film className="h-3.5 w-3.5 text-sky-500" />
              <span>Cloudflare R2 Media Files</span>
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                ref={videoFileRef}
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void uploadToChannelR2(f, videoType === "short" ? "short" : "video");
                }}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-8 px-2.5 text-xs"
                disabled={uploadingVideo || saving}
                onClick={() => videoFileRef.current?.click()}
              >
                {uploadingVideo ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CloudUpload className="h-3.5 w-3.5" />
                )}
                <span>
                  {uploadingVideo
                    ? "Uploading to R2..."
                    : videoType === "short"
                      ? "Upload Short MP4"
                      : "Upload Video MP4"}
                </span>
              </Button>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-8 px-2.5 text-xs"
                disabled={uploadingVideo || saving}
                onClick={() => setR2PickerMode("video")}
              >
                <FolderSearch className="h-3.5 w-3.5" />
                <span>Select Video from R2</span>
              </Button>

              <input
                ref={thumbFileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void uploadToChannelR2(f, "thumbnail");
                }}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-8 px-2.5 text-xs"
                disabled={uploadingThumb || saving}
                onClick={() => thumbFileRef.current?.click()}
              >
                {uploadingThumb ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ImageIcon className="h-3.5 w-3.5" />
                )}
                <span>{uploadingThumb ? "Uploading..." : "Upload Thumbnail"}</span>
              </Button>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-8 px-2.5 text-xs"
                disabled={uploadingThumb || saving}
                onClick={() => setR2PickerMode("image")}
              >
                <FolderSearch className="h-3.5 w-3.5" />
                <span>Select Thumbnail from R2</span>
              </Button>
            </div>
          </div>

          {/* Live Thumbnail & Key Preview */}
          {thumbnailUrl || r2VideoKey ? (
            <div className="flex flex-col gap-2.5 rounded-lg border border-zinc-200/80 bg-white p-2.5 sm:flex-row sm:items-center dark:border-zinc-800 dark:bg-zinc-950">
              {thumbnailUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={thumbnailUrl}
                  alt="Thumbnail preview"
                  className={cn(
                    "shrink-0 rounded border border-zinc-200 object-cover dark:border-zinc-800",
                    videoType === "short" ? "h-20 w-12" : "h-14 w-24",
                  )}
                />
              ) : null}
              <div className="min-w-0 flex-1 space-y-1 text-[11px] text-zinc-600 dark:text-zinc-400">
                {r2VideoKey ? (
                  <p className="truncate font-mono">
                    <strong className="text-zinc-800 dark:text-zinc-200">Video Key:</strong>{" "}
                    {r2VideoKey}
                  </p>
                ) : null}
                {thumbnailR2Key ? (
                  <p className="truncate font-mono">
                    <strong className="text-zinc-800 dark:text-zinc-200">Thumb Key:</strong>{" "}
                    {thumbnailR2Key}
                  </p>
                ) : null}
                {durationSec > 0 ? (
                  <p>Detected duration: {formatDuration(durationSec)}</p>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <Input
              id="pv-video-url"
              label="Video Stream URL *"
              placeholder="/api/public/media?key=channels/..."
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              disabled={saving}
            />
            <Input
              id="pv-thumb-url"
              label="Thumbnail URL"
              placeholder="/api/public/media?key=channels/..."
              value={thumbnailUrl}
              onChange={(e) => setThumbnailUrl(e.target.value)}
              disabled={saving}
            />
          </div>
        </div>

        {/* Status, Playlist, Duration */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Select
            id="pv-status"
            label="Visibility Status"
            value={status}
            onChange={(e) => setStatus(e.target.value as PublicVideoStatus)}
            disabled={saving}
          >
            <option value="published">Published (Public)</option>
            <option value="draft">Draft (Private)</option>
            <option value="unlisted">Unlisted (Direct Link)</option>
          </Select>

          {videoType === "video" ? (
            <Select
              id="pv-playlist"
              label="Playlist / Series"
              value={playlistId}
              onChange={(e) => setPlaylistId(e.target.value)}
              disabled={saving}
            >
              <option value="">Standalone Video</option>
              {playlists.map((pl) => (
                <option key={pl.id} value={pl.id}>
                  {pl.title} ({pl.videoCount})
                </option>
              ))}
            </Select>
          ) : (
            <Select
              id="pv-aspect"
              label="Aspect Ratio"
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as PublicAspectRatio)}
              disabled={saving}
            >
              <option value="9:16">9:16 Vertical</option>
              <option value="1:1">1:1 Square</option>
            </Select>
          )}

          <Input
            id="pv-duration"
            label="Duration (seconds)"
            type="number"
            min={0}
            value={String(durationSec)}
            onChange={(e) => setDurationSec(Math.max(0, Number(e.target.value) || 0))}
            disabled={saving}
          />
        </div>

        {/* Required Full HTML Companion Article Editor */}
        <HtmlArticleEditor
          value={articleContent}
          onChange={(html) => {
            setArticleContent(html);
            if (articleError) setArticleError(null);
          }}
          channelId={channelId}
          channelR2Folder={channelR2Folder}
          required={status === "published"}
          error={articleError}
        />
      </form>

      <MediaPickerModal
        open={r2PickerMode !== null}
        onClose={() => setR2PickerMode(null)}
        channelId={channelId}
        accept={r2PickerMode === "image" ? "image" : "video"}
        defaultFilter={
          r2PickerMode === "image" ? "image" : videoType === "short" ? "short" : "video"
        }
        title={
          r2PickerMode === "image"
            ? "Select Thumbnail from Cloudflare R2"
            : "Select Video / Short from Cloudflare R2"
        }
        confirmLabel={r2PickerMode === "image" ? "Use Thumbnail" : "Use Video"}
        onSelect={(media) => {
          if (r2PickerMode === "image") {
            setThumbnailUrl(media.publicUrl || media.url);
            setThumbnailR2Key(media.r2Key);
          } else {
            setVideoUrl(media.publicUrl || media.url);
            setR2VideoKey(media.r2Key);
            if (media.durationSec > 0) setDurationSec(media.durationSec);
            if (media.kind === "short") {
              setVideoType("short");
              setAspectRatio("9:16");
            }
            if (media.thumbnailUrl && !thumbnailUrl) {
              setThumbnailUrl(media.thumbnailUrl);
            }
            if (!title.trim() && media.title) {
              setTitle(media.title);
            }
          }
        }}
      />
    </Modal>
  );
}
