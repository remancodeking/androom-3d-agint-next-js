"use client";

import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Eye,
  Film,
  Info,
  Layers,
  Link2,
  ListVideo,
  Loader2,
  Play,
  Plus,
  Smartphone,
  Trash2,
  Tv2,
} from "lucide-react";
import type React from "react";
import { useEffect, useMemo, useState } from "react";
import { useChannelContext } from "@/components/channels/ChannelContext";
import { Badge, Button, Input, Modal, Select } from "@/components/ui";
import { YOUTUBE_CATEGORIES } from "@/components/youtube/constants";
import {
  appendDefaultDescription,
  buildCloudinaryShortUrl,
  cn,
  ensureShortsHashtag,
  ensureShortsTag,
  formatDuration,
  isRtlText,
} from "@/lib/utils";
import type { RealYouTubePlaylist, RealYouTubeVideo } from "@/lib/youtube";
import type { MediaLibraryItem } from "./types";

export type YouTubePublishMode = "video" | "short";

interface InfoCardDraft {
  type: "video" | "playlist" | "link";
  label: string;
  timestamp: string;
}

interface UploadSuccessResult {
  videoId: string;
  title: string;
  url: string;
  studioUrl: string;
  mode: YouTubePublishMode;
  scheduled: boolean;
  channelName: string;
  playlistTitle: string;
  relatedVideoTitle: string;
  infoCards: InfoCardDraft[];
  endScreenNotes: string;
  notes: string;
}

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
  const { getPlatformChannels, selectedByPlatform } = useChannelContext();
  const youtubeChannels = useMemo(
    () => getPlatformChannels("youtube"),
    [getPlatformChannels],
  );

  const [mode, setMode] = useState<YouTubePublishMode>(initialMode);
  const [shortTransform, setShortTransform] = useState<"fill" | "pad">("fill");
  const [targetChannelId, setTargetChannelId] = useState<string>("");

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [categoryId, setCategoryId] = useState("28");
  const [privacyStatus, setPrivacyStatus] = useState<"private" | "unlisted" | "public">("private");
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [publishAt, setPublishAt] = useState("");
  const [madeForKids, setMadeForKids] = useState(false);

  // Shorts Related Video & Long Video Planners
  const [channelVideos, setChannelVideos] = useState<RealYouTubeVideo[]>([]);
  const [channelPlaylists, setChannelPlaylists] = useState<RealYouTubePlaylist[]>([]);
  const [loadingChannelMeta, setLoadingChannelMeta] = useState(false);
  const [relatedVideoId, setRelatedVideoId] = useState("");
  const [playlistId, setPlaylistId] = useState("");
  const [infoCards, setInfoCards] = useState<InfoCardDraft[]>([]);
  const [endScreenNotes, setEndScreenNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [detectedVertical, setDetectedVertical] = useState<boolean | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<UploadSuccessResult | null>(null);

  const selectedChannel = useMemo(
    () => youtubeChannels.find((c) => c.id === targetChannelId) || youtubeChannels[0] || null,
    [youtubeChannels, targetChannelId],
  );

  // Initialize form whenever modal opens with a new item
  useEffect(() => {
    if (!item) return;
    setUploadSuccess(null);
    setMode(initialMode);
    setShortTransform("fill");
    setDetectedVertical(null);
    setTitle(item.title.slice(0, 100));
    setDescription(
      initialMode === "short" ? ensureShortsHashtag(item.description || "") : item.description || "",
    );
    const nextTags = initialMode === "short" ? ensureShortsTag(item.tags) : item.tags;
    setTags(nextTags.join(", "));
    setPrivacyStatus("private");
    setScheduleEnabled(false);
    setPublishAt("");
    setMadeForKids(false);
    setRelatedVideoId("");
    setInfoCards([]);
    setEndScreenNotes("");
    setInlineError(null);

    const preferredId =
      selectedByPlatform.youtube && selectedByPlatform.youtube !== "all"
        ? selectedByPlatform.youtube
        : youtubeChannels[0]?.id || "";
    setTargetChannelId(preferredId);

    const ch = youtubeChannels.find((c) => c.id === preferredId) || youtubeChannels[0];
    setCategoryId(ch?.settings?.defaultCategoryId || "28");
    setPlaylistId(ch?.settings?.defaultPlaylistId || "");
  }, [item, initialMode, selectedByPlatform.youtube, youtubeChannels]);

  // Fetch existing channel videos & playlists for Related Video & Playlist pickers
  useEffect(() => {
    if (!item || !selectedChannel?.id) return;
    let cancelled = false;
    setLoadingChannelMeta(true);
    setCategoryId(selectedChannel.settings?.defaultCategoryId || "28");
    setPlaylistId(selectedChannel.settings?.defaultPlaylistId || "");

    fetch(`/api/youtube/data?channelId=${encodeURIComponent(selectedChannel.id)}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { videos?: RealYouTubeVideo[]; playlists?: RealYouTubePlaylist[] } | null) => {
        if (cancelled || !json) return;
        setChannelVideos(Array.isArray(json.videos) ? json.videos : []);
        setChannelPlaylists(Array.isArray(json.playlists) ? json.playlists : []);
      })
      .catch(() => {
        if (!cancelled) {
          setChannelVideos([]);
          setChannelPlaylists([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingChannelMeta(false);
      });

    return () => {
      cancelled = true;
    };
  }, [item, selectedChannel]);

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

  const addInfoCardRow = () => {
    setInfoCards((prev) => [...prev, { type: "video", label: "", timestamp: "00:30" }]);
  };

  const updateInfoCardRow = (idx: number, patch: Partial<InfoCardDraft>) => {
    setInfoCards((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const removeInfoCardRow = (idx: number) => {
    setInfoCards((prev) => prev.filter((_, i) => i !== idx));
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

  const defaultDescFooter = selectedChannel?.settings?.descriptionFooter || "";
  const finalDescriptionPreview = useMemo(() => {
    const base = isShort ? ensureShortsHashtag(description) : description;
    return appendDefaultDescription(base, defaultDescFooter);
  }, [description, defaultDescFooter, isShort]);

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

    const cleanedInfoCards = infoCards
      .map((c) => ({
        type: c.type,
        label: c.label.trim(),
        timestamp: c.timestamp.trim(),
      }))
      .filter((c) => c.label.length > 0);

    const matchedRelatedVideo = channelVideos.find((v) => v.id === relatedVideoId);
    const matchedPlaylist = channelPlaylists.find((p) => p.id === playlistId);

    const hasChecklistData = Boolean(
      (isShort && relatedVideoId) ||
        (!isShort && (cleanedInfoCards.length > 0 || endScreenNotes.trim() || playlistId)),
    );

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
      if (!isShort && playlistId) {
        fd.append("playlistId", playlistId);
      }
      if (hasChecklistData) {
        fd.append(
          "postUploadChecklist",
          JSON.stringify({
            mode,
            relatedVideoId: isShort ? relatedVideoId : "",
            relatedVideoTitle: isShort ? matchedRelatedVideo?.title || "" : "",
            playlistId: !isShort ? playlistId : "",
            playlistTitle: !isShort ? matchedPlaylist?.title || "" : "",
            infoCards: !isShort ? cleanedInfoCards : [],
            endScreenNotes: !isShort ? endScreenNotes.trim() : "",
          }),
        );
      }

      const qs = selectedChannel?.id
        ? `?channelId=${encodeURIComponent(selectedChannel.id)}`
        : "";
      const res = await fetch(`/api/youtube/videos/upload${qs}`, {
        method: "POST",
        body: fd,
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        videoId?: string;
        title?: string;
        url?: string;
        studioUrl?: string;
        thumbnailWarning?: string | null;
        unverifiedLockNote?: string | null;
        playlistWarning?: string | null;
      };

      if (!res.ok) {
        const msg = data.error || "Failed to upload video to YouTube.";
        setInlineError(msg);
        onError(msg);
        return;
      }

      const kindLabel = isShort ? "YouTube Short" : "YouTube Video";
      const notes = [data.thumbnailWarning, data.unverifiedLockNote, data.playlistWarning]
        .filter(Boolean)
        .join(" ");

      const summaryMsg = scheduleEnabled
        ? `Scheduled ${kindLabel} "${data.title || title.trim()}" & synced MongoDB/R2!${notes ? ` ${notes}` : ""}`
        : `Uploaded ${kindLabel} "${data.title || title.trim()}" & synced MongoDB/R2!${notes ? ` ${notes}` : ""}`;

      onPublished(summaryMsg);

      const uploadedId = data.videoId || "";
      setUploadSuccess({
        videoId: uploadedId,
        title: data.title || title.trim(),
        url: data.url || (uploadedId ? `https://www.youtube.com/watch?v=${uploadedId}` : ""),
        studioUrl:
          data.studioUrl ||
          (uploadedId ? `https://studio.youtube.com/video/${uploadedId}/edit` : "https://studio.youtube.com"),
        mode,
        scheduled: scheduleEnabled,
        channelName: selectedChannel?.accountName || "YouTube Channel",
        playlistTitle: !isShort ? matchedPlaylist?.title || "" : "",
        relatedVideoTitle: isShort ? matchedRelatedVideo?.title || "" : "",
        infoCards: !isShort ? cleanedInfoCards : [],
        endScreenNotes: !isShort ? endScreenNotes.trim() : "",
        notes,
      });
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
      title={
        uploadSuccess
          ? "Upload Complete — Studio Handoff"
          : isShort
            ? "Upload as YouTube Short"
            : "Upload to YouTube (Long Video)"
      }
      description={
        uploadSuccess
          ? `Published to ${uploadSuccess.channelName}. Complete any remaining YouTube Studio settings in one click.`
          : isShort
            ? "Configured for vertical 9:16 Shorts (≤ 3 min, auto #Shorts tag, Related Video checklist)."
            : "Streams MP4 directly from R2 to YouTube, attaches thumbnail & playlist, and plans Info Cards / End Screen."
      }
      className="max-w-2xl"
      footer={
        uploadSuccess ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            {uploadSuccess.url ? (
              <a
                href={uploadSuccess.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              >
                <span>View on YouTube</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <a href={uploadSuccess.studioUrl} target="_blank" rel="noreferrer">
                <Button size="sm">
                  <ExternalLink className="h-4 w-4" />
                  <span>Open in YouTube Studio</span>
                </Button>
              </a>
              <Button variant="secondary" size="sm" onClick={onClose}>
                Done
              </Button>
            </div>
          </div>
        ) : (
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
        )
      }
    >
      {uploadSuccess ? (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/10">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                {uploadSuccess.scheduled ? "Scheduled" : "Uploaded"}:{" "}
                <span>{uploadSuccess.title}</span>
              </p>
              <p className="text-xs text-emerald-800/90 dark:text-emerald-300/90">
                Channel: <strong>{uploadSuccess.channelName}</strong> · Video ID:{" "}
                <code>{uploadSuccess.videoId}</code>
              </p>
              {uploadSuccess.playlistTitle ? (
                <p className="text-xs text-emerald-800/90 dark:text-emerald-300/90">
                  ✓ Added to playlist <strong>{uploadSuccess.playlistTitle}</strong> via YouTube API.
                </p>
              ) : null}
              {uploadSuccess.notes ? (
                <p className="text-xs text-amber-700 dark:text-amber-300">{uploadSuccess.notes}</p>
              ) : null}
            </div>
          </div>

          {/* Saved Post-Upload Action Checklist */}
          <div className="space-y-2.5 rounded-xl border border-zinc-200 bg-zinc-50/80 p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-sky-500" />
                <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  Post-Upload YouTube Studio Action Checklist
                </h4>
              </div>
              <Badge variant="info">Saved to Overview → Pending / Checklist</Badge>
            </div>

            {uploadSuccess.relatedVideoTitle ||
            uploadSuccess.infoCards.length > 0 ||
            uploadSuccess.endScreenNotes ? (
              <ul className="space-y-2 text-xs text-zinc-700 dark:text-zinc-300">
                {uploadSuccess.relatedVideoTitle ? (
                  <li className="flex items-start gap-2 rounded-lg border border-zinc-200/80 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-950">
                    <Link2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-500" />
                    <div>
                      <p className="font-medium text-zinc-900 dark:text-zinc-100">
                        Attach Shorts Related Video
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Select: <strong>{uploadSuccess.relatedVideoTitle}</strong>
                      </p>
                    </div>
                  </li>
                ) : null}

                {uploadSuccess.infoCards.length > 0 ? (
                  <li className="rounded-lg border border-zinc-200/80 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-950">
                    <p className="font-medium text-zinc-900 dark:text-zinc-100">
                      Add Info Cards (&ldquo;i&rdquo; button) — {uploadSuccess.infoCards.length} planned
                    </p>
                    <ul className="mt-1 space-y-1 text-[11px] text-zinc-600 dark:text-zinc-400">
                      {uploadSuccess.infoCards.map((card, i) => (
                        <li key={`${card.timestamp}-${i}`}>
                          • <code>{card.timestamp || "00:00"}</code> [{card.type}] — {card.label}
                        </li>
                      ))}
                    </ul>
                  </li>
                ) : null}

                {uploadSuccess.endScreenNotes ? (
                  <li className="rounded-lg border border-zinc-200/80 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-950">
                    <p className="font-medium text-zinc-900 dark:text-zinc-100">
                      Configure End Screen
                    </p>
                    <p className="mt-0.5 whitespace-pre-wrap text-[11px] text-zinc-600 dark:text-zinc-400">
                      {uploadSuccess.endScreenNotes}
                    </p>
                  </li>
                ) : null}
              </ul>
            ) : (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                No manual Studio follow-ups were queued. You can still open YouTube Studio below to
                review processing, subtitles, or monetization.
              </p>
            )}

            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Note: YouTube Data API v3 does not provide public endpoints for Shorts Related Video,
              Info Cards, or End Screens — click <strong>Open in YouTube Studio</strong> below to
              apply them in seconds.
            </p>
          </div>
        </div>
      ) : (
        <form id="lib-publish-yt-form" onSubmit={handleSubmit} className="space-y-4">
          {/* Target Channel Selector */}
          {youtubeChannels.length > 0 ? (
            <div className="flex flex-col gap-1.5 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex-1">
                <Select
                  id="pub-yt-channel"
                  label="Target YouTube Channel"
                  value={selectedChannel?.id || ""}
                  onChange={(e) => setTargetChannelId(e.target.value)}
                  disabled={submitting}
                >
                  {youtubeChannels.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.accountName} ({c.handle || c.language.toUpperCase()})
                    </option>
                  ))}
                </Select>
              </div>
              {loadingChannelMeta ? (
                <span className="inline-flex h-9 items-center gap-1.5 px-2 text-[11px] text-zinc-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Loading videos &amp; playlists...</span>
                </span>
              ) : null}
            </div>
          ) : null}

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
                <span>Long Video</span>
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
                    {needsVerticalTransform ? "9:16 Vertical Transform" : `${item.aspectRatio} Vertical`}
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
                    <strong>Long Video</strong> above to upload this {formatDuration(durationSec)}{" "}
                    video.
                  </span>
                </p>
              ) : null}

              {needsVerticalTransform ? (
                <div className="flex flex-col gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 sm:flex-row sm:items-center sm:justify-between dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300">
                  <span className="leading-snug">
                    Horizontal (16:9) video detected — choose vertical framing:
                  </span>
                  <select
                    aria-label="9:16 conversion style"
                    value={shortTransform}
                    onChange={(e) => setShortTransform(e.target.value as "fill" | "pad")}
                    disabled={submitting}
                    className="h-7 shrink-0 rounded border border-amber-300 bg-white px-2 text-[11px] font-medium text-zinc-900 dark:border-amber-500/40 dark:bg-zinc-950 dark:text-zinc-100"
                  >
                    <option value="fill">Auto-Crop 9:16</option>
                    <option value="pad">Letterbox 9:16</option>
                  </select>
                </div>
              ) : null}

              <p className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                <Info className="h-3.5 w-3.5 shrink-0" />
                <span>
                  YouTube automatically picks a frame for Shorts (custom thumbnail upload is skipped).
                </span>
              </p>
            </div>
          ) : null}

          {inlineError ? (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{inlineError}</span>
            </div>
          ) : null}

          {/* Adaptive Video Preview */}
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
                  <div className="aspect-[9/16] h-[300px] max-w-full overflow-hidden rounded-2xl border border-zinc-200 bg-black shadow-md dark:border-zinc-800">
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
                      <div className="aspect-[9/16] h-[220px] max-w-full overflow-hidden rounded-xl border border-zinc-200 bg-black dark:border-zinc-800">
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

          {/* Description + Live Auto-Appended Default Description Preview */}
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
            {defaultDescFooter.trim() ? (
              <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/80 p-2.5 text-[11px] dark:border-zinc-800 dark:bg-zinc-900/50">
                <p className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                  <Eye className="h-3 w-3" />
                  <span>
                    Final Description Preview ({selectedChannel?.accountName} Default Description
                    appended at very end)
                  </span>
                </p>
                <p className="mt-1 max-h-24 overflow-y-auto whitespace-pre-wrap break-words text-zinc-600 dark:text-zinc-300">
                  {finalDescriptionPreview}
                </p>
              </div>
            ) : null}
          </div>

          {/* CONDITIONAL SECTION: SHORTS Related Video OR LONG VIDEO Playlist + Info Cards + End Screen */}
          {isShort ? (
            <div className="space-y-2.5 rounded-xl border border-zinc-200 bg-zinc-50/60 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/40">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  <Link2 className="h-3.5 w-3.5 text-sky-500" />
                  <span>Shorts Related Video (Studio Checklist)</span>
                </span>
                <Badge variant="info">Post-Upload Studio Handoff</Badge>
              </div>
              <Select
                id="pub-yt-related-video"
                label="Select existing channel video to link from this Short"
                value={relatedVideoId}
                onChange={(e) => setRelatedVideoId(e.target.value)}
                disabled={submitting || loadingChannelMeta}
              >
                <option value="">None (Do not link a related video)</option>
                {channelVideos.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.title} ({formatDuration(v.durationSec)})
                  </option>
                ))}
              </Select>
              <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  YouTube Data API v3 does not have a public endpoint for Shorts Related Video. We
                  save your selection in our database as a{" "}
                  <strong>Post-Upload Action Checklist</strong> and give you a 1-click{" "}
                  <strong>Open in YouTube Studio</strong> link right after upload.
                </span>
              </p>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50/60 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/40">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  <Layers className="h-3.5 w-3.5 text-sky-500" />
                  <span>Long Video Options · Playlist, Info Cards &amp; End Screen</span>
                </span>
              </div>

              {/* Playlist Selector (Applied via YouTube API playlistItems.insert!) */}
              <div className="space-y-1">
                <Select
                  id="pub-yt-playlist"
                  label="Add to Playlist (Applied Automatically via API)"
                  value={playlistId}
                  onChange={(e) => setPlaylistId(e.target.value)}
                  disabled={submitting || loadingChannelMeta}
                >
                  <option value="">None</option>
                  {channelPlaylists.map((pl) => (
                    <option key={pl.id} value={pl.id}>
                      {pl.title} ({pl.itemCount} videos)
                    </option>
                  ))}
                </Select>
                <p className="flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                  <ListVideo className="h-3 w-3 shrink-0" />
                  <span>Playlist assignment runs automatically via playlistItems.insert right after upload.</span>
                </p>
              </div>

              {/* Info Cards ("i" button) Planner */}
              <div className="space-y-2 border-t border-zinc-200/80 pt-3 dark:border-zinc-800">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
                    Info Cards (&ldquo;i&rdquo; button) Planner
                  </span>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="h-7 px-2 text-[11px]"
                    onClick={addInfoCardRow}
                    disabled={submitting}
                  >
                    <Plus className="h-3 w-3" />
                    <span>Add Info Card</span>
                  </Button>
                </div>

                {infoCards.length === 0 ? (
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Optional: Plan timestamps &amp; linked videos/playlists to add as Info Cards in
                    YouTube Studio right after upload.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {infoCards.map((card, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 gap-2 rounded-lg border border-zinc-200 bg-white p-2 sm:grid-cols-12 dark:border-zinc-800 dark:bg-zinc-950"
                      >
                        <select
                          aria-label="Info card type"
                          value={card.type}
                          onChange={(e) =>
                            updateInfoCardRow(idx, {
                              type: e.target.value as "video" | "playlist" | "link",
                            })
                          }
                          disabled={submitting}
                          className="h-8 rounded border border-zinc-200 bg-white px-2 text-xs text-zinc-800 sm:col-span-3 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                        >
                          <option value="video">Video</option>
                          <option value="playlist">Playlist</option>
                          <option value="link">Link</option>
                        </select>
                        <input
                          placeholder="Card label / target video title"
                          value={card.label}
                          onChange={(e) => updateInfoCardRow(idx, { label: e.target.value })}
                          disabled={submitting}
                          className="h-8 rounded border border-zinc-200 bg-white px-2.5 text-xs text-zinc-900 sm:col-span-6 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                        />
                        <div className="flex items-center gap-1 sm:col-span-3">
                          <input
                            placeholder="01:25"
                            value={card.timestamp}
                            onChange={(e) => updateInfoCardRow(idx, { timestamp: e.target.value })}
                            disabled={submitting}
                            className="h-8 w-full rounded border border-zinc-200 bg-white px-2 font-mono text-xs text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 shrink-0 text-red-500"
                            onClick={() => removeInfoCardRow(idx)}
                            aria-label="Remove info card"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* End Screen Planner */}
              <div className="space-y-1.5 border-t border-zinc-200/80 pt-3 dark:border-zinc-800">
                <label
                  htmlFor="pub-yt-endscreen"
                  className="text-xs font-medium text-zinc-800 dark:text-zinc-200"
                >
                  End Screen Plan (Saved to Post-Upload Studio Checklist)
                </label>
                <textarea
                  id="pub-yt-endscreen"
                  rows={2}
                  value={endScreenNotes}
                  onChange={(e) => setEndScreenNotes(e.target.value)}
                  disabled={submitting}
                  placeholder="e.g., Last 20s: Subscribe circle + Best for Viewer + Link to Data Center 3D video"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                />
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Info Cards &amp; End Screens are not exposed in YouTube Data API v3; your plan is
                  saved with a 1-click YouTube Studio link right after upload.
                </p>
              </div>
            </div>
          )}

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
      )}
    </Modal>
  );
}
