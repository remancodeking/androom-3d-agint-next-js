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

const STORAGE_KEYS: Record<PlatformName, string> = {
  youtube: "agent_selected_youtube_id",
  facebook: "agent_selected_facebook_id",
  tiktok: "agent_selected_tiktok_id",
};

interface ChannelContextValue {
  channels: ConnectedChannelItem[];
  loading: boolean;
  selectedByPlatform: Record<PlatformName, string>;
  getPlatformChannels: (platform: PlatformName) => ConnectedChannelItem[];
  getSelectedAccount: (platform: PlatformName) => ConnectedChannelItem | null;
  selectPlatformAccount: (platform: PlatformName, id: string) => void;
  refreshChannels: () => Promise<void>;
  settingsChannel: ConnectedChannelItem | null;
  openChannelSettings: (channel: ConnectedChannelItem) => void;
  closeChannelSettings: () => void;
}

const ChannelContext = createContext<ChannelContextValue | null>(null);

export function ChannelProvider({ children }: { children: React.ReactNode }) {
  const [channels, setChannels] = useState<ConnectedChannelItem[]>([]);
  const [selectedByPlatform, setSelectedByPlatform] = useState<Record<PlatformName, string>>({
    youtube: "",
    facebook: "",
    tiktok: "",
  });
  const [loading, setLoading] = useState(true);
  const [settingsChannel, setSettingsChannel] = useState<ConnectedChannelItem | null>(null);

  const refreshChannels = useCallback(async () => {
    try {
      const res = await fetch("/api/channels", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as {
        channels?: ConnectedChannelItem[];
      };
      const list = json.channels || [];
      setChannels(list);

      // Reconcile independent per-platform selections cleanly (never forcing one global account across tabs)
      setSelectedByPlatform((prev) => {
        const next: Record<PlatformName, string> = { ...prev };
        for (const platform of ["youtube", "facebook", "tiktok"] as const) {
          const platformList = list.filter((c) => c.platform === platform);
          const stored =
            typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEYS[platform]) : null;
          const current = prev[platform] || stored || "";

          if (current === "all") {
            next[platform] = "all";
          } else if (platformList.some((c) => c.id === current)) {
            next[platform] = current;
          } else {
            next[platform] = platformList[0]?.id || "";
          }
        }
        return next;
      });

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

  const selectPlatformAccount = useCallback((platform: PlatformName, id: string) => {
    setSelectedByPlatform((prev) => ({ ...prev, [platform]: id }));
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEYS[platform], id);
    }
  }, []);

  const getPlatformChannels = useCallback(
    (platform: PlatformName) => channels.filter((c) => c.platform === platform),
    [channels],
  );

  const getSelectedAccount = useCallback(
    (platform: PlatformName) => {
      const list = channels.filter((c) => c.platform === platform);
      const selectedId = selectedByPlatform[platform];
      if (!selectedId || selectedId === "all") return null;
      return list.find((c) => c.id === selectedId) || list[0] || null;
    },
    [channels, selectedByPlatform],
  );

  const value = useMemo<ChannelContextValue>(
    () => ({
      channels,
      loading,
      selectedByPlatform,
      getPlatformChannels,
      getSelectedAccount,
      selectPlatformAccount,
      refreshChannels,
      settingsChannel,
      openChannelSettings: (ch) => setSettingsChannel(ch),
      closeChannelSettings: () => setSettingsChannel(null),
    }),
    [
      channels,
      loading,
      selectedByPlatform,
      getPlatformChannels,
      getSelectedAccount,
      selectPlatformAccount,
      refreshChannels,
      settingsChannel,
    ],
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
