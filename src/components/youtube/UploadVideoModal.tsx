"use client";

import {
  AlertCircle,
  CloudUpload,
  Eye,
  FolderSearch,
  Image as ImageIcon,
  Loader2,
  Play,
  Smartphone,
  Tv2,
  X,
} from "lucide-react";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import { MediaPickerModal, type SelectedR2Media } from "@/components/shared/MediaPickerModal";
import { Button, Input, Modal, Select } from "@/components/ui";
import { cn, formatDuration, isRtlText } from "@/lib/utils";
import { formatBytes, YOUTUBE_CATEGORIES } from "./constants";

export interface UploadVideoModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export function UploadVideoModal({
  open,
  onClose,
  onSuccess,
  onError,
}: UploadVideoModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const thumbInputRef = useRef<HTMLInputElement>(null);

  const [sourceMode, setSourceMode] = useState<"file" | "r2">("file");
  const [file, setFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [fileDurationSec, setFileDurationSec] = useState<number | null>(null);
  const [fileOrientation, setFileOrientation] = useState<"short" | "long" | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [selectedR2Video, setSelectedR2Video] = useState<SelectedR2Media | null>(null);
  const [selectedR2Thumb, setSelectedR2Thumb] = useState<SelectedR2Media | null>(null);
  const [pickerMode, setPickerMode] = useState<"video" | "image" | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [categoryId, setCategoryId] = useState("28");
  const [privacyStatus, setPrivacyStatus] = useState<"private" | "unlisted" | "public">("private");
  const [publishAt, setPublishAt] = useState("");
  const [madeForKids, setMadeForKids] = useState(false);

  const [thumbnail, setThumbnail] = useState<File | null>(null);
  const [thumbPreview, setThumbPreview] = useState<string | null>(null);

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [phaseLabel, setPhaseLabel] = useState("");
  const [inlineError, setInlineError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
      if (thumbPreview) URL.revokeObjectURL(thumbPreview);
    };
  }, [videoPreviewUrl, thumbPreview]);

  const resetForm = () => {
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    if (thumbPreview) URL.revokeObjectURL(thumbPreview);
    setFile(null);
    setVideoPreviewUrl(null);
    setFileDurationSec(null);
    setFileOrientation(null);
    setSelectedR2Video(null);
    setSelectedR2Thumb(null);
    setPickerMode(null);
    setTitle("");
    setDescription("");
    setTags("");
    setCategoryId("28");
    setPrivacyStatus("private");
    setPublishAt("");
    setMadeForKids(false);
    setThumbnail(null);
    setThumbPreview(null);
    setUploadProgress(0);
    setPhaseLabel("");
    setInlineError(null);
  };

  const handleClose = () => {
    if (uploading) return;
    resetForm();
    onClose();
  };

  const inspectPickedFile = (picked: File) => {
    setInlineError(null);
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    const objectUrl = URL.createObjectURL(picked);
    setFile(picked);
    setVideoPreviewUrl(objectUrl);
    setFileOrientation(null);
    if (!title.trim()) {
      const base = picked.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");
      setTitle(base.slice(0, 100));
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) inspectPickedFile(dropped);
  };

  const handleThumbChange = (picked: File | null) => {
    if (thumbPreview) URL.revokeObjectURL(thumbPreview);
    if (!picked) {
      setThumbnail(null);
      setThumbPreview(null);
      return;
    }
    if (picked.size > 2 * 1024 * 1024) {
      setInlineError("Custom thumbnail must be 2 MB or smaller.");
      return;
    }
    setThumbnail(picked);
    setSelectedR2Thumb(null);
    setThumbPreview(URL.createObjectURL(picked));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInlineError(null);

    if (!title.trim()) {
      setInlineError("Please enter a video title.");
      return;
    }
    if (sourceMode === "file" && !file) {
      setInlineError("Please select an MP4/MOV/WebM video file to upload.");
      return;
    }
    if (sourceMode === "r2" && !selectedR2Video) {
      setInlineError("Please select a video from your Cloudflare R2 Media Library.");
      return;
    }

    const fd = new FormData();
    if (sourceMode === "file" && file) {
      fd.append("file", file);
    } else if (selectedR2Video) {
      fd.append("videoUrl", selectedR2Video.url);
    }
    fd.append("title", title.trim());
    fd.append("description", description.trim());
    fd.append("tags", tags);
    fd.append("categoryId", categoryId);
    fd.append("privacyStatus", publishAt ? "private" : privacyStatus);
    if (publishAt) fd.append("publishAt", publishAt);
    fd.append("selfDeclaredMadeForKids", String(madeForKids));
    if (thumbnail) {
      fd.append("thumbnail", thumbnail);
    } else if (selectedR2Thumb) {
      fd.append("thumbnailUrl", selectedR2Thumb.url);
      fd.append("thumbnailR2Key", selectedR2Thumb.r2Key);
    }

    setUploading(true);
    setUploadProgress(5);
    setPhaseLabel("Transferring video to server...");

    try {
      const result = await new Promise<{
        ok: boolean;
        status: number;
        data: {
          ok?: boolean;
          title?: string;
          thumbnailWarning?: string | null;
          unverifiedLockNote?: string | null;
          error?: string;
        };
      }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/youtube/videos/upload");

        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) {
            const pct = Math.min(82, Math.max(8, Math.round((ev.loaded / ev.total) * 82)));
            setUploadProgress(pct);
            if (pct >= 80) {
              setPhaseLabel("Uploading to YouTube Data API v3...");
            }
          }
        };

        xhr.onload = () => {
          setUploadProgress(100);
          try {
            const parsed = JSON.parse(xhr.responseText || "{}");
            resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, data: parsed });
          } catch {
            resolve({
              ok: false,
              status: xhr.status,
              data: { error: `Upload failed with HTTP ${xhr.status}` },
            });
          }
        };

        xhr.onerror = () => reject(new Error("Network error while uploading video."));
        xhr.send(fd);
      });

      if (!result.ok) {
        const msg = result.data.error || "Failed to upload video to YouTube.";
        setInlineError(msg);
        onError(msg);
        return;
      }

      const extras = [result.data.thumbnailWarning, result.data.unverifiedLockNote]
        .filter(Boolean)
        .join(" ");
      onSuccess(
        `Uploaded "${result.data.title || title.trim()}" to YouTube!${extras ? ` ${extras}` : ""}`,
      );
      resetForm();
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Upload failed.";
      setInlineError(msg);
      onError(msg);
    } finally {
      setUploading(false);
    }
  };

  const titleRtl = isRtlText(title);
  const descRtl = isRtlText(description);

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Upload Video / Short to YouTube"
      description="Resumable upload via YouTube Data API v3 (videos.insert + optional thumbnails.set)."
      className="max-w-2xl"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={handleClose} disabled={uploading}>
            Cancel
          </Button>
          <Button size="sm" type="submit" form="yt-upload-form" disabled={uploading}>
            {uploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Uploading ({uploadProgress}%)...</span>
              </>
            ) : (
              <>
                <CloudUpload className="h-4 w-4" />
                <span>Upload to YouTube</span>
              </>
            )}
          </Button>
        </>
      }
    >
      <form id="yt-upload-form" onSubmit={handleSubmit} className="space-y-4">
        {inlineError ? (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{inlineError}</span>
          </div>
        ) : null}

        {/* Source Switcher: Device File vs Cloudflare R2 Media Library */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSourceMode("file")}
            disabled={uploading}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
              sourceMode === "file"
                ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400",
            )}
          >
            <CloudUpload className="h-3.5 w-3.5" />
            <span>MP4 from Device</span>
          </button>
          <button
            type="button"
            onClick={() => setSourceMode("r2")}
            disabled={uploading}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
              sourceMode === "r2"
                ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400",
            )}
          >
            <FolderSearch className="h-3.5 w-3.5" />
            <span>Select from Media Library (R2)</span>
          </button>
        </div>

        {/* File Dropzone or URL Input */}
        {sourceMode === "file" ? (
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm,video/*"
              className="hidden"
              onChange={(e) => {
                const picked = e.target.files?.[0];
                if (picked) inspectPickedFile(picked);
              }}
            />
            {file && videoPreviewUrl ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="overflow-hidden rounded-lg border border-zinc-200 bg-black dark:border-zinc-800">
                  {fileOrientation === "short" ? (
                    <div className="flex justify-center bg-zinc-950 py-2">
                      <div className="aspect-[9/16] h-[270px] max-w-full overflow-hidden rounded-xl border border-zinc-800 bg-black">
                        <video
                          src={videoPreviewUrl}
                          poster={thumbPreview || undefined}
                          controls
                          playsInline
                          preload="metadata"
                          onLoadedMetadata={(e) => {
                            const d = e.currentTarget.duration;
                            if (Number.isFinite(d)) setFileDurationSec(Math.round(d));
                            const { videoWidth, videoHeight } = e.currentTarget;
                            if (videoWidth > 0 && videoHeight > 0) {
                              setFileOrientation(videoHeight > videoWidth ? "short" : "long");
                            }
                          }}
                          className="h-full w-full object-contain"
                        />
                      </div>
                    </div>
                  ) : (
                    <video
                      src={videoPreviewUrl}
                      poster={thumbPreview || undefined}
                      controls
                      playsInline
                      preload="metadata"
                      onLoadedMetadata={(e) => {
                        const d = e.currentTarget.duration;
                        if (Number.isFinite(d)) setFileDurationSec(Math.round(d));
                        const { videoWidth, videoHeight } = e.currentTarget;
                        if (videoWidth > 0 && videoHeight > 0) {
                          setFileOrientation(videoHeight > videoWidth ? "short" : "long");
                        }
                      }}
                      className="aspect-video w-full object-contain"
                    />
                  )}
                  <div className="flex items-center justify-between gap-2 border-t border-zinc-800 bg-zinc-900/90 px-2.5 py-1.5 text-[11px] text-zinc-300">
                    <span className="inline-flex items-center gap-1 truncate">
                      {fileOrientation === "short" ? (
                        <Smartphone className="h-3 w-3 shrink-0" />
                      ) : fileOrientation === "long" ? (
                        <Tv2 className="h-3 w-3 shrink-0" />
                      ) : (
                        <Play className="h-3 w-3 shrink-0" />
                      )}
                      <span className="truncate">{file.name}</span>
                    </span>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-zinc-400">
                        {fileOrientation === "short"
                          ? "9:16 · "
                          : fileOrientation === "long"
                            ? "16:9 · "
                            : ""}
                        {formatBytes(file.size)}
                        {fileDurationSec !== null ? ` · ${formatDuration(fileDurationSec)}` : ""}
                      </span>
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => {
                          if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
                          setFile(null);
                          setVideoPreviewUrl(null);
                          setFileDurationSec(null);
                          setFileOrientation(null);
                        }}
                        className="text-red-400 hover:text-red-300 cursor-pointer"
                        aria-label="Remove selected video"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col overflow-hidden rounded-lg border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
                  {thumbPreview ? (
                    <div className="relative aspect-video w-full">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={thumbPreview}
                        alt="Thumbnail preview"
                        className="h-full w-full object-cover"
                      />
                      {fileDurationSec !== null ? (
                        <span className="absolute right-2 bottom-2 rounded bg-zinc-950/85 px-1.5 py-0.5 text-[10px] font-medium text-white">
                          {formatDuration(fileDurationSec)}
                        </span>
                      ) : null}
                    </div>
                  ) : (
                    <div
                      onClick={() => !uploading && thumbInputRef.current?.click()}
                      className="flex aspect-video flex-col items-center justify-center bg-zinc-50 px-3 text-center dark:bg-zinc-950 cursor-pointer"
                    >
                      <Eye className="h-5 w-5 text-zinc-400" />
                      <p className="mt-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Thumbnail Preview
                      </p>
                      <p className="text-[10px] text-zinc-500">Click to attach JPG/PNG ≤ 2 MB</p>
                    </div>
                  )}
                  <div className="flex items-center justify-between border-t border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-[11px] dark:border-zinc-800 dark:bg-zinc-900/90">
                    <span className="truncate text-zinc-600 dark:text-zinc-300">
                      {thumbnail ? thumbnail.name : "No custom thumbnail"}
                    </span>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => thumbInputRef.current?.click()}
                      className="font-medium text-zinc-900 hover:underline dark:text-zinc-100 cursor-pointer"
                    >
                      {thumbnail ? "Change" : "Add"}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={cn(
                  "flex flex-col items-center justify-center rounded-lg border border-dashed px-4 py-7 text-center transition-colors cursor-pointer",
                  dragActive
                    ? "border-zinc-900 bg-zinc-100 dark:border-zinc-200 dark:bg-zinc-900"
                    : "border-zinc-300 bg-zinc-50 hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950/60 dark:hover:border-zinc-600",
                )}
              >
                <CloudUpload className="h-6 w-6 text-zinc-400" />
                <p className="mt-2 text-xs font-medium text-zinc-800 dark:text-zinc-200">
                  Drag & drop your MP4 video here, or click to browse
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                  Supports MP4, MOV, and WebM (9:16 ≤ 60s publishes as a YouTube Short)
                </p>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs">
                <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                  Cloudflare R2 Media Library
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Pick a video and optional thumbnail directly from your R2 storage — no manual URL pasting needed.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={uploading}
                  onClick={() => setPickerMode("video")}
                >
                  <FolderSearch className="h-3.5 w-3.5" />
                  <span>{selectedR2Video ? "Change Video" : "Select Video from Media Library"}</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={uploading}
                  onClick={() => setPickerMode("image")}
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>
                    {selectedR2Thumb || thumbPreview
                      ? "Change Thumbnail"
                      : "Select Thumbnail from Media Library"}
                  </span>
                </Button>
              </div>
            </div>

            {selectedR2Video ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="overflow-hidden rounded-lg border border-zinc-200 bg-black dark:border-zinc-800">
                  <video
                    src={selectedR2Video.url}
                    poster={selectedR2Thumb?.url || thumbPreview || selectedR2Video.thumbnailUrl || undefined}
                    controls
                    playsInline
                    preload="metadata"
                    className="aspect-video w-full object-contain"
                  />
                  <div className="flex items-center justify-between gap-2 border-t border-zinc-800 bg-zinc-900/90 px-2.5 py-1.5 text-[11px] text-zinc-300">
                    <span className="truncate">{selectedR2Video.title}</span>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => setSelectedR2Video(null)}
                      className="text-red-400 hover:text-red-300 cursor-pointer"
                      aria-label="Remove selected R2 video"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-col justify-between rounded-lg border border-zinc-200 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-950">
                  {selectedR2Thumb?.url || thumbPreview || selectedR2Video.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={selectedR2Thumb?.url || thumbPreview || selectedR2Video.thumbnailUrl}
                      alt="Selected thumbnail preview"
                      className="aspect-video w-full rounded object-cover"
                    />
                  ) : (
                    <div className="flex aspect-video flex-col items-center justify-center rounded bg-zinc-50 text-center dark:bg-zinc-900">
                      <ImageIcon className="h-5 w-5 text-zinc-400" />
                      <p className="mt-1 text-[11px] text-zinc-500">No custom thumbnail selected</p>
                    </div>
                  )}
                  <p className="mt-2 truncate font-mono text-[10px] text-zinc-500">
                    Key: {selectedR2Video.r2Key}
                  </p>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={uploading}
                onClick={() => setPickerMode("video")}
                className="flex w-full flex-col items-center justify-center rounded-lg border border-dashed border-zinc-300 bg-white px-4 py-6 text-center transition-colors hover:border-zinc-400 cursor-pointer dark:border-zinc-700 dark:bg-zinc-950/60 dark:hover:border-zinc-600"
              >
                <FolderSearch className="h-6 w-6 text-zinc-400" />
                <p className="mt-2 text-xs font-medium text-zinc-800 dark:text-zinc-200">
                  Click to open Cloudflare R2 Media Library
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                  Search and pick any uploaded Video or Short with live preview
                </p>
              </button>
            )}
          </div>
        )}

        {/* Title */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="upload-yt-title"
              className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Title *
            </label>
            <span className="text-[11px] text-zinc-500">{title.length} / 100</span>
          </div>
          <input
            id="upload-yt-title"
            maxLength={100}
            dir={titleRtl ? "rtl" : "ltr"}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={uploading}
            placeholder="Enter video or Short title (English or Urdu)..."
            className={cn(
              "h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100",
              titleRtl && "font-urdu text-right",
            )}
          />
        </div>

        {/* Description */}
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="upload-yt-desc"
            className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
          >
            Description
          </label>
          <textarea
            id="upload-yt-desc"
            dir={descRtl ? "rtl" : "ltr"}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={uploading}
            placeholder="Add video summary, hashtags (#Shorts), and timestamps..."
            className={cn(
              "min-h-[96px] w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100",
              descRtl && "font-urdu text-right",
            )}
          />
        </div>

        {/* Tags & Category */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            id="upload-yt-tags"
            label="Tags (comma separated)"
            placeholder="urdu explainer, shorts, 3d animation"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            disabled={uploading}
          />
          <Select
            id="upload-yt-cat"
            label="Category"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            disabled={uploading}
          >
            {YOUTUBE_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </Select>
        </div>

        {/* Privacy & Optional Schedule */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select
            id="upload-yt-privacy"
            label="Visibility"
            value={publishAt ? "private" : privacyStatus}
            onChange={(e) =>
              setPrivacyStatus(e.target.value as "private" | "unlisted" | "public")
            }
            disabled={uploading || Boolean(publishAt)}
          >
            <option value="private">Private</option>
            <option value="unlisted">Unlisted</option>
            <option value="public">Public</option>
          </Select>
          <Input
            id="upload-yt-schedule"
            label="Schedule Publish (optional)"
            type="datetime-local"
            value={publishAt}
            onChange={(e) => setPublishAt(e.target.value)}
            disabled={uploading}
            hint={publishAt ? "Scheduled videos are uploaded as Private until publish time." : undefined}
          />
        </div>

        {/* Made for Kids Toggle & Custom Thumbnail */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-900/50 cursor-pointer">
            <div>
              <p className="font-medium text-zinc-900 dark:text-zinc-100">Made for Kids</p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                COPPA self-declared audience setting
              </p>
            </div>
            <input
              type="checkbox"
              checked={madeForKids}
              onChange={(e) => setMadeForKids(e.target.checked)}
              disabled={uploading}
              className="h-4 w-4 accent-zinc-900 dark:accent-zinc-100"
            />
          </label>

          <div className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900/50">
            <input
              ref={thumbInputRef}
              type="file"
              accept="image/jpeg,image/png"
              className="hidden"
              onChange={(e) => handleThumbChange(e.target.files?.[0] || null)}
            />
            <div className="flex items-center gap-2.5 min-w-0">
              {thumbPreview || selectedR2Thumb?.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={thumbPreview || selectedR2Thumb?.url}
                  alt="Thumbnail preview"
                  className="h-9 w-14 shrink-0 rounded object-cover"
                />
              ) : (
                <ImageIcon className="h-4 w-4 shrink-0 text-zinc-400" />
              )}
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">
                  {thumbnail
                    ? thumbnail.name
                    : selectedR2Thumb
                      ? selectedR2Thumb.title
                      : "Custom Thumbnail"}
                </p>
                <p className="text-[10px] text-zinc-500">Device or Cloudflare R2 ≤ 2 MB</p>
              </div>
            </div>
            {thumbnail || selectedR2Thumb ? (
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                disabled={uploading}
                onClick={() => {
                  handleThumbChange(null);
                  setSelectedR2Thumb(null);
                }}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            ) : (
              <div className="flex items-center gap-1 shrink-0">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={uploading}
                  onClick={() => setPickerMode("image")}
                >
                  R2
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={uploading}
                  onClick={() => thumbInputRef.current?.click()}
                >
                  File
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Upload Progress Bar */}
        {uploading ? (
          <div className="space-y-1.5 rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-700 dark:text-zinc-300">{phaseLabel}</span>
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                {uploadProgress}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
              <div
                className="h-full rounded-full bg-zinc-900 transition-all duration-300 dark:bg-zinc-100"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        ) : null}
      </form>

      <MediaPickerModal
        open={pickerMode !== null}
        onClose={() => setPickerMode(null)}
        accept={pickerMode === "image" ? "image" : "video"}
        defaultFilter={pickerMode === "image" ? "image" : "video"}
        title={
          pickerMode === "image"
            ? "Select Thumbnail from Cloudflare R2"
            : "Select Video from Cloudflare R2 Media Library"
        }
        confirmLabel={pickerMode === "image" ? "Use Thumbnail" : "Use Video"}
        onSelect={(media) => {
          if (pickerMode === "image") {
            handleThumbChange(null);
            setSelectedR2Thumb(media);
          } else {
            setSelectedR2Video(media);
            if (!title.trim() && media.title) {
              setTitle(media.title.slice(0, 100));
            }
          }
        }}
      />
    </Modal>
  );
}
