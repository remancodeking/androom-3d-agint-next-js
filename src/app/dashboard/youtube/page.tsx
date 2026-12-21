"use client";

import {
  AlertCircle,
  CheckCircle2,
  CloudUpload,
  ExternalLink,
  Eye,
  FileEdit,
  Film,
  Link2,
  ListPlus,
  ListVideo,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ThumbsUp,
  Trash2,
  Tv2,
  Unlink,
  Users,
  X,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useChannelContext } from "@/components/channels/ChannelContext";
import { PlatformAccountSelector } from "@/components/channels/PlatformAccountSelector";
import { OtpConfirmModal } from "@/components/security/OtpConfirmModal";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Modal,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
} from "@/components/ui";
import { ChannelBrandingPanel } from "@/components/youtube/ChannelBrandingPanel";
import type { ToastNotice } from "@/components/youtube/constants";
import { EditVideoModal } from "@/components/youtube/EditVideoModal";
import {
  AddToPlaylistModal,
  ManagePlaylistItemsModal,
  PlaylistFormModal,
} from "@/components/youtube/PlaylistModals";
import { UploadVideoModal } from "@/components/youtube/UploadVideoModal";
import { cn, formatDuration, formatShortDate, isRtlText } from "@/lib/utils";
import type {
  RealYouTubePlaylist,
  RealYouTubeVideo,
  YouTubeChannelSummary,
} from "@/lib/youtube";

type YouTubeTab = "overview" | "videos" | "playlists" | "branding";
type VideoFilter = "all" | "shorts" | "videos" | "public" | "unlisted" | "private";

interface YouTubeLiveResponse {
  configured: boolean;
  connected: boolean;
  redirectUri: string;
  channelMongoId?: string | null;
  channel: YouTubeChannelSummary | null;
  videos: RealYouTubeVideo[];
  playlists: RealYouTubePlaylist[];
  lastSyncedAt?: string;
  apiError?: string | null;
}

function privacyBadgeVariant(status: string): "success" | "warning" | "neutral" {
  if (status === "public") return "success";
  if (status === "unlisted") return "warning";
  return "neutral";
}

