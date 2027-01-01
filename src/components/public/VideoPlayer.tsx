"use client";

import {
  AlertCircle,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn, formatDuration } from "@/lib/utils";

export interface VideoPlayerProps {
  src: string;
  poster?: string;
  title?: string;
  variant?: "standard" | "short";
  autoPlay?: boolean;
  loop?: boolean;
  className?: string;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2] as const;

export function VideoPlayer({
  src,
  poster,
  title,
  variant = "standard",
  autoPlay = false,
  loop = false,
  className,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [muted, setMuted] = useState(autoPlay);
  const [volume, setVolume] = useState(1);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleHideControls = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    setControlsVisible(true);
    hideTimerRef.current = setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) {
        setControlsVisible(false);
      }
    }, 2600);
  }, []);

  useEffect(() => {
    setErrorMsg(null);
    setCurrentTime(0);
    setDuration(0);
    setBufferedEnd(0);
    setBuffering(false);
    setPlaying(false);
  }, [src]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (autoPlay) {
      v.muted = true;
      setMuted(true);
      const p = v.play();
      if (p) {
        p.then(() => setPlaying(true)).catch(() => setPlaying(false));
      }
    } else {
      v.pause();
      setPlaying(false);
    }
  }, [autoPlay, src]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, []);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    setErrorMsg(null);
    if (v.paused || v.ended) {
      const p = v.play();
      if (p) {
        p.then(() => {
          setPlaying(true);
          scheduleHideControls();
        }).catch(() => {
          setErrorMsg("Tap Play again or check your network connection.");
        });
      }
    } else {
      v.pause();
      setPlaying(false);
      setControlsVisible(true);
    }
  }, [scheduleHideControls]);

  const toggleMute = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    const nextMuted = !v.muted;
    v.muted = nextMuted;
    setMuted(nextMuted);
    if (!nextMuted && v.volume === 0) {
      v.volume = 0.8;
      setVolume(0.8);
    }
  }, []);

  const handleVolumeChange = (val: number) => {
    const v = videoRef.current;
    if (!v) return;
    const clamped = Math.max(0, Math.min(1, val));
    v.volume = clamped;
    v.muted = clamped === 0;
    setVolume(clamped);
    setMuted(clamped === 0);
  };

  const handleSeek = (nextTime: number) => {
    const v = videoRef.current;
    if (!v || !Number.isFinite(nextTime)) return;
    v.currentTime = Math.max(0, Math.min(duration || 0, nextTime));
    setCurrentTime(v.currentTime);
    scheduleHideControls();
  };

  const cycleSpeed = () => {
    const v = videoRef.current;
    if (!v) return;
    const idx = SPEED_OPTIONS.indexOf(playbackRate as (typeof SPEED_OPTIONS)[number]);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    v.playbackRate = next;
    setPlaybackRate(next);
  };

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fallback for iOS Safari native video fullscreen
      const v = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
      v?.webkitEnterFullscreen?.();
    }
  };

  const handleRetry = () => {
    const v = videoRef.current;
    if (!v) return;
    setErrorMsg(null);
    setBuffering(true);
    v.load();
    v.play().catch(() => undefined);
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onMouseMove={scheduleHideControls}
      onMouseLeave={() => playing && setControlsVisible(false)}
      onKeyDown={(e) => {
        if (e.key === " " || e.key === "k") {
          e.preventDefault();
          togglePlay();
        } else if (e.key === "m") {
          e.preventDefault();
          toggleMute();
        } else if (e.key === "f" && variant === "standard") {
          e.preventDefault();
          void toggleFullscreen();
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          handleSeek(currentTime + 5);
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          handleSeek(currentTime - 5);
        }
      }}
      className={cn(
        "group relative select-none overflow-hidden bg-black focus:outline-none",
        variant === "standard" ? "aspect-video w-full" : "h-full w-full",
        className,
      )}
    >
      <video
        ref={videoRef}
        src={src}
        poster={poster || undefined}
        playsInline
        loop={loop}
        muted={muted}
        preload="metadata"
        suppressHydrationWarning
        aria-label={title || "Video player"}
        onClick={togglePlay}
        onLoadStart={() => setBuffering(true)}
        onLoadedMetadata={(e) => {
          setDuration(e.currentTarget.duration || 0);
          setBuffering(false);
        }}
        onCanPlay={() => setBuffering(false)}
        onWaiting={() => setBuffering(true)}
        onPlaying={() => {
          setPlaying(true);
          setBuffering(false);
          setErrorMsg(null);
        }}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          if (!loop) {
            setPlaying(false);
            setControlsVisible(true);
          }
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          setCurrentTime(el.currentTime || 0);
          if (el.buffered && el.buffered.length > 0) {
            setBufferedEnd(el.buffered.end(el.buffered.length - 1));
          }
        }}
        onError={() => {
          setBuffering(false);
          setPlaying(false);
          setErrorMsg("Unable to stream this video right now. Click Retry to reload.");
        }}
        className={cn(
          "h-full w-full cursor-pointer",
          variant === "short" ? "object-cover" : "object-contain",
        )}
      />

      {/* Center Buffering Spinner */}
      {buffering && !errorMsg ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
          <Loader2 className="h-9 w-9 animate-spin text-white drop-shadow" />
        </div>
      ) : null}

      {/* Center Play Overlay when Paused */}
      {!playing && !buffering && !errorMsg ? (
        <button
          type="button"
          onClick={togglePlay}
          aria-label="Play video"
          className="absolute inset-0 flex items-center justify-center bg-black/20 transition-colors hover:bg-black/30 cursor-pointer"
        >
          <span className="flex h-14 w-14 items-center justify-center rounded-full border border-white/25 bg-black/65 text-white shadow-lg backdrop-blur-sm transition-transform hover:scale-105">
            <Play className="ml-0.5 h-6 w-6 fill-current" />
          </span>
        </button>
      ) : null}

      {/* Error Fallback Overlay */}
      {errorMsg ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-zinc-950/90 px-6 text-center text-white">
          <AlertCircle className="h-8 w-8 text-red-400" />
          <p className="max-w-xs text-xs leading-relaxed text-zinc-200">{errorMsg}</p>
          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Retry Stream</span>
          </button>
        </div>
      ) : null}

      {/* Top-Right Compact Controls for Shorts Variant (Sound + Speed) */}
      {variant === "short" ? (
        <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
          <button
            type="button"
            onClick={cycleSpeed}
            title="Playback speed"
            className="flex h-8 items-center justify-center rounded-full border border-white/15 bg-black/45 px-2.5 font-mono text-[11px] font-medium text-white backdrop-blur-md transition-colors hover:bg-black/65 cursor-pointer"
          >
            {playbackRate}x
          </button>
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? "Unmute" : "Mute"}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-md transition-colors hover:bg-black/65 cursor-pointer"
          >
            {muted || volume === 0 ? (
              <VolumeX className="h-4 w-4" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
          </button>
        </div>
      ) : null}

      {/* Bottom Controls: Ultra-slim Scrubber for Shorts OR Full Controls Bar for Standard Videos */}
      {variant === "short" ? (
        <div className="absolute right-0 bottom-0 left-0 z-30 px-0">
          <div className="group/scrub relative flex h-4 items-end">
            <div className="relative h-1 w-full overflow-hidden bg-white/25 transition-all group-hover/scrub:h-1.5">
              <div
                className="absolute inset-y-0 left-0 bg-white/40"
                style={{ width: `${bufferedPct}%` }}
              />
              <div
                className="absolute inset-y-0 left-0 bg-emerald-400"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <input
              type="range"
              aria-label="Seek short timeline"
              min={0}
              max={duration || 100}
              step={0.1}
              value={currentTime}
              onChange={(e) => handleSeek(Number(e.target.value))}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </div>
        </div>
      ) : (
        <div
          className={cn(
            "absolute right-0 bottom-0 left-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-3 pt-8 pb-2.5 text-white transition-opacity duration-200",
            controlsVisible || !playing ? "opacity-100" : "pointer-events-none opacity-0",
          )}
        >
          {/* Seekable Timeline Scrubber */}
          <div className="relative mb-2 flex h-3 items-center">
            <div className="relative h-1 w-full overflow-hidden rounded-full bg-white/25">
              <div
                className="absolute inset-y-0 left-0 bg-white/40"
                style={{ width: `${bufferedPct}%` }}
              />
              <div
                className="absolute inset-y-0 left-0 bg-emerald-400"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <input
              type="range"
              aria-label="Seek video timeline"
              min={0}
              max={duration || 100}
              step={0.1}
              value={currentTime}
              onChange={(e) => handleSeek(Number(e.target.value))}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </div>

          {/* Control Buttons Row */}
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={playing ? "Pause" : "Play"}
                className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/15 cursor-pointer"
              >
                {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={muted ? "Unmute" : "Mute"}
                  className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/15 cursor-pointer"
                >
                  {muted || volume === 0 ? (
                    <VolumeX className="h-4 w-4" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
                <input
                  type="range"
                  aria-label="Volume"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  className="hidden h-1 w-16 cursor-pointer accent-white sm:block"
                />
              </div>

              <span className="font-mono text-[11px] text-white/90">
                {formatDuration(currentTime)} / {formatDuration(duration)}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={cycleSpeed}
                title="Playback speed"
                className="rounded-md px-2 py-1 font-mono text-[11px] font-medium hover:bg-white/15 cursor-pointer"
              >
                {playbackRate}x
              </button>

              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/15 cursor-pointer"
              >
                {isFullscreen ? (
                  <Minimize className="h-4 w-4" />
                ) : (
                  <Maximize className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
