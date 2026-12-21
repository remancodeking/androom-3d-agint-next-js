"use client";

import type React from "react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ChannelLanguageCode, IChannelSettings, PlatformName } from "@/models/PlatformAccount";

export interface ConnectedChannelItem {
  id: string;
  platform: PlatformName;
  accountName: string;
  handle: string;
  channelId: string;
  language: ChannelLanguageCode;
  isDefault: boolean;
  avatarUrl: string;
  bannerUrl: string;
  subscriberCount: number;
  videoCount: number;
  viewCount: number;
  mode: string;
  tokenExpiresAt: string | null;
  tokenRefreshFailures: number;
  lastSyncedAt: string | null;
  settings: IChannelSettings;
}

interface ChannelContextValue {
  channels: ConnectedChannelItem[];
  activeChannel: ConnectedChannelItem | null;
  activeChannelId: string | null;
  loading: boolean;
  selectChannel: (id: string) => Promise<void>;
  refreshChannels: () => Promise<void>;
  settingsChannel: ConnectedChannelItem | null;
  openChannelSettings: (channel: ConnectedChannelItem) => void;
  closeChannelSettings: () => void;
}

const ChannelContext = createContext<ChannelContextValue | null>(null);
const STORAGE_KEY = "agent_active_channel_id";

export function ChannelProvider({ children }: { children: React.ReactNode }) {
  const [channels, setChannels] = useState<ConnectedChannelItem[]>([]);
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [settingsChannel, setSettingsChannel] = useState<ConnectedChannelItem | null>(null);

  const refreshChannels = useCallback(async () => {
    try {
      const res = await fetch("/api/channels", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as {
        channels?: ConnectedChannelItem[];
        activeChannelId?: string | null;
      };
      const list = json.channels || [];
      setChannels(list);

      const stored =
        typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) : null;
      const nextActive =
        list.find((c) => c.id === json.activeChannelId)?.id ||
        list.find((c) => c.id === stored)?.id ||
        list[0]?.id ||
        null;

      setActiveChannelId(nextActive);

      // Keep open settings modal synced with latest saved settings
      setSettingsChannel((prev) =>
        prev ? list.find((c) => c.id === prev.id) || null : null,
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshChannels();
  }, [refreshChannels]);

  const selectChannel = useCallback(async (id: string) => {
    setActiveChannelId(id);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, id);
    }
    await fetch("/api/channels/active", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channelId: id }),
    }).catch(() => undefined);
  }, []);

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === activeChannelId) || channels[0] || null,
    [channels, activeChannelId],
  );

  const value = useMemo<ChannelContextValue>(
    () => ({
      channels,
      activeChannel,
      activeChannelId: activeChannel?.id || null,
      loading,
      selectChannel,
      refreshChannels,
      settingsChannel,
      openChannelSettings: (ch) => setSettingsChannel(ch),
      closeChannelSettings: () => setSettingsChannel(null),
    }),
    [channels, activeChannel, loading, selectChannel, refreshChannels, settingsChannel],
  );

  return <ChannelContext.Provider value={value}>{children}</ChannelContext.Provider>;
}

export function useChannelContext() {
  const ctx = useContext(ChannelContext);
  if (!ctx) {
    throw new Error("useChannelContext must be used inside ChannelProvider");
  }
  return ctx;
}