function YouTubePageContent() {
  const searchParams = useSearchParams();
  const oauthConnectedParam = searchParams.get("connected") === "1";
  const oauthErrorParam = searchParams.get("error");
  const {
    channels,
    selectedByPlatform,
    selectPlatformAccount,
    openChannelSettings,
    refreshChannels,
  } = useChannelContext();
  const selectedYouTubeId = selectedByPlatform.youtube;

  const [tab, setTab] = useState<YouTubeTab>("overview");
  const [data, setData] = useState<YouTubeLiveResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [disconnectOtpOpen, setDisconnectOtpOpen] = useState(false);

  // Videos tab search & filter
  const [videoSearch, setVideoSearch] = useState("");
  const [videoFilter, setVideoFilter] = useState<VideoFilter>("all");

  // Modals state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [editingVideo, setEditingVideo] = useState<RealYouTubeVideo | null>(null);
  const [playlistPickerVideo, setPlaylistPickerVideo] = useState<RealYouTubeVideo | null>(null);
  const [deletingVideo, setDeletingVideo] = useState<RealYouTubeVideo | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);
  const [editingPlaylist, setEditingPlaylist] = useState<RealYouTubePlaylist | null>(null);
  const [managingPlaylist, setManagingPlaylist] = useState<RealYouTubePlaylist | null>(null);
  const [deletingPlaylist, setDeletingPlaylist] = useState<RealYouTubePlaylist | null>(null);
  const [bannerBroken, setBannerBroken] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);

  useEffect(() => {
    setBannerBroken(false);
  }, [data?.channel?.bannerUrl]);

  useEffect(() => {
    setAvatarBroken(false);
  }, [data?.channel?.avatarUrl]);

  // Toast stack
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const pushToast = useCallback((type: ToastNotice["type"], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6000);
  }, []);

  const loadYouTubeData = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setSyncing(true);
      else setLoading(true);
      try {
        const url = selectedYouTubeId
          ? `/api/youtube/data?channelId=${encodeURIComponent(selectedYouTubeId)}`
          : "/api/youtube/data";
        const res = await fetch(url, { cache: "no-store" });
        if (res.ok) {
          const json = (await res.json()) as YouTubeLiveResponse;
          setData(json);
        }
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [selectedYouTubeId],
  );

  useEffect(() => {
    void loadYouTubeData(false);
    if (oauthConnectedParam) {
      void refreshChannels();
    }
  }, [loadYouTubeData, oauthConnectedParam, refreshChannels]);

  const handleDisconnectWithOtp = async (otpProof: string) => {
    const targetId =
      data?.channelMongoId && data.channelMongoId !== "all"
        ? data.channelMongoId
        : selectedYouTubeId && selectedYouTubeId !== "all"
          ? selectedYouTubeId
          : "";
    const endpoint = targetId
      ? `/api/channels/${encodeURIComponent(targetId)}`
      : "/api/youtube/status";
    const res = await fetch(endpoint, {
      method: "DELETE",
      headers: { "x-otp-proof": otpProof },
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      pushToast("error", json.error || "Failed to disconnect YouTube channel.");
      return;
    }
    pushToast("info", "Disconnected YouTube channel.");
    await refreshChannels();
    await loadYouTubeData(false);
  };

  const handleDeleteVideoWithOtp = async (otpProof: string) => {
    if (!deletingVideo) return;
    setDeletingBusy(true);
    try {
      const res = await fetch(`/api/youtube/videos/${encodeURIComponent(deletingVideo.id)}`, {
        method: "DELETE",
        headers: { "x-otp-proof": otpProof },
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        pushToast("error", json.error || "Failed to delete video.");
        return;
      }
      pushToast("success", `Permanently deleted "${deletingVideo.title}".`);
      setDeletingVideo(null);
      await loadYouTubeData(true);
    } catch {
      pushToast("error", "Network error while deleting video.");
    } finally {
      setDeletingBusy(false);
    }
  };

  const handleDeletePlaylistConfirm = async () => {
    if (!deletingPlaylist) return;
    setDeletingBusy(true);
    try {
      const res = await fetch(
        `/api/youtube/playlists/${encodeURIComponent(deletingPlaylist.id)}`,
        { method: "DELETE" },
      );
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        pushToast("error", json.error || "Failed to delete playlist.");
        return;
      }
      pushToast("success", `Deleted playlist "${deletingPlaylist.title}".`);
      setDeletingPlaylist(null);
      await loadYouTubeData(true);
    } catch {
      pushToast("error", "Network error while deleting playlist.");
    } finally {
      setDeletingBusy(false);
    }
  };

  const isConfigured = data?.configured ?? false;
  const isConnected = data?.connected ?? false;
  const channel = data?.channel ?? null;
  const videos = useMemo(() => data?.videos ?? [], [data?.videos]);
  const playlists = useMemo(() => data?.playlists ?? [], [data?.playlists]);

  const filteredVideos = useMemo(() => {
    const q = videoSearch.trim().toLowerCase();
    return videos.filter((v) => {
      const isShort = v.durationSec > 0 && v.durationSec <= 61;
      if (videoFilter === "shorts" && !isShort) return false;
      if (videoFilter === "videos" && isShort) return false;
      if (
        (videoFilter === "public" || videoFilter === "unlisted" || videoFilter === "private") &&
        v.privacyStatus !== videoFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        v.title.toLowerCase().includes(q) ||
        v.description.toLowerCase().includes(q) ||
        v.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [videos, videoSearch, videoFilter]);

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-red-500 dark:border-zinc-800 dark:bg-zinc-900">
            <Tv2 className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              YouTube
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Live channel profile, uploads, playlists, and branding via YouTube Data API v3.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isConnected ? (
            <>
              <Button size="sm" onClick={() => setUploadOpen(true)}>
                <CloudUpload className="h-4 w-4" />
                <span>Upload Video</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void loadYouTubeData(true)}
                disabled={syncing}
              >
                <RefreshCw className={cn("h-4 w-4", syncing && "animate-spin")} />
                <span>{syncing ? "Syncing..." : "Sync Now"}</span>
              </Button>
            </>
          ) : null}
          <Badge variant={isConnected ? "success" : isConfigured ? "info" : "warning"}>
            {loading
              ? "Checking..."
              : isConnected
                ? "Channel Connected"
                : isConfigured
                  ? "OAuth Ready"
                  : "Keys Not Set"}
          </Badge>
        </div>
      </div>

      {/* Callback Feedback Banners */}
      {oauthConnectedParam ? (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>YouTube channel connected and synced to MongoDB (`agent_studio_prod`).</span>
        </div>
      ) : null}

      {oauthErrorParam || data?.apiError ? (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{oauthErrorParam || data?.apiError}</span>
        </div>
      ) : null}

      {/* Loading / Disconnected / Connected */}
      {loading ? (
        <Card>
          <CardContent className="flex items-center justify-center gap-2.5 py-14 text-xs text-zinc-500 dark:text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading YouTube connection status...</span>
          </CardContent>
        </Card>
      ) : !isConnected ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-red-500 dark:border-zinc-800 dark:bg-zinc-900">
              <Tv2 className="h-6 w-6" />
            </div>
            <h3 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
              Connect your YouTube Channel
            </h3>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              {isConfigured
                ? "Your Google OAuth credentials are configured. Authorize your YouTube channel to display your real channel name, logo, banner, uploaded videos, and playlists."
                : "Add YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, and YOUTUBE_REDIRECT_URI to agent-app/.env.local to connect your channel."}
            </p>
            {isConfigured && data?.redirectUri ? (
              <p className="mt-3 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
                Callback URI: <code>{data.redirectUri}</code>
              </p>
            ) : null}
            <div className="mt-5">
              {isConfigured ? (
                <a href="/api/auth/youtube/connect">
                  <Button size="md">
                    <Link2 className="h-4 w-4" />
                    <span>Connect YouTube (Google OAuth)</span>
                  </Button>
                </a>
              ) : (
                <Button variant="secondary" size="md" disabled>
                  Configure YouTube Keys in .env.local
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Real Channel Banner + Logo + Name Hero Card (PRESERVED) */}
          <Card className="overflow-visible">
            {channel?.bannerUrl && !bannerBroken ? (
              <div className="relative h-32 w-full overflow-hidden rounded-t-xl border-b border-zinc-200 bg-zinc-950 sm:h-44 dark:border-zinc-800">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={channel.bannerUrl}
                  alt={`${channel.title} banner`}
                  referrerPolicy="no-referrer"
                  onError={() => setBannerBroken(true)}
                  className="h-full w-full object-cover"
                />
              </div>
            ) : (
              <div className="flex h-24 w-full items-center justify-center rounded-t-xl border-b border-zinc-200 bg-zinc-100 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-500">
                No channel banner set on YouTube
              </div>
            )}

            <CardContent className="p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-4 min-w-0">
                  {channel?.avatarUrl && !avatarBroken ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={channel.avatarUrl}
                      alt={`${channel.title} logo`}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarBroken(true)}
                      className="h-16 w-16 shrink-0 rounded-full border border-zinc-200 object-cover dark:border-zinc-800"
                    />
                  ) : (
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-zinc-100 text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
                      <Tv2 className="h-6 w-6" />
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-base font-semibold text-zinc-950 dark:text-zinc-50">
                        {channel?.title || "Connected Channel"}
                      </h3>
                      {channel?.channelId ? (
                        <a
                          href={`https://www.youtube.com/channel/${channel.channelId}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                        >
                          <span>Open on YouTube</span>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      {channel?.handle}
                      {data?.lastSyncedAt
                        ? ` · Synced ${formatShortDate(data.lastSyncedAt)}`
                        : ""}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <PlatformAccountSelector
                    platform="youtube"
                    selectedId={selectedYouTubeId}
                    onSelect={(id) => selectPlatformAccount("youtube", id)}
                    connectHref="/api/auth/youtube/connect"
                    align="right"
                  />
                  <a href="/api/auth/youtube/connect">
                    <Button variant="secondary" size="sm">
                      <Link2 className="h-4 w-4" />
                      <span>Add Channel</span>
                    </Button>
                  </a>
                  {data?.channelMongoId !== "all" ? (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => setDisconnectOtpOpen(true)}
                    >
                      <Unlink className="h-4 w-4" />
                      <span>Disconnect</span>
                    </Button>
                  ) : null}
                  {/* Per-Channel Settings Button — Strictly Last Action on Channel Card */}
                  {(() => {
                    const matched = channels.find(
                      (c) =>
                        c.id === data?.channelMongoId ||
                        (channel?.channelId && c.channelId === channel.channelId),
                    );
                    if (!matched) return null;
                    return (
                      <Button
                        variant="secondary"
                        size="icon"
                        title={`Settings for ${matched.accountName}`}
                        aria-label={`Channel settings for ${matched.accountName}`}
                        onClick={() => openChannelSettings(matched)}
                      >
                        <Settings className="h-4 w-4" />
                      </Button>
                    );
                  })()}
                </div>
              </div>

              <div className="mt-5 grid grid-cols-3 gap-3 border-t border-zinc-100 pt-4 dark:border-zinc-800/80">
                <div>
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    <Users className="h-3.5 w-3.5" />
                    <span>Subscribers</span>
                  </p>
                  <p className="mt-1 text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                    {(channel?.subscriberCount ?? 0).toLocaleString()}
                  </p>
                </div>
                <div>
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    <Eye className="h-3.5 w-3.5" />
                    <span>Total Views</span>
                  </p>
                  <p className="mt-1 text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                    {(channel?.viewCount ?? 0).toLocaleString()}
                  </p>
                </div>
                <div>
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    <Film className="h-3.5 w-3.5" />
                    <span>Total Videos</span>
                  </p>
                  <p className="mt-1 text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                    {(channel?.videoCount ?? 0).toLocaleString()}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Connected Workspace Tabs */}
          <Tabs<YouTubeTab>
            value={tab}
            onChange={setTab}
            options={[
              { value: "overview", label: "Overview" },
              { value: "videos", label: "Videos & Shorts", count: videos.length },
              { value: "playlists", label: "Playlists", count: playlists.length },
              { value: "branding", label: "Channel Branding" },
            ]}
          />

          {/* TAB 1: Overview + Quick Actions */}
          {tab === "overview" ? (
            <div className="space-y-4">
              {/* Compact Quick Actions */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setUploadOpen(true)}
                  className="flex items-center gap-3.5 rounded-xl border border-zinc-200 bg-white p-4 text-left transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:border-zinc-700 dark:hover:bg-zinc-900 cursor-pointer"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950">
                    <CloudUpload className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      Upload Video / Short
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      MP4 or Cloudinary URL via videos.insert
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setEditingPlaylist(null);
                    setPlaylistModalOpen(true);
                  }}
                  className="flex items-center gap-3.5 rounded-xl border border-zinc-200 bg-white p-4 text-left transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:border-zinc-700 dark:hover:bg-zinc-900 cursor-pointer"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                    <ListPlus className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      Create Playlist
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Organize series via playlists.insert
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setTab("branding")}
                  className="flex items-center gap-3.5 rounded-xl border border-zinc-200 bg-white p-4 text-left transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:border-zinc-700 dark:hover:bg-zinc-900 cursor-pointer"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                    <FileEdit className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      Edit Channel Description
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Update bio, banner, or video watermark
                    </p>
                  </div>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle>Channel Details</CardTitle>
                    <CardDescription>Live metadata pulled from YouTube Data API v3</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 text-xs">
                    <div className="flex items-center justify-between border-b border-zinc-100 pb-2.5 dark:border-zinc-800">
                      <span className="text-zinc-500 dark:text-zinc-400">Channel Name</span>
                      <span className="font-medium text-zinc-900 dark:text-zinc-100">
                        {channel?.title || "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-b border-zinc-100 pb-2.5 dark:border-zinc-800">
                      <span className="text-zinc-500 dark:text-zinc-400">Handle</span>
                      <span className="font-medium text-zinc-900 dark:text-zinc-100">
                        {channel?.handle || "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-b border-zinc-100 pb-2.5 dark:border-zinc-800">
                      <span className="text-zinc-500 dark:text-zinc-400">Channel ID</span>
                      <code className="rounded bg-zinc-100 px-1.5 py-0.5 text-[11px] text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                        {channel?.channelId || "—"}
                      </code>
                    </div>
                    <div>
                      <span className="text-zinc-500 dark:text-zinc-400">Description</span>
                      <p className="mt-1.5 whitespace-pre-line leading-relaxed text-zinc-700 dark:text-zinc-300">
                        {channel?.description?.trim() || "No channel description set on YouTube yet."}
                      </p>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>YouTube Data API v3 Quota Reference</CardTitle>
                    <CardDescription>Default Google Cloud daily allocation: 10,000 units</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                      Monitor exact quota usage in Google Cloud Console under{" "}
                      <strong>APIs & Services → YouTube Data API v3 → Quotas</strong>.
                    </p>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
                        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">1</p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">unit / list</p>
                      </div>
                      <div className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
                        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">50</p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">units / update</p>
                      </div>
                      <div className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
                        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">1,600</p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">units / upload</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>
          ) : null}

          {/* TAB 2: Videos & Shorts */}
          {tab === "videos" ? (
            <div className="space-y-4">
              {/* Toolbar */}
              <Card>
                <CardContent className="flex flex-col gap-3 p-3.5 md:flex-row md:items-center md:justify-between">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                    <input
                      type="search"
                      placeholder="Search uploaded videos & Shorts..."
                      value={videoSearch}
                      onChange={(e) => setVideoSearch(e.target.value)}
                      className="h-9 w-full rounded-lg border border-zinc-200 bg-white pr-3 pl-9 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Filter videos"
                      value={videoFilter}
                      onChange={(e) => setVideoFilter(e.target.value as VideoFilter)}
                      className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
                    >
                      <option value="all">Filter: All</option>
                      <option value="shorts">Shorts (≤ 60s)</option>
                      <option value="videos">Videos (&gt; 60s)</option>
                      <option value="public">Public</option>
                      <option value="unlisted">Unlisted</option>
                      <option value="private">Private</option>
                    </select>
                    <Button size="sm" onClick={() => setUploadOpen(true)}>
                      <Plus className="h-4 w-4" />
                      <span>Upload Video / Short</span>
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {videos.length === 0 ? (
                <EmptyState
                  icon={<Film className="h-5 w-5" />}
                  title="No videos found on this channel"
                  description="Upload your first vertical Short or widescreen video directly to YouTube from your device or Cloudinary URL."
                  action={
                    <Button size="sm" onClick={() => setUploadOpen(true)}>
                      <CloudUpload className="h-4 w-4" />
                      <span>Upload Your First Video</span>
                    </Button>
                  }
                />
              ) : filteredVideos.length === 0 ? (
                <EmptyState
                  icon={<Search className="h-5 w-5" />}
                  title="No matching videos"
                  description="Try clearing your search query or switching the visibility/format filter."
                  action={
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setVideoSearch("");
                        setVideoFilter("all");
                      }}
                    >
                      Reset Filters
                    </Button>
                  }
                />
              ) : (
                <Card>
                  <CardContent className="p-0">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Video</TableHead>
                          <TableHead>Visibility</TableHead>
                          <TableHead className="hidden md:table-cell">Engagement</TableHead>
                          <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredVideos.map((v) => {
                          const rtl = isRtlText(v.title);
                          const isShort = v.durationSec > 0 && v.durationSec <= 61;
                          return (
                            <TableRow key={v.id}>
                              <TableCell>
                                <div className="flex items-center gap-3">
                                  <div className="relative h-12 w-20 shrink-0 overflow-hidden rounded border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900">
                                    {v.thumbnailUrl ? (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img
                                        src={v.thumbnailUrl}
                                        alt={v.title}
                                        className="h-full w-full object-cover"
                                      />
                                    ) : (
                                      <div className="flex h-full w-full items-center justify-center">
                                        <Film className="h-4 w-4 text-zinc-400" />
                                      </div>
                                    )}
                                    <span className="absolute right-1 bottom-1 rounded bg-zinc-950/85 px-1 py-0.5 text-[10px] font-medium text-white">
                                      {formatDuration(v.durationSec)}
                                    </span>
                                  </div>
                                  <div className="min-w-0">
                                    <p
                                      dir={rtl ? "rtl" : "ltr"}
                                      className={cn(
                                        "max-w-[200px] truncate text-sm font-medium text-zinc-900 dark:text-zinc-100 sm:max-w-xs",
                                        rtl && "font-urdu text-right",
                                      )}
                                    >
                                      {v.title}
                                    </p>
                                    <div className="mt-1 flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                                      <Badge variant="neutral">{isShort ? "Short" : "Video"}</Badge>
                                      <span>{formatShortDate(v.publishedAt)}</span>
                                    </div>
                                  </div>
                                </div>
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant={privacyBadgeVariant(v.privacyStatus)}
                                  className="capitalize"
                                >
                                  {v.privacyStatus}
                                </Badge>
                              </TableCell>
                              <TableCell className="hidden text-xs text-zinc-600 dark:text-zinc-400 md:table-cell">
                                <div className="flex items-center gap-3">
                                  <span className="inline-flex items-center gap-1" title="Views">
                                    <Eye className="h-3.5 w-3.5" />
                                    {v.viewCount.toLocaleString()}
                                  </span>
                                  <span className="inline-flex items-center gap-1" title="Likes">
                                    <ThumbsUp className="h-3.5 w-3.5" />
                                    {v.likeCount.toLocaleString()}
                                  </span>
                                  <span className="inline-flex items-center gap-1" title="Comments">
                                    <MessageSquare className="h-3.5 w-3.5" />
                                    {v.commentCount.toLocaleString()}
                                  </span>
                                </div>
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="inline-flex items-center justify-end gap-1">
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    title="Edit metadata & thumbnail"
                                    aria-label="Edit video"
                                    onClick={() => setEditingVideo(v)}
                                    className="h-8 w-8"
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    title="Add to playlist"
                                    aria-label="Add to playlist"
                                    onClick={() => setPlaylistPickerVideo(v)}
                                    className="h-8 w-8"
                                  >
                                    <ListPlus className="h-4 w-4" />
                                  </Button>
                                  <a
                                    href={v.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    title="Open on YouTube"
                                    aria-label="Open on YouTube"
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/70 dark:hover:text-zinc-100"
                                  >
                                    <ExternalLink className="h-4 w-4" />
                                  </a>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    title="Delete permanently"
                                    aria-label="Delete video"
                                    onClick={() => setDeletingVideo(v)}
                                    className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-500/10"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              )}
            </div>
          ) : null}

          {/* TAB 3: Playlists */}
          {tab === "playlists" ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Manage YouTube playlists and assign channel videos directly via API.
                </p>
                <Button
                  size="sm"
                  onClick={() => {
                    setEditingPlaylist(null);
                    setPlaylistModalOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" />
                  <span>Create Playlist</span>
                </Button>
              </div>

              {playlists.length === 0 ? (
                <EmptyState
                  icon={<ListVideo className="h-5 w-5" />}
                  title="No playlists on this channel"
                  description="Create your first playlist to organize Urdu 3D explainers, Shorts, or documentaries."
                  action={
                    <Button
                      size="sm"
                      onClick={() => {
                        setEditingPlaylist(null);
                        setPlaylistModalOpen(true);
                      }}
                    >
                      <Plus className="h-4 w-4" />
                      <span>Create Playlist</span>
                    </Button>
                  }
                />
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {playlists.map((pl) => (
                    <Card key={pl.id} className="flex flex-col overflow-hidden">
                      {pl.thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={pl.thumbnailUrl}
                          alt={pl.title}
                          className="aspect-video w-full border-b border-zinc-200 object-cover dark:border-zinc-800"
                        />
                      ) : (
                        <div className="flex aspect-video w-full items-center justify-center border-b border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950">
                          <ListVideo className="h-6 w-6 text-zinc-400" />
                        </div>
                      )}
                      <CardContent className="flex flex-1 flex-col justify-between gap-3 p-4">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <Badge
                              variant={privacyBadgeVariant(pl.privacyStatus)}
                              className="capitalize"
                            >
                              {pl.privacyStatus}
                            </Badge>
                            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                              {pl.itemCount} videos
                            </span>
                          </div>
                          <h4 className="mt-2.5 line-clamp-1 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                            {pl.title}
                          </h4>
                          <p className="mt-1 line-clamp-2 text-xs text-zinc-500 dark:text-zinc-400">
                            {pl.description || "No playlist description."}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-zinc-100 pt-3 dark:border-zinc-800">
                          <div className="flex items-center gap-1">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => setManagingPlaylist(pl)}
                            >
                              <Film className="h-3.5 w-3.5" />
                              <span>Manage Videos</span>
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              title="Edit playlist"
                              onClick={() => {
                                setEditingPlaylist(pl);
                                setPlaylistModalOpen(true);
                              }}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                          </div>
                          <div className="flex items-center gap-1">
                            <a
                              href={pl.url}
                              target="_blank"
                              rel="noreferrer"
                              title="Open on YouTube"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                            >
                              <ExternalLink className="h-4 w-4" />
                            </a>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                              title="Delete playlist"
                              onClick={() => setDeletingPlaylist(pl)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {/* TAB 4: Channel Branding */}
          {tab === "branding" && channel ? (
            <ChannelBrandingPanel
              channel={channel}
              onUpdated={(msg) => {
                pushToast("success", msg);
                void loadYouTubeData(true);
              }}
              onError={(msg) => pushToast("error", msg)}
            />
          ) : null}
        </>
      )}

      {/* Modals */}
      <UploadVideoModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onSuccess={(msg) => {
          pushToast("success", msg);
          void loadYouTubeData(true);
        }}
        onError={(msg) => pushToast("error", msg)}
      />

      <EditVideoModal
        video={editingVideo}
        onClose={() => setEditingVideo(null)}
        onSaved={(msg) => {
          pushToast("success", msg);
          void loadYouTubeData(true);
        }}
        onError={(msg) => pushToast("error", msg)}
      />

      <PlaylistFormModal
        open={playlistModalOpen}
        editing={editingPlaylist}
        onClose={() => {
          setPlaylistModalOpen(false);
          setEditingPlaylist(null);
        }}
        onSaved={(msg) => {
          pushToast("success", msg);
          void loadYouTubeData(true);
        }}
        onError={(msg) => pushToast("error", msg)}
      />

      <AddToPlaylistModal
        video={playlistPickerVideo}
        playlists={playlists}
        onClose={() => setPlaylistPickerVideo(null)}
        onAdded={(msg) => {
          pushToast("success", msg);
          void loadYouTubeData(true);
        }}
        onError={(msg) => pushToast("error", msg)}
      />

      <ManagePlaylistItemsModal
        playlist={managingPlaylist}
        channelVideos={videos}
        onClose={() => setManagingPlaylist(null)}
        onChanged={(msg) => {
          pushToast("success", msg);
          void loadYouTubeData(true);
        }}
        onError={(msg) => pushToast("error", msg)}
      />

      {/* OTP-Protected Delete Video Modal */}
      <OtpConfirmModal
        open={Boolean(deletingVideo)}
        onClose={() => !deletingBusy && setDeletingVideo(null)}
        action="delete_video"
        targetId={deletingVideo?.id || ""}
        title="Permanently Delete YouTube Video?"
        description={`Verify 6-digit Email OTP to permanently delete "${deletingVideo?.title || ""}" from YouTube.`}
        confirmLabel="Verify & Delete Permanently"
        danger
        onVerified={handleDeleteVideoWithOtp}
      />

      {/* OTP-Protected Disconnect Channel Modal */}
      <OtpConfirmModal
        open={disconnectOtpOpen}
        onClose={() => setDisconnectOtpOpen(false)}
        action="disconnect_channel"
        targetId={
          data?.channelMongoId && data.channelMongoId !== "all"
            ? data.channelMongoId
            : selectedYouTubeId && selectedYouTubeId !== "all"
              ? selectedYouTubeId
              : "youtube"
        }
        title="Disconnect YouTube Channel?"
        description="Verify 6-digit Email OTP to disconnect this channel and revoke any bound automation API keys."
        confirmLabel="Verify & Disconnect"
        danger
        onVerified={handleDisconnectWithOtp}
      />

      {/* Delete Playlist Confirmation Modal */}
      <Modal
        open={Boolean(deletingPlaylist)}
        onClose={() => !deletingBusy && setDeletingPlaylist(null)}
        title="Delete Playlist?"
        description="Deletes the playlist container from YouTube (your uploaded videos themselves are not deleted)."
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              disabled={deletingBusy}
              onClick={() => setDeletingPlaylist(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={deletingBusy}
              onClick={() => void handleDeletePlaylistConfirm()}
            >
              {deletingBusy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Deleting...</span>
                </>
              ) : (
                <>
                  <Trash2 className="h-4 w-4" />
                  <span>Delete Playlist</span>
                </>
              )}
            </Button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
          Are you sure you want to delete playlist{" "}
          <strong className="text-zinc-950 dark:text-zinc-50">
            &ldquo;{deletingPlaylist?.title}&rdquo;
          </strong>
          ?
        </p>
      </Modal>

      {/* Toast Notification Stack */}
      {toasts.length > 0 ? (
        <div className="fixed right-4 bottom-4 z-50 flex max-w-sm flex-col gap-2">
          {toasts.map((t) => (
            <div
              key={t.id}
              role="status"
              className={cn(
                "flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs shadow-lg",
                t.type === "success" &&
                  "border-emerald-200 bg-white text-emerald-800 dark:border-emerald-500/30 dark:bg-zinc-950 dark:text-emerald-300",
                t.type === "error" &&
                  "border-red-200 bg-white text-red-800 dark:border-red-500/30 dark:bg-zinc-950 dark:text-red-300",
                t.type === "info" &&
                  "border-zinc-200 bg-white text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200",
              )}
            >
              {t.type === "error" ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <span className="flex-1 leading-relaxed">{t.message}</span>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export default function YouTubePage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center gap-2 p-6 text-xs text-zinc-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Loading YouTube workspace...</span>
        </div>
      }
    >
      <YouTubePageContent />
    </Suspense>
  );
}
