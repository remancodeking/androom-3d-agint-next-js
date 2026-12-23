"use client";

import { Download, Film, ImagePlus, Loader2, Play, Smartphone, Tv2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Badge, Button, Modal } from "@/components/ui";
import { cn, formatDuration, isRtlText } from "@/lib/utils";
import type { MediaLibraryItem } from "./types";

function getCloudinaryVideoPoster(cloudinaryUrl: string): string {
  if (!cloudinaryUrl || !cloudinaryUrl.includes("/video/upload/")) return "";
  return cloudinaryUrl.replace(/\.(mp4|mov|webm|mkv)(\?.*)?$/i, ".jpg");
}

export interface MediaCardPreviewProps {
  item: MediaLibraryItem;
  isUploadingThumb: boolean;
  onChangeThumbnail: () => void;
  onOpenPlayer: () => void;
}

export function MediaCardPreview({
  item,
  isUploadingThumb,
  onChangeThumbnail,
  onOpenPlayer,
}: MediaCardPreviewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [hoverPlaying, setHoverPlaying] = useState(false);

  const posterSrc = item.thumbnailUrl || getCloudinaryVideoPoster(item.cloudinaryUrl);

  const handleMouseEnter = () => {
    const v = videoRef.current;
    if (!v || !item.cloudinaryUrl) return;
    v.currentTime = 0;
    const playPromise = v.play();
    if (playPromise && typeof playPromise.then === "function") {
      playPromise
        .then(() => setHoverPlaying(true))
        .catch(() => setHoverPlaying(false));
    } else {
      setHoverPlaying(true);
    }
  };

  const handleMouseLeave = () => {
    const v = videoRef.current;
    setHoverPlaying(false);
    if (v) {
      v.pause();
      v.currentTime = 0;
    }
  };

  return (
    <div
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={onOpenPlayer}
      role="button"
      tabIndex={0}
      aria-label={`Play preview of ${item.title}`}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpenPlayer();
        }
      }}
      className="group relative aspect-video w-full overflow-hidden border-b border-zinc-200 bg-zinc-950 dark:border-zinc-800 cursor-pointer"
    >
      {/* Background Muted Hover-to-Play Video */}
      {item.cloudinaryUrl ? (
        <video
          ref={videoRef}
          src={item.cloudinaryUrl}
          muted
          loop
          playsInline
          preload="none"
          className={cn(
            "absolute inset-0 h-full w-full object-cover transition-opacity duration-200",
            hoverPlaying ? "opacity-100" : "opacity-0",
          )}
        />
      ) : null}

      {/* Attached Thumbnail / Poster Image (fades out cleanly while hover-playing) */}
      {posterSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={posterSrc}
          alt={item.title}
          className={cn(
            "relative z-10 h-full w-full object-cover transition-opacity duration-200",
            hoverPlaying ? "opacity-0" : "opacity-100",
          )}
        />
      ) : (
        <div
          className={cn(
            "relative z-10 flex h-full w-full flex-col items-center justify-center text-zinc-500 transition-opacity duration-200",
            hoverPlaying ? "opacity-0" : "opacity-100",
          )}
        >
          <Film className="h-6 w-6" />
          <span className="mt-1 text-[10px] uppercase tracking-wider">{item.aspectRatio} MP4</span>
        </div>
      )}

      {/* Centered Translucent Play Button */}
      <div
        className={cn(
          "pointer-events-none absolute inset-0 z-10 flex items-center justify-center transition-opacity duration-200",
          hoverPlaying ? "opacity-0" : "opacity-100",
        )}
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/50 text-white shadow-md backdrop-blur-sm transition-transform duration-150 group-hover:scale-105 group-hover:bg-black/65">
          <Play className="ml-0.5 h-5 w-5 fill-white" />
        </span>
      </div>

      {/* Top-Left Language & Aspect Badges */}
      <div
        className="absolute top-2.5 left-2.5 z-20 flex items-center gap-1.5"
        onClick={(e) => e.stopPropagation()}
      >
        <Badge variant="neutral" className="border-zinc-700 bg-zinc-950/80 text-white">
          {item.language.toUpperCase()}
        </Badge>
        <Badge variant="neutral" className="border-zinc-700 bg-zinc-950/80 text-white">
          {item.aspectRatio}
        </Badge>
      </div>

      {/* Top-Right Add / Change Thumbnail Overlay Button (unobstructed, stops propagation) */}
      <button
        type="button"
        disabled={isUploadingThumb}
        onClick={(e) => {
          e.stopPropagation();
          onChangeThumbnail();
        }}
        onMouseEnter={(e) => e.stopPropagation()}
        className="absolute top-2.5 right-2.5 z-20 inline-flex items-center gap-1.5 rounded-md border border-zinc-700/80 bg-zinc-950/85 px-2 py-1 text-[11px] font-medium text-zinc-100 transition-colors hover:bg-zinc-900 cursor-pointer"
      >
        {isUploadingThumb ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <ImagePlus className="h-3.5 w-3.5" />
        )}
        <span>{item.thumbnailUrl ? "Change Thumbnail" : "Add Thumbnail"}</span>
      </button>

      {/* Bottom-Left Subtle Hover Hint */}
      {hoverPlaying ? (
        <span className="pointer-events-none absolute bottom-2.5 left-2.5 z-20 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
          Click for sound
        </span>
      ) : null}

      {/* Bottom-Right Duration Badge */}
      <span className="pointer-events-none absolute right-2.5 bottom-2.5 z-20 rounded bg-zinc-950/85 px-1.5 py-0.5 text-[11px] font-medium text-white">
        {formatDuration(item.durationSec)}
      </span>
    </div>
  );
}

