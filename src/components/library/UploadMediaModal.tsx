"use client";

import {
  AlertCircle,
  CloudUpload,
  Eye,
  Image as ImageIcon,
  Loader2,
  Play,
  Smartphone,
  Tv2,
} from "lucide-react";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import { Button, Input, Modal, Select } from "@/components/ui";
import { formatBytes } from "@/components/youtube/constants";
import { cn, formatDuration, isRtlText } from "@/lib/utils";
import type { MediaFolder, VideoLanguage } from "@/models";

export interface UploadMediaModalProps {
  open: boolean;
  onClose: () => void;
  onUploaded: (message: string) => void;
  onError: (message: string) => void;
}

interface SignedPayload {
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  tags?: string;
  context?: string;
  uploadUrl: string;
}

function uploadDirectToCloudinary(
  signed: SignedPayload,
  file: File,
  onProgress?: (pct: number) => void,
): Promise<{
  secure_url: string;
  public_id: string;
  duration?: number;
  width?: number;
  height?: number;
}> {
  return new Promise((resolve, reject) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("api_key", signed.apiKey);
    fd.append("timestamp", String(signed.timestamp));
    fd.append("signature", signed.signature);
    fd.append("folder", signed.folder);
    if (signed.tags) fd.append("tags", signed.tags);
    if (signed.context) fd.append("context", signed.context);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", signed.uploadUrl);

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const json = JSON.parse(xhr.responseText || "{}");
        if (xhr.status >= 200 && xhr.status < 300 && json.secure_url && json.public_id) {
          resolve(json);
        } else {
          reject(new Error(json.error?.message || `Cloudinary upload failed (HTTP ${xhr.status}).`));
        }
      } catch {
        reject(new Error(`Cloudinary upload failed (HTTP ${xhr.status}).`));
      }
    };

    xhr.onerror = () => reject(new Error("Network error during Cloudinary upload."));
    xhr.send(fd);
  });
}

