"use client";

import { Bell, BellRing, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export interface SubscribeButtonProps {
  channelHandle: string;
  initialCount?: number;
  compact?: boolean;
  onAuthRequired?: () => void;
  onCountChange?: (nextCount: number, subscribed: boolean) => void;
  className?: string;
}

export function SubscribeButton({
  channelHandle,
  initialCount = 0,
  compact = false,
  onAuthRequired,
  onCountChange,
  className,
}: SubscribeButtonProps) {
  const [subscribed, setSubscribed] = useState(false);
  const [count, setCount] = useState(initialCount);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/public/channels/${encodeURIComponent(channelHandle)}/subscribe`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { subscribed?: boolean; subscribersCount?: number } | null) => {
        if (cancelled || !json) return;
        setSubscribed(Boolean(json.subscribed));
        if (typeof json.subscribersCount === "number") {
          setCount(json.subscribersCount);
          onCountChange?.(json.subscribersCount, Boolean(json.subscribed));
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelHandle]);

  const handleToggle = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(
        `/api/public/channels/${encodeURIComponent(channelHandle)}/subscribe`,
        { method: "POST" },
      );
      if (res.status === 401) {
        if (onAuthRequired) {
          onAuthRequired();
        } else if (typeof window !== "undefined") {
          window.location.href = `/login?from=${encodeURIComponent(window.location.pathname)}`;
        }
        return;
      }
      if (res.ok) {
        const json = (await res.json()) as { subscribed: boolean; subscribersCount: number };
        setSubscribed(json.subscribed);
        setCount(json.subscribersCount);
        onCountChange?.(json.subscribersCount, json.subscribed);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      disabled={busy}
      onClick={(e) => void handleToggle(e)}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-full font-semibold transition-colors cursor-pointer disabled:opacity-60",
        compact ? "h-7 px-3 text-[11px]" : "h-9 px-4 text-xs",
        subscribed
          ? "border border-zinc-300 bg-zinc-100 text-zinc-900 hover:bg-zinc-200 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
          : "bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200",
        className,
      )}
    >
      {busy ? (
        <Loader2 className={cn(compact ? "h-3 w-3" : "h-3.5 w-3.5", "animate-spin")} />
      ) : subscribed ? (
        <BellRing className={compact ? "h-3 w-3" : "h-3.5 w-3.5"} />
      ) : (
        <Bell className={compact ? "h-3 w-3" : "h-3.5 w-3.5"} />
      )}
      <span>{subscribed ? "Subscribed" : "Subscribe"}</span>
      {!compact ? (
        <span className="ml-0.5 opacity-70 font-mono text-[11px]">
          · {count.toLocaleString()}
        </span>
      ) : null}
    </button>
  );
}