export interface MediaPlayerModalProps {
  item: MediaLibraryItem | null;
  onClose: () => void;
  onPublishVideo: (item: MediaLibraryItem) => void;
  onPublishShort: (item: MediaLibraryItem) => void;
}

export function MediaPlayerModal({
  item,
  onClose,
  onPublishVideo,
  onPublishShort,
}: MediaPlayerModalProps) {
  const rtl = item ? isRtlText(item.title) : false;
  const [detectedFormat, setDetectedFormat] = useState<"short" | "long" | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    setDetectedFormat(null);
    setDownloading(false);
  }, [item?.id]);

  const isShortFormat =
    detectedFormat !== null ? detectedFormat === "short" : item?.aspectRatio === "9:16";
  const formatBadgeLabel = isShortFormat ? "Shorts · 9:16" : "Long-form · 16:9";

  const handleDownloadMp4 = () => {
    if (!item) return;
    setDownloading(true);
    const link = document.createElement("a");
    link.href = `/api/media/${encodeURIComponent(item.id)}/download`;
    link.download = `${(item.title || "video").replace(/\.mp4$/i, "")}.mp4`;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => setDownloading(false), 1800);
  };

  return (
    <Modal
      open={Boolean(item)}
      onClose={onClose}
      closeOnBackdropClick={false}
      closeOnEscape={false}
      title={item?.title || "Video Preview"}
      description={
        item
          ? `${formatBadgeLabel} · ${formatDuration(item.durationSec)} · ${item.language.toUpperCase()} · Folder: ${item.folder}`
          : undefined
      }
      className={isShortFormat ? "max-w-md" : "max-w-3xl"}
      footer={
        item ? (
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={downloading}
              onClick={(e) => {
                e.stopPropagation();
                handleDownloadMp4();
              }}
            >
              {downloading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>{downloading ? "Downloading MP4..." : "Download Video"}</span>
            </Button>
            <Button
              type="button"
              variant={isShortFormat ? "secondary" : "primary"}
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                onClose();
                onPublishVideo(item);
              }}
            >
              <Tv2 className="h-4 w-4" />
              <span>Upload Video</span>
            </Button>
            <Button
              type="button"
              variant={isShortFormat ? "primary" : "secondary"}
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                onClose();
                onPublishShort(item);
              }}
            >
              <Smartphone className="h-4 w-4" />
              <span>Upload Short</span>
            </Button>
          </>
        ) : null
      }
    >
      {item ? (
        <div className="space-y-3">
          {/* Format Indicator Bar */}
          <div className="flex items-center justify-between">
            <Badge variant="neutral" className="inline-flex items-center gap-1.5">
              {isShortFormat ? (
                <Smartphone className="h-3 w-3" />
              ) : (
                <Tv2 className="h-3 w-3" />
              )}
              <span>{isShortFormat ? "Shorts Format (9:16)" : "Long-form Format (16:9)"}</span>
            </Badge>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {formatDuration(item.durationSec)}
            </span>
          </div>

          {/* Adaptive Player Frame: Portrait 9:16 for Shorts, Widescreen 16:9 for Long-form */}
          {isShortFormat ? (
            <div className="flex justify-center">
              <div className="aspect-[9/16] h-[62vh] max-h-[600px] max-w-full overflow-hidden rounded-2xl border border-zinc-200 bg-black shadow-lg dark:border-zinc-800">
                <video
                  key={item.id}
                  src={item.cloudinaryUrl}
                  poster={item.thumbnailUrl || undefined}
                  controls
                  autoPlay
                  playsInline
                  onLoadedMetadata={(e) => {
                    const { videoWidth, videoHeight } = e.currentTarget;
                    if (videoWidth > 0 && videoHeight > 0) {
                      setDetectedFormat(videoHeight > videoWidth ? "short" : "long");
                    }
                  }}
                  className="h-full w-full object-contain"
                />
              </div>
            </div>
          ) : (
            <div className="aspect-video w-full overflow-hidden rounded-xl border border-zinc-200 bg-black shadow-sm dark:border-zinc-800">
              <video
                key={item.id}
                src={item.cloudinaryUrl}
                poster={item.thumbnailUrl || undefined}
                controls
                autoPlay
                playsInline
                onLoadedMetadata={(e) => {
                  const { videoWidth, videoHeight } = e.currentTarget;
                  if (videoWidth > 0 && videoHeight > 0) {
                    setDetectedFormat(videoHeight > videoWidth ? "short" : "long");
                  }
                }}
                className="h-full w-full object-contain"
              />
            </div>
          )}

          {item.description ? (
            <p
              dir={rtl || isRtlText(item.description) ? "rtl" : "ltr"}
              className={cn(
                "text-xs leading-relaxed text-zinc-600 dark:text-zinc-300",
                (rtl || isRtlText(item.description)) && "font-urdu text-right",
              )}
            >
              {item.description}
            </p>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