export function UploadMediaModal({
  open,
  onClose,
  onUploaded,
  onError,
}: UploadMediaModalProps) {
  const videoRef = useRef<HTMLInputElement>(null);
  const thumbRef = useRef<HTMLInputElement>(null);

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [videoDurationSec, setVideoDurationSec] = useState<number>(0);
  const [videoOrientation, setVideoOrientation] = useState<"short" | "long" | null>(null);

  const [thumbFile, setThumbFile] = useState<File | null>(null);
  const [thumbPreview, setThumbPreview] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [folder, setFolder] = useState<MediaFolder>("youtube");
  const [language, setLanguage] = useState<VideoLanguage>("ur");

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stageText, setStageText] = useState("");
  const [inlineError, setInlineError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
      if (thumbPreview) URL.revokeObjectURL(thumbPreview);
    };
  }, [videoPreviewUrl, thumbPreview]);

  const reset = () => {
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    if (thumbPreview) URL.revokeObjectURL(thumbPreview);
    setVideoFile(null);
    setVideoPreviewUrl(null);
    setVideoDurationSec(0);
    setVideoOrientation(null);
    setThumbFile(null);
    setThumbPreview(null);
    setTitle("");
    setDescription("");
    setTags("");
    setFolder("youtube");
    setLanguage("ur");
    setProgress(0);
    setStageText("");
    setInlineError(null);
    if (videoRef.current) videoRef.current.value = "";
    if (thumbRef.current) thumbRef.current.value = "";
  };

  const handleClose = () => {
    if (uploading) return;
    reset();
    onClose();
  };

  const handlePickVideo = (picked: File) => {
    setInlineError(null);
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    const objUrl = URL.createObjectURL(picked);
    setVideoFile(picked);
    setVideoPreviewUrl(objUrl);
    setVideoOrientation(null);

    if (!title.trim()) {
      const cleaned = picked.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");
      setTitle(cleaned.slice(0, 100));
    }
  };

  const handlePickThumb = (picked: File | null) => {
    if (thumbPreview) URL.revokeObjectURL(thumbPreview);
    if (!picked) {
      setThumbFile(null);
      setThumbPreview(null);
      if (thumbRef.current) thumbRef.current.value = "";
      return;
    }
    if (picked.size > 5 * 1024 * 1024) {
      setInlineError("Thumbnail image must be 5 MB or smaller.");
      return;
    }
    setThumbFile(picked);
    setThumbPreview(URL.createObjectURL(picked));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInlineError(null);

    if (!videoFile) {
      setInlineError("Please select an MP4 video file.");
      return;
    }
    if (!title.trim()) {
      setInlineError("Please enter a video title.");
      return;
    }

    setUploading(true);
    setProgress(5);
    setStageText("Requesting signed Cloudinary upload...");

    try {
      const signVideoRes = await fetch("/api/media/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sign", resourceType: "video", folder }),
      });
      const signVideoJson = (await signVideoRes.json().catch(() => ({}))) as {
        signed?: SignedPayload;
        error?: string;
      };
      if (!signVideoRes.ok || !signVideoJson.signed) {
        throw new Error(signVideoJson.error || "Could not sign Cloudinary video upload.");
      }

      setStageText("Uploading video to Cloudinary...");
      const uploadedVideo = await uploadDirectToCloudinary(
        signVideoJson.signed,
        videoFile,
        (pct) => setProgress(Math.min(82, Math.max(8, Math.round(pct * 0.82)))),
      );

      let thumbnailUrl = "";
      let thumbnailPublicId = "";
      if (thumbFile) {
        setStageText("Uploading attached thumbnail...");
        setProgress(86);
        const signThumbRes = await fetch("/api/media/upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "sign", resourceType: "image", folder }),
        });
        const signThumbJson = (await signThumbRes.json().catch(() => ({}))) as {
          signed?: SignedPayload;
          error?: string;
        };
        if (signThumbRes.ok && signThumbJson.signed) {
          const uploadedThumb = await uploadDirectToCloudinary(signThumbJson.signed, thumbFile);
          thumbnailUrl = uploadedThumb.secure_url;
          thumbnailPublicId = uploadedThumb.public_id;
        }
      }

      setStageText("Saving metadata to MongoDB...");
      setProgress(95);

      const aspectRatio =
        uploadedVideo.width && uploadedVideo.height
          ? uploadedVideo.width > uploadedVideo.height
            ? "16:9"
            : "9:16"
          : videoOrientation === "long"
            ? "16:9"
            : "9:16";

      const regRes = await fetch("/api/media/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "register",
          title: title.trim(),
          description: description.trim(),
          tags,
          folder,
          language,
          durationSec: Math.round(Number(uploadedVideo.duration || videoDurationSec || 0)),
          aspectRatio,
          cloudinaryUrl: uploadedVideo.secure_url,
          cloudinaryPublicId: uploadedVideo.public_id,
          thumbnailUrl,
          thumbnailPublicId,
        }),
      });
      const regJson = (await regRes.json().catch(() => ({}))) as { error?: string };
      if (!regRes.ok) {
        throw new Error(regJson.error || "Failed to save video in MongoDB.");
      }

      setProgress(100);
      onUploaded(`Uploaded "${title.trim()}" to Cloudinary & Media Library!`);
      reset();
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
      title="Upload Video to Media Library"
      description="Preview your playable video and attached thumbnail before uploading to Cloudinary."
      className="max-w-2xl"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={handleClose} disabled={uploading}>
            Cancel
          </Button>
          <Button size="sm" type="submit" form="media-upload-form" disabled={uploading}>
            {uploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Uploading ({progress}%)...</span>
              </>
            ) : (
              <>
                <CloudUpload className="h-4 w-4" />
                <span>Upload to Library</span>
              </>
            )}
          </Button>
        </>
      }
    >
      <form id="media-upload-form" onSubmit={handleSubmit} className="space-y-4">
        {inlineError ? (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{inlineError}</span>
          </div>
        ) : null}

        {/* Hidden File Inputs */}
        <input
          ref={videoRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm,video/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handlePickVideo(f);
          }}
        />
        <input
          ref={thumbRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => handlePickThumb(e.target.files?.[0] || null)}
        />

        {/* Side-by-Side Live Video Player Preview + Attached Thumbnail Preview */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {/* 1. Playable Video Preview */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                {videoOrientation === "short" ? (
                  <Smartphone className="h-3.5 w-3.5" />
                ) : videoOrientation === "long" ? (
                  <Tv2 className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                <span>
                  {videoOrientation === "short"
                    ? "Shorts Preview (9:16) *"
                    : videoOrientation === "long"
                      ? "Long-form Preview (16:9) *"
                      : "Video Preview *"}
                </span>
              </span>
              {videoFile ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => videoRef.current?.click()}
                    className="text-[11px] font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    Change
                  </button>
                  <span className="text-zinc-300 dark:text-zinc-700">·</span>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => {
                      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
                      setVideoFile(null);
                      setVideoPreviewUrl(null);
                      setVideoDurationSec(0);
                      setVideoOrientation(null);
                      if (videoRef.current) videoRef.current.value = "";
                    }}
                    className="text-[11px] font-medium text-red-600 hover:text-red-700 dark:text-red-400 cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              ) : null}
            </div>

            {videoPreviewUrl ? (
              <div className="overflow-hidden rounded-lg border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
                {videoOrientation === "short" ? (
                  <div className="flex justify-center bg-zinc-950 py-2">
                    <div className="aspect-[9/16] h-[270px] max-w-full overflow-hidden rounded-xl border border-zinc-800 bg-black">
                      <video
                        src={videoPreviewUrl}
                        poster={thumbPreview || undefined}
                        controls
                        playsInline
                        preload="metadata"
                        onLoadedMetadata={(e) => {
                          const dur = e.currentTarget.duration;
                          if (Number.isFinite(dur)) setVideoDurationSec(Math.round(dur));
                          const { videoWidth, videoHeight } = e.currentTarget;
                          if (videoWidth > 0 && videoHeight > 0) {
                            setVideoOrientation(videoHeight > videoWidth ? "short" : "long");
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
                      const dur = e.currentTarget.duration;
                      if (Number.isFinite(dur)) setVideoDurationSec(Math.round(dur));
                      const { videoWidth, videoHeight } = e.currentTarget;
                      if (videoWidth > 0 && videoHeight > 0) {
                        setVideoOrientation(videoHeight > videoWidth ? "short" : "long");
                      }
                    }}
                    className="aspect-video w-full bg-black object-contain"
                  />
                )}
                <div className="flex items-center justify-between border-t border-zinc-800 bg-zinc-900/90 px-2.5 py-1.5 text-[11px] text-zinc-300">
                  <span className="truncate font-medium">{videoFile?.name}</span>
                  <span className="shrink-0 text-zinc-400">
                    {videoFile ? formatBytes(videoFile.size) : ""}
                    {videoDurationSec ? ` · ${formatDuration(videoDurationSec)}` : ""}
                  </span>
                </div>
              </div>
            ) : (
              <div
                onClick={() => !uploading && videoRef.current?.click()}
                className="flex aspect-video flex-col items-center justify-center rounded-lg border border-dashed border-zinc-300 bg-zinc-50 px-4 text-center transition-colors hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950/60 cursor-pointer"
              >
                <CloudUpload className="h-5 w-5 text-zinc-400" />
                <p className="mt-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200">
                  Select Video (MP4)
                </p>
                <p className="mt-0.5 text-[10px] text-zinc-500">
                  Plays right here for preview before upload
                </p>
              </div>
            )}
          </div>

          {/* 2. Attached Thumbnail Preview */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                <Eye className="h-3.5 w-3.5" />
                <span>Thumbnail Preview</span>
              </span>
              {thumbFile ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => thumbRef.current?.click()}
                    className="text-[11px] font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    Change
                  </button>
                  <span className="text-zinc-300 dark:text-zinc-700">·</span>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => handlePickThumb(null)}
                    className="text-[11px] font-medium text-red-600 hover:text-red-700 dark:text-red-400 cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              ) : null}
            </div>

            {thumbPreview ? (
              <div className="overflow-hidden rounded-lg border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
                <div className="relative aspect-video w-full">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={thumbPreview}
                    alt="Thumbnail preview"
                    className="h-full w-full object-cover"
                  />
                  {videoDurationSec ? (
                    <span className="absolute right-2 bottom-2 rounded bg-zinc-950/85 px-1.5 py-0.5 text-[10px] font-medium text-white">
                      {formatDuration(videoDurationSec)}
                    </span>
                  ) : null}
                </div>
                <div className="flex items-center justify-between border-t border-zinc-800 bg-zinc-900/90 px-2.5 py-1.5 text-[11px] text-zinc-300">
                  <span className="truncate font-medium">{thumbFile?.name}</span>
                  <span className="shrink-0 text-zinc-400">
                    {thumbFile ? formatBytes(thumbFile.size) : ""}
                  </span>
                </div>
              </div>
            ) : (
              <div
                onClick={() => !uploading && thumbRef.current?.click()}
                className="flex aspect-video flex-col items-center justify-center rounded-lg border border-dashed border-zinc-300 bg-zinc-50 px-4 text-center transition-colors hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950/60 cursor-pointer"
              >
                <ImageIcon className="h-5 w-5 text-zinc-400" />
                <p className="mt-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200">
                  Add Custom Thumbnail (Optional)
                </p>
                <p className="mt-0.5 text-[10px] text-zinc-500">
                  JPG, PNG, or WebP ≤ 5 MB (attached to this video)
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Title */}
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="lib-title"
            className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
          >
            Title *
          </label>
          <input
            id="lib-title"
            dir={titleRtl ? "rtl" : "ltr"}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={uploading}
            placeholder="Video title (English, Urdu, or Arabic)..."
            className={cn(
              "h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100",
              titleRtl && "font-urdu text-right",
            )}
          />
        </div>

        {/* Description */}
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="lib-desc"
            className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
          >
            Description
          </label>
          <textarea
            id="lib-desc"
            dir={descRtl ? "rtl" : "ltr"}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={uploading}
            placeholder="Write caption / summary for YouTube, TikTok, or Facebook..."
            className={cn(
              "min-h-[84px] w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100",
              descRtl && "font-urdu text-right",
            )}
          />
        </div>

        {/* Target Platform Folder, Language, Tags */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Select
            id="lib-folder"
            label="Target Platform"
            value={folder}
            onChange={(e) => setFolder(e.target.value as MediaFolder)}
            disabled={uploading}
          >
            <option value="youtube">YouTube</option>
            <option value="tiktok">TikTok</option>
            <option value="facebook">Facebook</option>
            <option value="shared">All Platforms (Shared)</option>
          </Select>

          <Select
            id="lib-lang"
            label="Language"
            value={language}
            onChange={(e) => setLanguage(e.target.value as VideoLanguage)}
            disabled={uploading}
          >
            <option value="ur">UR · Urdu</option>
            <option value="en">EN · English</option>
            <option value="ar">AR · Arabic</option>
          </Select>

          <Input
            id="lib-tags"
            label="Tags (comma separated)"
            placeholder="shorts, urdu, 3d"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            disabled={uploading}
          />
        </div>

        {/* Live Progress */}
        {uploading ? (
          <div className="space-y-1.5 rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-700 dark:text-zinc-300">{stageText}</span>
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">{progress}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
              <div
                className="h-full rounded-full bg-zinc-900 transition-all duration-300 dark:bg-zinc-100"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        ) : null}
      </form>
    </Modal>
  );
}
