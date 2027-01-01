"use client";

import { Film } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export interface VideoThumbnailProps {
  thumbnailUrl?: string | null;
  videoUrl?: string | null;
  alt: string;
  className?: string;
  seekSeconds?: number;
  fallbackLabel?: string;
}

/**
 * Displays a custom thumbnail if available; otherwise automatically loads the video
 * metadata and seeks to ~2.5s (2–3 seconds into the clip) so cards never render
 * a blank placeholder or a black 0:00 intro frame.
 */
export function VideoThumbnail({
  thumbnailUrl,
  videoUrl,
  alt,
  className,
  seekSeconds = 2.5,
  fallbackLabel,
}: VideoThumbnailProps) {
  const cleanThumb = (thumbnailUrl || "").trim();
  const cleanVideo = (videoUrl || "").trim();

  const [imgFailed, setImgFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [frameReady, setFrameReady] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    setImgFailed(false);
  }, [cleanThumb]);

  useEffect(() => {
    setVideoFailed(false);
    setFrameReady(false);
  }, [cleanVideo]);

  const showImage = Boolean(cleanThumb) && !imgFailed;
  const showAutoVideo = !showImage && Boolean(cleanVideo) && !videoFailed;

  if (showImage) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={cleanThumb}
        alt={alt}
        loading="lazy"
        onError={() => setImgFailed(true)}
        className={cn("h-full w-full object-cover", className)}
      />
    );
  }

  if (showAutoVideo) {
    return (
      <div className={cn("relative h-full w-full overflow-hidden bg-zinc-950", className)}>
        <video
          ref={videoRef}
          src={cleanVideo}
          muted
          playsInline
          preload="metadata"
          aria-label={alt}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            try {
              const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
              if (dur > 0) {
                const target =
                  dur > seekSeconds + 0.3
                    ? seekSeconds
                    : Math.min(Math.max(0.4, dur * 0.35), Math.max(0, dur - 0.1));
                v.currentTime = target;
              } else {
                v.currentTime = seekSeconds;
              }
            } catch {
              setFrameReady(true);
            }
          }}
          onSeeked={() => setFrameReady(true)}
          onLoadedData={() => setFrameReady(true)}
          onError={() => setVideoFailed(true)}
          className={cn(
            "h-full w-full object-cover transition-opacity duration-200",
            frameReady ? "opacity-100" : "opacity-0",
          )}
        />
        {!frameReady ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-zinc-900/90 text-zinc-500">
            <Film className="h-5 w-5 animate-pulse" />
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex h-full w-full flex-col items-center justify-center bg-zinc-900 text-zinc-500",
        className,
      )}
    >
      <Film className="h-6 w-6" />
      {fallbackLabel ? (
        <span className="mt-1 text-[10px] font-medium uppercase tracking-wider">
          {fallbackLabel}
        </span>
      ) : null}
    </div>
  );
}
