"use client";

import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Eye,
  Film,
  Info,
  Loader2,
  Play,
  Smartphone,
  Tv2,
} from "lucide-react";
import type React from "react";
import { useEffect, useState } from "react";
import { Badge, Button, Input, Modal, Select } from "@/components/ui";
import { YOUTUBE_CATEGORIES } from "@/components/youtube/constants";
import {
  buildCloudinaryShortUrl,
  cn,
  ensureShortsHashtag,
  ensureShortsTag,
  formatDuration,
  isRtlText,
} from "@/lib/utils";
import type { MediaLibraryItem } from "./types";

export type YouTubePublishMode = "video" | "short";

export interface PublishToYouTubeModalProps {
  item: MediaLibraryItem | null;
  mode: YouTubePublishMode;
  onClose: () => void;
  onPublished: (message: string) => void;
  onError: (message: string) => void;
}

export function PublishToYouTubeModal({
  item,
  mode: initialMode,
  onClose,
  onPublished,
  onError,
}: PublishToYouTubeModalProps) {
  const [mode, setMode] = useState<YouTubePublishMode>(initialMode);
  const [shortTransform, setShortTransform] = useState<"fill" | "pad">("fill");

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [categoryId, setCategoryId] = useState("28");
  const [privacyStatus, setPrivacyStatus] = useState<"private" | "unlisted" | "public">("private");
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [publishAt, setPublishAt] = useState("");
  const [madeForKids, setMadeForKids] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [detectedVertical, setDetectedVertical] = useState<boolean | null>(null);

  useEffect(() => {
    if (!item) return;
    setMode(initialMode);
    setShortTransform("fill");
    setDetectedVertical(null);
    setTitle(item.title.slice(0, 100));
    setDescription(
      initialMode === "short" ? ensureShortsHashtag(item.description || "") : item.description || "",
    );
    const nextTags = initialMode === "short" ? ensureShortsTag(item.tags) : item.tags;
    setTags(nextTags.join(", "));
    setCategoryId("28");
    setPrivacyStatus("private");
    setScheduleEnabled(false);
    setPublishAt("");
    setMadeForKids(false);
    setInlineError(null);
  }, [item, initialMode]);

  const handleModeSwitch = (next: YouTubePublishMode) => {
    setMode(next);
    setInlineError(null);
    if (next === "short") {
      setDescription((prev) => ensureShortsHashtag(prev));
      setTags((prev) =>
        ensureShortsTag(
          prev
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
        ).join(", "),
      );
    }
  };

  const isShort = mode === "short";
  const needsVerticalTransform = Boolean(isShort && item && item.aspectRatio === "16:9");
  const durationSec = item?.durationSec ?? 0;
  const durationOk = !isShort || durationSec <= 180;
  const hasShortsHashtag = /#shorts\b/i.test(description);
  const shortReady = isShort && durationOk && hasShortsHashtag;

  const effectivePreviewUrl = item
    ? needsVerticalTransform
      ? buildCloudinaryShortUrl(item.cloudinaryUrl, shortTransform)
      : item.cloudinaryUrl
    : "";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;
    setInlineError(null);

    if (!title.trim()) {
      setInlineError("YouTube title is required.");
      return;
    }
    if (isShort && durationSec > 180) {
      const msg = `This video is ${formatDuration(durationSec)}, which exceeds the 3:00 (180s) YouTube Shorts limit. Switch to Standard Video mode instead.`;
      setInlineError(msg);
      onError(msg);
      return;
    }
    if (scheduleEnabled && !publishAt) {
      setInlineError("Select a future schedule date & time, or turn off scheduling.");
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("mediaAssetId", item.id);
      fd.append("isShort", String(isShort));
      if (isShort) fd.append("shortTransform", shortTransform);
      fd.append("title", title.trim());
      fd.append("description", isShort ? ensureShortsHashtag(description) : description.trim());
      fd.append("tags", tags);
      fd.append("categoryId", categoryId);
      fd.append("privacyStatus", scheduleEnabled ? "private" : privacyStatus);
      if (scheduleEnabled && publishAt) {
        fd.append("publishAt", publishAt);
      }
      fd.append("selfDeclaredMadeForKids", String(madeForKids));

      const res = await fetch("/api/youtube/videos/upload", {
        method: "POST",
        body: fd,
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        title?: string;
        thumbnailWarning?: string | null;
        unverifiedLockNote?: string | null;
      };

      if (!res.ok) {
        const msg = data.error || "Failed to upload video to YouTube.";
        setInlineError(msg);
        onError(msg);
        return;
      }

      const kindLabel = isShort ? "YouTube Short" : "YouTube Video";
      const notes = [data.thumbnailWarning, data.unverifiedLockNote].filter(Boolean).join(" ");
      onPublished(
        scheduleEnabled
          ? `Scheduled ${kindLabel} "${data.title || title.trim()}" & synced MongoDB/Cloudinary!${notes ? ` ${notes}` : ""}`
          : `Uploaded ${kindLabel} "${data.title || title.trim()}" & synced MongoDB/Cloudinary!${notes ? ` ${notes}` : ""}`,
      );
      onClose();
    } catch {
      const msg = "Network error while uploading to YouTube.";
      setInlineError(msg);
      onError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const titleRtl = isRtlText(title);
  const descRtl = isRtlText(description);

  return (
    <Modal
      open={Boolean(item)}
      onClose={() => !submitting && onClose()}
      title={isShort ? "Upload as YouTube Short" : "Upload to YouTube (Standard Video)"}
      description={
        isShort
          ? "Configured for vertical 9:16 Shorts (≤ 3 min, auto #Shorts tag, frame picked by YouTube)."
          : "Streams MP4 directly from Cloudinary to YouTube, attaches its thumbnail, and syncs status."
      }
      className="max-w-2xl"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            size="sm"
            type="submit"
            form="lib-publish-yt-form"
            disabled={submitting || (isShort && !durationOk)}
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Uploading to YouTube...</span>
              </>
            ) : isShort ? (
              <>
                <Smartphone className="h-4 w-4" />
                <span>{scheduleEnabled ? "Schedule Short" : "Upload as YouTube Short"}</span>
              </>
            ) : (
              <>
                <Tv2 className="h-4 w-4" />
                <span>{scheduleEnabled ? "Schedule Video" : "Upload to YouTube"}</span>
              </>
            )}
          </Button>
        </>
      }
    >
      <form id="lib-publish-yt-form" onSubmit={handleSubmit} className="space-y-4">
        {/* Mode Switcher + Short Ready Checklist Badge */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-800 dark:bg-zinc-950">
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleModeSwitch("video")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                !isShort
                  ? "bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50"
                  : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400",
              )}
            >
              <Tv2 className="h-3.5 w-3.5" />
              <span>Standard Video</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleModeSwitch("short")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                isShort
                  ? "bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50"
                  : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400",
              )}
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span>YouTube Short</span>
            </button>
          </div>

          {isShort ? (
            shortReady ? (
              <Badge variant="success">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Short Ready ✓</span>
              </Badge>
            ) : (
              <Badge variant="danger">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>Check Short Limits</span>
              </Badge>
            )
          ) : null}
        </div>

        {/* Short Mode Checklist & Notices */}
        {isShort && item ? (
          <div className="space-y-2.5 rounded-lg border border-zinc-200 bg-zinc-50/80 p-3 dark:border-zinc-800 dark:bg-zinc-900/50">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="success">
                <CheckCircle2 className="h-3 w-3" />
                <span>
                  {needsVerticalTransform ? "9:16 Cloudinary Transform" : `${item.aspectRatio} Vertical`}
                </span>
              </Badge>
              <Badge variant={durationOk ? "success" : "danger"}>
                {durationOk ? (
                  <CheckCircle2 className="h-3 w-3" />
                ) : (
                  <AlertTriangle className="h-3 w-3" />
                )}
                <span>
                  {formatDuration(durationSec)} {durationOk ? "≤ 3:00" : "(Exceeds 3:00 limit)"}
                </span>
              </Badge>
              <Badge variant={hasShortsHashtag ? "success" : "warning"}>
                <CheckCircle2 className="h-3 w-3" />
                <span>#Shorts Tag</span>
              </Badge>
            </div>

            {!durationOk ? (
              <p className="flex items-start gap-1.5 text-xs text-red-600 dark:text-red-400">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  YouTube Shorts must be 3 minutes (180s) or shorter. Switch to{" "}
                  <strong>Standard Video</strong> above to upload this {formatDuration(durationSec)}{" "}
                  video.
                </span>
              </p>
            ) : null}

            {needsVerticalTransform ? (
              <div className="flex flex-col gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 sm:flex-row sm:items-center sm:justify-between dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300">
                <span className="leading-snug">
                  Horizontal (16:9) video detected — auto-converting to 9:16 via Cloudinary before
                  uploading:
                </span>
                <select
                  aria-label="9:16 conversion style"
                  value={shortTransform}
                  onChange={(e) => setShortTransform(e.target.value as "fill" | "pad")}
                  disabled={submitting}
                  className="h-7 shrink-0 rounded border border-amber-300 bg-white px-2 text-[11px] font-medium text-zinc-900 dark:border-amber-500/40 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  <option value="fill">Auto-Crop 9:16 (c_fill,g_auto)</option>
                  <option value="pad">Letterbox 9:16 (c_pad,b_black)</option>
                </select>
              </div>
            ) : null}

            <p className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              <Info className="h-3.5 w-3.5 shrink-0" />
              <span>YouTube automatically picks a frame for Shorts (custom thumbnail upload is skipped).</span>
            </p>
          </div>
        ) : null}

        {inlineError ? (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{inlineError}</span>
          </div>
        ) : null}

        {/* Adaptive Video Preview: Vertical 9:16 Shorts frame vs Widescreen 16:9 Long-form frame */}
        {item ? (
          isShort ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>
                    {needsVerticalTransform
                      ? `Shorts Preview · 9:16 (${shortTransform === "fill" ? "Crop" : "Pad"})`
                      : "Shorts Preview (9:16)"}
                  </span>
                </span>
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {formatDuration(item.durationSec)}
                </span>
              </div>
              <div className="flex justify-center rounded-xl border border-zinc-200 bg-zinc-50/70 py-3 dark:border-zinc-800 dark:bg-zinc-900/40">
                <div className="aspect-[9/16] h-[340px] max-w-full overflow-hidden rounded-2xl border border-zinc-200 bg-black shadow-md dark:border-zinc-800">
                  <video
                    key={effectivePreviewUrl}
                    src={effectivePreviewUrl}
                    controls
                    playsInline
                    preload="metadata"
                    onLoadedMetadata={(e) => {
                      const { videoWidth, videoHeight } = e.currentTarget;
                      if (videoWidth > 0 && videoHeight > 0) {
                        setDetectedVertical(videoHeight > videoWidth);
                      }
                    }}
                    className="h-full w-full object-contain"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  {(detectedVertical ?? item.aspectRatio === "9:16") ? (
                    <Smartphone className="h-3.5 w-3.5" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {(detectedVertical ?? item.aspectRatio === "9:16")
                      ? "Video Preview (9:16 Vertical)"
                      : "Long-form Preview (16:9)"}
                  </span>
                </span>
                {(detectedVertical ?? item.aspectRatio === "9:16") ? (
                  <div className="flex justify-center rounded-lg border border-zinc-200 bg-zinc-50/70 py-2 dark:border-zinc-800 dark:bg-zinc-900/40">
                    <div className="aspect-[9/16] h-[230px] max-w-full overflow-hidden rounded-xl border border-zinc-200 bg-black dark:border-zinc-800">
                      <video
                        key={effectivePreviewUrl}
                        src={effectivePreviewUrl}
                        poster={item.thumbnailUrl || undefined}
                        controls
                        playsInline
                        preload="metadata"
                        onLoadedMetadata={(e) => {
                          const { videoWidth, videoHeight } = e.currentTarget;
                          if (videoWidth > 0 && videoHeight > 0) {
                            setDetectedVertical(videoHeight > videoWidth);
                          }
                        }}
                        className="h-full w-full object-contain"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="aspect-video overflow-hidden rounded-lg border border-zinc-200 bg-black dark:border-zinc-800">
                    <video
                      key={effectivePreviewUrl}
                      src={effectivePreviewUrl}
                      poster={item.thumbnailUrl || undefined}
                      controls
                      playsInline
                      preload="metadata"
                      onLoadedMetadata={(e) => {
                        const { videoWidth, videoHeight } = e.currentTarget;
                        if (videoWidth > 0 && videoHeight > 0) {
                          setDetectedVertical(videoHeight > videoWidth);
                        }
                      }}
                      className="h-full w-full object-contain"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  <Eye className="h-3.5 w-3.5" />
                  <span>YouTube Thumbnail Preview</span>
                </span>
                <div className="relative aspect-video overflow-hidden rounded-lg border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
                  {item.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.thumbnailUrl}
                      alt={item.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center px-3 text-center text-zinc-400">
                      <Film className="h-5 w-5" />
                      <span className="mt-1 text-[11px]">No custom thumbnail (auto-frame used)</span>
                    </div>
                  )}
                  <span className="absolute right-2 bottom-2 rounded bg-zinc-950/85 px-1.5 py-0.5 text-[10px] font-medium text-white">
                    {formatDuration(item.durationSec)}
                  </span>
                </div>
              </div>
            </div>
          )
        ) : null}

        {/* Title */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="pub-yt-title"
              className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              YouTube Title *
            </label>
            <span className="text-[11px] text-zinc-500">{title.length} / 100</span>
          </div>
          <input
            id="pub-yt-title"
            maxLength={100}
            dir={titleRtl ? "rtl" : "ltr"}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={submitting}
            className={cn(
              "h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100",
              titleRtl && "font-urdu text-right",
            )}
          />
        </div>

        {/* Description */}
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="pub-yt-desc"
            className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
          >
            Description
          </label>
          <textarea
            id="pub-yt-desc"
            dir={descRtl ? "rtl" : "ltr"}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={submitting}
            className={cn(
              "min-h-[84px] w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100",
              descRtl && "font-urdu text-right",
            )}
          />
        </div>

        {/* Tags & Category */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            id="pub-yt-tags"
            label="Tags (comma separated)"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            disabled={submitting}
          />
          <Select
            id="pub-yt-cat"
            label="Category"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            disabled={submitting}
          >
            {YOUTUBE_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </Select>
        </div>

        {/* Privacy & Schedule Toggle */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select
            id="pub-yt-privacy"
            label="Visibility"
            value={scheduleEnabled ? "private" : privacyStatus}
            onChange={(e) => setPrivacyStatus(e.target.value as "private" | "unlisted" | "public")}
            disabled={submitting || scheduleEnabled}
          >
            <option value="private">Private</option>
            <option value="unlisted">Unlisted</option>
            <option value="public">Public</option>
          </Select>

          <label className="mt-auto flex h-9 items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs dark:border-zinc-800 dark:bg-zinc-900/50 cursor-pointer">
            <span className="inline-flex items-center gap-1.5 font-medium text-zinc-800 dark:text-zinc-200">
              <CalendarClock className="h-3.5 w-3.5" />
              <span>Schedule Publish</span>
            </span>
            <input
              type="checkbox"
              checked={scheduleEnabled}
              onChange={(e) => setScheduleEnabled(e.target.checked)}
              disabled={submitting}
              className="h-4 w-4 accent-zinc-900 dark:accent-zinc-100"
            />
          </label>
        </div>

        {scheduleEnabled ? (
          <Input
            id="pub-yt-schedule"
            label="Publish Date & Time (publishAt)"
            type="datetime-local"
            value={publishAt}
            onChange={(e) => setPublishAt(e.target.value)}
            disabled={submitting}
            hint="YouTube automatically keeps scheduled uploads Private until the publish time."
          />
        ) : null}

        <label className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-900/50 cursor-pointer">
          <div>
            <p className="font-medium text-zinc-900 dark:text-zinc-100">Made for Kids</p>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              COPPA audience setting (selfDeclaredMadeForKids)
            </p>
          </div>
          <input
            type="checkbox"
            checked={madeForKids}
            onChange={(e) => setMadeForKids(e.target.checked)}
            disabled={submitting}
            className="h-4 w-4 accent-zinc-900 dark:accent-zinc-100"
          />
        </label>
      </form>
    </Modal>
  );
}
