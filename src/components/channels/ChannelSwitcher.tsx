"use client";

import {
  Check,
  ChevronDown,
  Globe,
  PlaySquare,
  Plus,
  Settings,
  Share2,
  Tv2,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils";
import type { PlatformName } from "@/models/PlatformAccount";
import { useChannelContext } from "./ChannelContext";

function PlatformIcon({ platform, className }: { platform: PlatformName; className?: string }) {
  if (platform === "youtube") return <Tv2 className={cn("h-3.5 w-3.5 text-red-500", className)} />;
  if (platform === "tiktok")
    return <PlaySquare className={cn("h-3.5 w-3.5 text-zinc-900 dark:text-zinc-100", className)} />;
  return <Share2 className={cn("h-3.5 w-3.5 text-blue-500", className)} />;
}

function ChannelAvatar({
  src,
  name,
  platform,
  size = "sm",
}: {
  src?: string;
  name?: string;
  platform?: PlatformName;
  size?: "sm" | "md";
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const dim = size === "md" ? "h-8 w-8" : "h-7 w-7";

  if (src && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={name || "Channel"}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={cn(
          dim,
          "shrink-0 rounded-full border border-zinc-200 object-cover dark:border-zinc-700",
        )}
      />
    );
  }

  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300",
        dim,
      )}
    >
      {platform ? <PlatformIcon platform={platform} /> : <Globe className="h-3.5 w-3.5" />}
    </span>
  );
}

export interface ChannelSwitcherProps {
  compact?: boolean;
  align?: "left" | "right";
}

interface PopoverPos {
  top: number;
  left: number;
  width: number;
}

/**
 * Facebook-style Multi-Channel Switcher Dropdown (YouTube + TikTok + Facebook).
 * Renders its popover in a fixed portal (`document.body`) so it NEVER clips inside
 * cards, sidebars, or scroll containers on desktop or mobile.
 */
export function ChannelSwitcher({ compact = false, align = "left" }: ChannelSwitcherProps) {
  const {
    channels,
    activeChannel,
    loading,
    selectChannel,
    openChannelSettings,
  } = useChannelContext();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<PopoverPos | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuWidth = Math.min(288, window.innerWidth - 24);
    const estimatedHeight = 320;

    let left = align === "right" ? rect.right - menuWidth : rect.left;
    left = Math.max(12, Math.min(left, window.innerWidth - menuWidth - 12));

    const spaceBelow = window.innerHeight - rect.bottom;
    const top =
      spaceBelow < 220 && rect.top > estimatedHeight
        ? Math.max(12, rect.top - estimatedHeight - 8)
        : rect.bottom + 8;

    setPos({ top, left, width: menuWidth });
  }, [align]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onReposition = () => updatePosition();

    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, true);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [open, updatePosition]);

  const popover =
    open && pos && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={menuRef}
            style={{
              position: "fixed",
              top: pos.top,
              left: pos.left,
              width: pos.width,
            }}
            className="z-[90] rounded-xl border border-zinc-200 bg-white p-2 shadow-2xl dark:border-zinc-800 dark:bg-[#0c0c0f]"
          >
            <div className="flex items-center justify-between border-b border-zinc-100 px-2 pb-2 dark:border-zinc-800/80">
              <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                Connected Channels
              </span>
              <Badge variant="neutral">{channels.length}</Badge>
            </div>

            <div className="mt-1.5 max-h-64 space-y-1 overflow-y-auto">
              {channels.length === 0 ? (
                <p className="px-2 py-4 text-center text-xs text-zinc-500 dark:text-zinc-400">
                  No channels connected yet.
                </p>
              ) : (
                channels.map((ch) => {
                  const isActive = activeChannel?.id === ch.id;
                  return (
                    <div
                      key={ch.id}
                      className={cn(
                        "flex items-center gap-2 rounded-lg p-1.5 transition-colors",
                        isActive
                          ? "bg-zinc-100 dark:bg-zinc-800/90"
                          : "hover:bg-zinc-50 dark:hover:bg-zinc-900",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          void selectChannel(ch.id);
                          setOpen(false);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                      >
                        <ChannelAvatar
                          src={ch.avatarUrl}
                          name={ch.accountName}
                          platform={ch.platform}
                          size="md"
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                              {ch.accountName}
                            </p>
                            {isActive ? (
                              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                            ) : null}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 text-[10px] capitalize text-zinc-500 dark:text-zinc-400">
                              <PlatformIcon platform={ch.platform} className="h-2.5 w-2.5" />
                              {ch.platform}
                            </span>
                            <span className="rounded bg-zinc-200/80 px-1 text-[9px] font-semibold uppercase text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200">
                              {ch.language}
                            </span>
                          </div>
                        </div>
                      </button>

                      {/* Per-Channel Settings Icon — STRICTLY Last Action on Every Channel Row */}
                      <button
                        type="button"
                        title={`Settings for ${ch.accountName}`}
                        aria-label={`Open settings for ${ch.accountName}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          openChannelSettings(ch);
                          setOpen(false);
                        }}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-200/80 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-700 dark:hover:text-zinc-100 cursor-pointer"
                      >
                        <Settings className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="mt-2 space-y-1 border-t border-zinc-100 pt-2 dark:border-zinc-800/80">
              <a
                href="/api/auth/youtube/connect"
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <Plus className="h-3.5 w-3.5 text-red-500" />
                <span>Add YouTube Channel (Same OAuth)</span>
              </a>
              <a
                href="/dashboard/tiktok"
                onClick={() => setOpen(false)}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Connect TikTok Channel</span>
              </a>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="relative w-full">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Switch active channel"
        className={cn(
          "flex items-center gap-2.5 rounded-lg border border-zinc-200 bg-zinc-50/80 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900/70 dark:hover:bg-zinc-800/80 cursor-pointer",
          compact ? "h-9 w-9 justify-center p-0" : "w-full px-2.5 py-2 text-left",
        )}
      >
        <ChannelAvatar
          src={activeChannel?.avatarUrl}
          name={activeChannel?.accountName}
          platform={activeChannel?.platform}
          size="sm"
        />

        {!compact ? (
          <>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                {loading
                  ? "Loading channels..."
                  : activeChannel
                    ? activeChannel.accountName
                    : "No Channel Connected"}
              </p>
              <div className="mt-0.5 flex items-center gap-1.5">
                {activeChannel ? (
                  <>
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase text-zinc-500 dark:text-zinc-400">
                      <PlatformIcon platform={activeChannel.platform} className="h-3 w-3" />
                      {activeChannel.platform}
                    </span>
                    <span className="rounded bg-zinc-200/80 px-1 py-0.2 text-[9px] font-semibold uppercase text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                      {activeChannel.language}
                    </span>
                  </>
                ) : (
                  <span className="text-[10px] text-zinc-500">Connect YouTube or TikTok</span>
                )}
              </div>
            </div>
            <ChevronDown
              className={cn(
                "h-4 w-4 shrink-0 text-zinc-400 transition-transform",
                open && "rotate-180",
              )}
            />
          </>
        ) : null}
      </button>

      {popover}
    </div>
  );
}
