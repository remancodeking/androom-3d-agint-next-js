"use client";

import {
  Check,
  ChevronDown,
  Layers,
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
import { type ConnectedChannelItem, useChannelContext } from "./ChannelContext";

const PLATFORM_META: Record<
  PlatformName,
  {
    singular: string;
    plural: string;
    allLabel: string;
    selectLabel: string;
    connectLabel: string;
    metricLabel: string;
    accentClass: string;
  }
> = {
  youtube: {
    singular: "Channel",
    plural: "YouTube Channels",
    allLabel: "All YouTube Channels",
    selectLabel: "Select YouTube Channel",
    connectLabel: "Connect New YouTube Channel",
    metricLabel: "subs",
    accentClass: "text-red-500",
  },
  facebook: {
    singular: "Page",
    plural: "Facebook Pages",
    allLabel: "All Facebook Pages",
    selectLabel: "Select Facebook Page",
    connectLabel: "Connect New Facebook Page",
    metricLabel: "followers",
    accentClass: "text-blue-500",
  },
  tiktok: {
    singular: "Account",
    plural: "TikTok Accounts",
    allLabel: "All TikTok Accounts",
    selectLabel: "Select TikTok Account",
    connectLabel: "Connect New TikTok Account",
    metricLabel: "followers",
    accentClass: "text-zinc-900 dark:text-zinc-100",
  },
};

function PlatformBadgeIcon({
  platform,
  className,
}: {
  platform: PlatformName;
  className?: string;
}) {
  if (platform === "youtube") return <Tv2 className={cn("h-4 w-4 text-red-500", className)} />;
  if (platform === "facebook") return <Share2 className={cn("h-4 w-4 text-blue-500", className)} />;
  return <PlaySquare className={cn("h-4 w-4 text-zinc-900 dark:text-zinc-100", className)} />;
}

function AccountAvatar({
  src,
  name,
  platform,
  size = "sm",
}: {
  src?: string;
  name?: string;
  platform: PlatformName;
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
        alt={name || "Account"}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={cn(
          "shrink-0 rounded-full border border-zinc-200 object-cover dark:border-zinc-700",
          dim,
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
      <PlatformBadgeIcon platform={platform} className="h-3.5 w-3.5" />
    </span>
  );
}

export interface PlatformAccountSelectorProps {
  platform: PlatformName;
  selectedId: string;
  onSelect: (id: string) => void;
  connectHref: string;
  connectDisabled?: boolean;
  showAllOption?: boolean;
  align?: "left" | "right";
  accountsOverride?: ConnectedChannelItem[];
}

interface PopoverPos {
  top: number;
  left: number;
  width: number;
}

/**
 * Dedicated Per-Platform Account / Page Selector Dropdown.
 * Strictly lists ONLY accounts belonging to `platform`, renders via fixed portal
 * (`document.body`) so it never clips inside cards, includes an optional "All" view,
 * per-account Settings gear, and a "+ Connect New..." button.
 */
export function PlatformAccountSelector({
  platform,
  selectedId,
  onSelect,
  connectHref,
  connectDisabled = false,
  showAllOption = true,
  align = "right",
  accountsOverride,
}: PlatformAccountSelectorProps) {
  const { getPlatformChannels, loading, openChannelSettings } = useChannelContext();
  const accounts = accountsOverride ?? getPlatformChannels(platform);
  const meta = PLATFORM_META[platform];

  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<PopoverPos | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const selectedAccount =
    selectedId && selectedId !== "all"
      ? accounts.find((a) => a.id === selectedId) || accounts[0] || null
      : null;

  const isAllSelected = selectedId === "all";

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuWidth = Math.min(320, window.innerWidth - 24);
    const estimatedHeight = 340;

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
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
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
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                <PlatformBadgeIcon platform={platform} className="h-3.5 w-3.5" />
                <span>{meta.plural}</span>
              </span>
              <Badge variant="neutral">{accounts.length}</Badge>
            </div>

            <div className="mt-1.5 max-h-64 space-y-1 overflow-y-auto">
              {showAllOption && accounts.length > 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    onSelect("all");
                    setOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-lg p-2 text-left transition-colors cursor-pointer",
                    isAllSelected
                      ? "bg-zinc-100 dark:bg-zinc-800/90"
                      : "hover:bg-zinc-50 dark:hover:bg-zinc-900",
                  )}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300">
                    <Layers className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {meta.allLabel}
                      </p>
                      {isAllSelected ? <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" /> : null}
                    </div>
                    <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
                      Combined view across {accounts.length} connected {meta.plural.toLowerCase()}
                    </p>
                  </div>
                </button>
              ) : null}

              {accounts.length === 0 ? (
                <p className="px-2 py-4 text-center text-xs text-zinc-500 dark:text-zinc-400">
                  No {meta.plural.toLowerCase()} connected yet.
                </p>
              ) : (
                accounts.map((acc) => {
                  const isActive = !isAllSelected && selectedAccount?.id === acc.id;
                  return (
                    <div
                      key={acc.id}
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
                          onSelect(acc.id);
                          setOpen(false);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                      >
                        <AccountAvatar
                          src={acc.avatarUrl}
                          name={acc.accountName}
                          platform={platform}
                          size="md"
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                              {acc.accountName}
                            </p>
                            {isActive ? (
                              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                            ) : null}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-500 dark:text-zinc-400">
                            <span className="truncate max-w-[130px]">
                              {acc.handle || acc.channelId || acc.id}
                            </span>
                            {typeof acc.subscriberCount === "number" ? (
                              <span>
                                · {acc.subscriberCount.toLocaleString()} {meta.metricLabel}
                              </span>
                            ) : null}
                            <span className="rounded bg-zinc-200/80 px-1 text-[9px] font-semibold uppercase text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200">
                              {acc.language}
                            </span>
                          </div>
                        </div>
                      </button>

                      {/* Per-Account Settings Gear — Last Action on Every Row */}
                      <button
                        type="button"
                        title={`Settings for ${acc.accountName}`}
                        aria-label={`Open settings for ${acc.accountName}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          openChannelSettings(acc);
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

            <div className="mt-2 border-t border-zinc-100 pt-2 dark:border-zinc-800/80">
              {connectDisabled ? (
                <div className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-zinc-400 dark:text-zinc-500">
                  <Plus className="h-3.5 w-3.5" />
                  <span>{meta.connectLabel} (Configure env keys)</span>
                </div>
              ) : (
                <a
                  href={connectHref}
                  onClick={() => setOpen(false)}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  <Plus className={cn("h-3.5 w-3.5", meta.accentClass)} />
                  <span>+ {meta.connectLabel}</span>
                </a>
              )}
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={meta.selectLabel}
        className="flex h-10 min-w-[210px] max-w-[270px] items-center gap-2.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-left transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/90 dark:hover:bg-zinc-800/80 cursor-pointer"
      >
        {isAllSelected ? (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300">
            <Layers className="h-3.5 w-3.5" />
          </span>
        ) : (
          <AccountAvatar
            src={selectedAccount?.avatarUrl}
            name={selectedAccount?.accountName}
            platform={platform}
            size="sm"
          />
        )}

        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            {loading
              ? `Loading ${meta.singular.toLowerCase()}s...`
              : isAllSelected
                ? meta.allLabel
                : selectedAccount
                  ? selectedAccount.accountName
                  : meta.selectLabel}
          </p>
          <p className="truncate text-[10px] text-zinc-500 dark:text-zinc-400">
            {isAllSelected
              ? `${accounts.length} connected`
              : selectedAccount
                ? `${selectedAccount.handle || selectedAccount.channelId} · ${selectedAccount.language.toUpperCase()}`
                : `${accounts.length} connected`}
          </p>
        </div>

        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-zinc-400 transition-transform",
            open && "rotate-180",
          )}
        />
      </button>

      {popover}
    </div>
  );
}
