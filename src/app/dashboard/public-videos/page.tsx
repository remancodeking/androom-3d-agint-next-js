"use client";

import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  CloudUpload,
  CornerDownRight,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  Globe,
  Heart,
  Image as ImageIcon,
  ListVideo,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Send,
  Settings,
  Smartphone,
  Trash2,
  TrendingUp,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  PublicVideoFormModal,
  type StudioPlaylistOption,
  type StudioPublicVideoRow,
} from "@/components/public-studio/PublicVideoFormModal";
import { VideoThumbnail } from "@/components/shared/VideoThumbnail";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Modal,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
} from "@/components/ui";
import { SITE_CONFIG } from "@/config/siteConfig";
import { cn, formatDuration, formatShortDate, isRtlText } from "@/lib/utils";

type StudioTab = "videos" | "visitors" | "comments" | "settings";

interface StudioCommentReply {
  id: string;
  parentCommentId: string;
  isCreatorReply: boolean;
  authorName: string;
  authorAvatar: string;
  text: string;
  createdAt: string;
}

interface StudioCommentThread {
  id: string;
  videoId: string;
  videoSlug: string;
  videoTitle: string;
  videoType: "video" | "short";
  isCreatorReply: boolean;
  authorName: string;
  authorAvatar: string;
  text: string;
  createdAt: string;
  replies: StudioCommentReply[];
}

interface StudioChannelProfile {
  id: string;
  handle: string;
  r2Folder: string;
  displayName: string;
  bio: string;
  category: string;
  avatarUrl: string;
  avatarR2Key: string;
  bannerUrl: string;
  bannerR2Key: string;
  isDefault?: boolean;
}

interface StudioOverviewResponse {
  channels: StudioChannelProfile[];
  profile: StudioChannelProfile;
  kpis: {
    totalPublicVideos: number;
    publishedCount: number;
    draftCount: number;
    unlistedCount: number;
    shortsCount: number;
    totalVideoViews: number;
    totalProfileVisitors: number;
    todayVisitors: number;
  };
  videos: StudioPublicVideoRow[];
  playlists: StudioPlaylistOption[];
}

interface StudioVisitorsResponse {
  profileId: string;
  handle: string;
  summary: {
    totalVisitors: number;
    profilePageVisitors: number;
    videoPageVisitors: number;
    todayTotal: number;
    todayProfileVisitors: number;
    todayVideoVisitors: number;
    uniqueVisitors: number;
    subscribersCount?: number;
    newSubscribers14d?: number;
    totalViews?: number;
    totalLikes?: number;
    totalComments?: number;
  };
  daily: Array<{
    date: string;
    profileVisitors: number;
    videoVisitors: number;
    total: number;
  }>;
  topVideos: Array<{
    id: string;
    slug: string;
    title: string;
    videoType?: "video" | "short";
    status: string;
    viewsCount: number;
    likesCount?: number;
    commentsCount?: number;
    visitorsCount: number;
  }>;
  referrers: Array<{ source: string; count: number }>;
}

const CHANNEL_CATEGORIES = [
  "Education",
  "Engineering & Tech",
  "Science",
  "Documentary",
  "Design & 3D",
  "Tutorials",
  "Business",
  "General",
];

const SELECTED_CHANNEL_STORAGE_KEY = "frameread_selected_studio_channel";

function statusBadgeVariant(status: string): "success" | "warning" | "info" | "neutral" {
  if (status === "published") return "success";
  if (status === "unlisted") return "info";
  return "warning";
}

export default function PublicVideosDashboardPage() {
  const logoInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  const [tab, setTab] = useState<StudioTab>("videos");
  const [selectedChannelId, setSelectedChannelId] = useState<string>("");
  const [data, setData] = useState<StudioOverviewResponse | null>(null);
  const [visitors, setVisitors] = useState<StudioVisitorsResponse | null>(null);
  const [studioComments, setStudioComments] = useState<StudioCommentThread[]>([]);
  const [commentsTotal, setCommentsTotal] = useState(0);
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [replyBusy, setReplyBusy] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [migratingToR2, setMigratingToR2] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [editingVideo, setEditingVideo] = useState<StudioPublicVideoRow | null>(null);
  const [deletingVideo, setDeletingVideo] = useState<StudioPublicVideoRow | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  // Create Channel Modal
  const [createChannelOpen, setCreateChannelOpen] = useState(false);
  const [newChName, setNewChName] = useState("");
  const [newChHandle, setNewChHandle] = useState("");
  const [newChCategory, setNewChCategory] = useState("Engineering & Tech");
  const [newChBio, setNewChBio] = useState("");
  const [creatingChannel, setCreatingChannel] = useState(false);
  const [createChannelError, setCreateChannelError] = useState<string | null>(null);

  // Channel Settings state
  const [handleInput, setHandleInput] = useState("");
  const [displayNameInput, setDisplayNameInput] = useState("");
  const [categoryInput, setCategoryInput] = useState("Education");
  const [bioInput, setBioInput] = useState("");
  const [avatarUrlInput, setAvatarUrlInput] = useState("");
  const [avatarR2KeyInput, setAvatarR2KeyInput] = useState("");
  const [bannerUrlInput, setBannerUrlInput] = useState("");
  const [bannerR2KeyInput, setBannerR2KeyInput] = useState("");
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  // New Playlist form state
  const [newPlaylistTitle, setNewPlaylistTitle] = useState("");
  const [newPlaylistDesc, setNewPlaylistDesc] = useState("");
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);

  const showNotice = useCallback((type: "success" | "error", text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5500);
  }, []);

  // Restore previously chosen channel from localStorage
  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = window.localStorage.getItem(SELECTED_CHANNEL_STORAGE_KEY);
      if (saved) setSelectedChannelId(saved);
    }
  }, []);

  const loadAll = useCallback(
    async (channelIdOverride?: string, isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      const targetChannelId =
        channelIdOverride !== undefined ? channelIdOverride : selectedChannelId;
      const qs = targetChannelId ? `?channelId=${encodeURIComponent(targetChannelId)}` : "";

      try {
        const [studioRes, visitorsRes, commentsRes] = await Promise.all([
          fetch(`/api/studio/public-videos${qs}`, { cache: "no-store" }),
          fetch(`/api/studio/visitors${qs}`, { cache: "no-store" }),
          fetch(`/api/studio/comments${qs}`, { cache: "no-store" }),
        ]);

        if (studioRes.ok) {
          const json = (await studioRes.json()) as StudioOverviewResponse;
          setData(json);
          setSelectedChannelId(json.profile.id);
          if (typeof window !== "undefined") {
            window.localStorage.setItem(SELECTED_CHANNEL_STORAGE_KEY, json.profile.id);
          }
          setHandleInput(json.profile.handle);
          setDisplayNameInput(json.profile.displayName);
          setCategoryInput(json.profile.category || "Education");
          setBioInput(json.profile.bio || "");
          setAvatarUrlInput(json.profile.avatarUrl || "");
          setAvatarR2KeyInput(json.profile.avatarR2Key || "");
          setBannerUrlInput(json.profile.bannerUrl || "");
          setBannerR2KeyInput(json.profile.bannerR2Key || "");
        }
        if (visitorsRes.ok) {
          const vJson = (await visitorsRes.json()) as StudioVisitorsResponse;
          setVisitors(vJson);
        }
        if (commentsRes.ok) {
          const cJson = (await commentsRes.json()) as {
            comments?: StudioCommentThread[];
            total?: number;
          };
          setStudioComments(cJson.comments || []);
          setCommentsTotal(cJson.total ?? (cJson.comments?.length || 0));
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedChannelId],
  );

  useEffect(() => {
    void loadAll(undefined, false);
  }, [loadAll]);

  const handleChannelSwitch = (nextChannelId: string) => {
    setSelectedChannelId(nextChannelId);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(SELECTED_CHANNEL_STORAGE_KEY, nextChannelId);
    }
    void loadAll(nextChannelId, true);
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateChannelError(null);
    if (newChName.trim().length < 2) {
      setCreateChannelError("Channel name must be at least 2 characters.");
      return;
    }

    setCreatingChannel(true);
    try {
      const res = await fetch("/api/studio/channels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: newChName.trim(),
          handle: newChHandle.trim() || newChName.trim(),
          category: newChCategory,
          bio: newChBio.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        channel?: StudioChannelProfile;
      };
      if (!res.ok || !json.channel) {
        setCreateChannelError(json.error || "Could not create channel.");
        return;
      }

      setCreateChannelOpen(false);
      setNewChName("");
      setNewChHandle("");
      setNewChBio("");
      showNotice(
        "success",
        `Created channel "${json.channel.displayName}" (@${json.channel.handle}) with R2 folder channels/${json.channel.r2Folder}/.`,
      );
      handleChannelSwitch(json.channel.id);
    } finally {
      setCreatingChannel(false);
    }
  };

  const handleBrandingUpload = async (file: File, kind: "logo" | "banner") => {
    if (!data?.profile?.id) return;
    if (kind === "logo") setUploadingLogo(true);
    else setUploadingBanner(true);

    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("channelId", data.profile.id);
      fd.append("kind", kind);
      if (kind === "logo" && avatarR2KeyInput) {
        fd.append("replaceOldKey", avatarR2KeyInput);
      } else if (kind === "banner" && bannerR2KeyInput) {
        fd.append("replaceOldKey", bannerR2KeyInput);
      }

      const res = await fetch("/api/studio/r2-upload", { method: "POST", body: fd });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        key?: string;
        public_url?: string;
      };
      if (!res.ok || !json.key) {
        showNotice("error", json.error || `Failed to upload channel ${kind}.`);
        return;
      }

      // Immediately persist the new R2 logo/banner key on the active channel profile
      const patchBody =
        kind === "logo"
          ? { channelId: data.profile.id, avatarUrl: json.public_url, avatarR2Key: json.key }
          : { channelId: data.profile.id, bannerUrl: json.public_url, bannerR2Key: json.key };

      const saveRes = await fetch("/api/studio/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patchBody),
      });

      if (!saveRes.ok) {
        showNotice("error", `Uploaded to R2, but failed to save channel ${kind}.`);
        return;
      }

      showNotice("success", `Updated channel ${kind} in R2 (${json.key}).`);
      await loadAll(data.profile.id, true);
    } finally {
      if (kind === "logo") setUploadingLogo(false);
      else setUploadingBanner(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.profile?.id) return;
    setSavingProfile(true);
    try {
      const res = await fetch("/api/studio/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelId: data.profile.id,
          handle: handleInput,
          displayName: displayNameInput,
          category: categoryInput,
          bio: bioInput,
          avatarUrl: avatarUrlInput,
          avatarR2Key: avatarR2KeyInput,
          bannerUrl: bannerUrlInput,
          bannerR2Key: bannerR2KeyInput,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showNotice("error", json.error || "Failed to save channel settings.");
        return;
      }
      showNotice("success", "Saved channel settings.");
      await loadAll(data.profile.id, true);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleToggleStatus = async (video: StudioPublicVideoRow) => {
    const nextStatus = video.status === "published" ? "unlisted" : "published";
    const res = await fetch(`/api/studio/public-videos/${encodeURIComponent(video.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      showNotice("error", json.error || "Could not update visibility.");
      return;
    }
    showNotice(
      "success",
      nextStatus === "published"
        ? `Published "${video.title}" to ${SITE_CONFIG.name}.`
        : `Set "${video.title}" to Unlisted.`,
    );
    await loadAll(data?.profile.id, true);
  };

  const handleDeleteConfirm = async () => {
    if (!deletingVideo) return;
    setDeletingBusy(true);
    try {
      const res = await fetch(
        `/api/studio/public-videos/${encodeURIComponent(deletingVideo.id)}`,
        { method: "DELETE" },
      );
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showNotice("error", json.error || "Failed to delete video.");
        return;
      }
      showNotice("success", `Deleted "${deletingVideo.title}" and cleaned up channel R2 files.`);
      setDeletingVideo(null);
      await loadAll(data?.profile.id, true);
    } finally {
      setDeletingBusy(false);
    }
  };

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistTitle.trim() || !data?.profile?.id) return;
    setCreatingPlaylist(true);
    try {
      const res = await fetch("/api/studio/public-playlists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelId: data.profile.id,
          title: newPlaylistTitle.trim(),
          description: newPlaylistDesc.trim(),
          isPublic: true,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showNotice("error", json.error || "Could not create playlist.");
        return;
      }
      setNewPlaylistTitle("");
      setNewPlaylistDesc("");
      showNotice("success", "Created channel playlist.");
      await loadAll(data.profile.id, true);
    } finally {
      setCreatingPlaylist(false);
    }
  };

  const handleDeletePlaylist = async (id: string, title: string) => {
    if (!data?.profile?.id) return;
    const res = await fetch(
      `/api/studio/public-playlists?id=${encodeURIComponent(id)}&channelId=${encodeURIComponent(data.profile.id)}`,
      { method: "DELETE" },
    );
    if (res.ok) {
      showNotice("success", `Deleted playlist "${title}".`);
      await loadAll(data.profile.id, true);
    }
  };

  const handleStudioReply = async (commentId: string) => {
    if (!replyDraft.trim() || replyBusy) return;
    setReplyBusy(true);
    try {
      const res = await fetch("/api/studio/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commentId, text: replyDraft.trim() }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showNotice("error", json.error || "Failed to post reply.");
        return;
      }
      setReplyDraft("");
      setReplyTargetId(null);
      showNotice("success", "Posted creator reply.");
      await loadAll(data?.profile.id, true);
    } finally {
      setReplyBusy(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    setDeletingCommentId(commentId);
    try {
      const res = await fetch(
        `/api/studio/comments?commentId=${encodeURIComponent(commentId)}`,
        { method: "DELETE" },
      );
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showNotice("error", json.error || "Failed to delete comment.");
        return;
      }
      showNotice("success", "Deleted comment.");
      await loadAll(data?.profile.id, true);
    } finally {
      setDeletingCommentId(null);
    }
  };

  const handleMigrateToR2 = async () => {
    setMigratingToR2(true);
    try {
      const res = await fetch("/api/media/migrate-r2", { method: "POST" });
      const json = (await res.json().catch(() => ({}))) as {
        checked?: number;
        migrated?: number;
        failed?: number;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        showNotice("error", json.error || "Failed to migrate videos to Cloudflare R2.");
        return;
      }
      showNotice(
        (json.failed ?? 0) > 0 ? "error" : "success",
        json.message ||
          ((json.checked ?? 0) === 0
            ? "All videos are already stored in Cloudflare R2."
            : `Migrated ${json.migrated ?? 0} video(s) to Cloudflare R2.`),
      );
      await loadAll(data?.profile.id, true);
    } catch {
      showNotice("error", "Network error while migrating videos to Cloudflare R2.");
    } finally {
      setMigratingToR2(false);
    }
  };

  const channels = data?.channels ?? [];
  const activeProfile = data?.profile ?? null;
  const videos = data?.videos ?? [];
  const playlists = data?.playlists ?? [];
  const kpis = data?.kpis;

  return (
    <div className="space-y-5">
      {/* Header + Multi-Channel Switcher Bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          {activeProfile?.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={activeProfile.avatarUrl}
              alt={activeProfile.displayName}
              className="h-10 w-10 shrink-0 rounded-full border border-zinc-200 object-cover dark:border-zinc-800"
            />
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-emerald-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-emerald-400">
              <Globe className="h-5 w-5" />
            </span>
          )}
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              Public Video ({SITE_CONFIG.name})
            </h2>
            <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
              {activeProfile
                ? `Active channel: ${activeProfile.displayName} (@${activeProfile.handle}) · R2: channels/${activeProfile.r2Folder}/`
                : "Manage multiple public channels, Videos, Shorts, and R2 media."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Multi-Channel Switcher Dropdown */}
          {channels.length > 0 ? (
            <select
              aria-label="Switch active public channel"
              value={activeProfile?.id || ""}
              onChange={(e) => handleChannelSwitch(e.target.value)}
              className="h-9 max-w-[220px] rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            >
              {channels.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.displayName} (@{ch.handle})
                </option>
              ))}
            </select>
          ) : null}

          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setCreateChannelError(null);
              setCreateChannelOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            <span>Create Channel</span>
          </Button>

          {activeProfile?.handle ? (
            <Link href={`/channel/${activeProfile.handle}`} target="_blank">
              <Button variant="secondary" size="sm">
                <ExternalLink className="h-4 w-4" />
                <span>View Channel</span>
              </Button>
            </Link>
          ) : null}

          <Button
            variant="secondary"
            size="sm"
            disabled={refreshing}
            onClick={() => void loadAll(activeProfile?.id, true)}
          >
            <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
          </Button>

          <Button
            variant="secondary"
            size="sm"
            disabled={migratingToR2}
            onClick={() => void handleMigrateToR2()}
            title="Auto-check and migrate any older Cloudinary videos into Cloudflare R2"
          >
            {migratingToR2 ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CloudUpload className="h-4 w-4" />
            )}
            <span>{migratingToR2 ? "Migrating to R2..." : "Check & Migrate to R2"}</span>
          </Button>

          <Button
            size="sm"
            disabled={!activeProfile}
            onClick={() => {
              setEditingVideo(null);
              setFormOpen(true);
            }}
          >
            <CloudUpload className="h-4 w-4" />
            <span>Upload Video / Short</span>
          </Button>
        </div>
      </div>

      {/* Inline Toast Banner */}
      {notice ? (
        <div
          className={cn(
            "flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs",
            notice.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
              : "border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300",
          )}
        >
          {notice.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      ) : null}

      {/* 4 Channel-Scoped KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
              <span>Channel Videos &amp; Shorts</span>
              <Film className="h-4 w-4 text-zinc-400" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              {loading ? "—" : (kpis?.totalPublicVideos ?? 0).toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              {kpis?.publishedCount ?? 0} published · {kpis?.shortsCount ?? 0} Shorts ·{" "}
              {kpis?.draftCount ?? 0} drafts
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
              <span>Total Video Views</span>
              <Eye className="h-4 w-4 text-emerald-500" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              {loading ? "—" : (kpis?.totalVideoViews ?? 0).toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              Scoped to {activeProfile?.displayName || "this channel"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
              <span>Total Profile Visitors</span>
              <Users className="h-4 w-4 text-sky-500" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              {loading ? "—" : (kpis?.totalProfileVisitors ?? 0).toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              {visitors?.summary.uniqueVisitors ?? 0} unique anonymous visitors
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
              <span>Today&apos;s Visitors</span>
              <TrendingUp className="h-4 w-4 text-amber-500" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              {loading ? "—" : (kpis?.todayVisitors ?? 0).toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              {visitors?.summary.todayProfileVisitors ?? 0} profile ·{" "}
              {visitors?.summary.todayVideoVisitors ?? 0} video
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Sub-Tabs */}
      <Tabs<StudioTab>
        value={tab}
        onChange={setTab}
        options={[
          {
            value: "videos",
            label: "Videos & Shorts",
            icon: <Film className="h-4 w-4" />,
            count: videos.length,
          },
          {
            value: "visitors",
            label: "Analytics & Insights",
            icon: <BarChart3 className="h-4 w-4" />,
            count: visitors?.summary.totalVisitors,
          },
          {
            value: "comments",
            label: "Comments",
            icon: <MessageSquare className="h-4 w-4" />,
            count: commentsTotal,
          },
          {
            value: "settings",
            label: "Settings",
            icon: <Settings className="h-4 w-4" />,
          },
        ]}
      />

      {/* TAB 1: Videos & Shorts Management Table */}
      {tab === "videos" ? (
        loading ? (
          <Card>
            <CardContent className="flex items-center justify-center gap-2 py-12 text-xs text-zinc-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading channel videos...</span>
            </CardContent>
          </Card>
        ) : videos.length === 0 ? (
          <EmptyState
            icon={<Film className="h-5 w-5" />}
            title={`No videos in ${activeProfile?.displayName || "this channel"} yet`}
            description={`Upload your first Long Video or 9:16 Short directly into channels/${activeProfile?.r2Folder || "channel"}/ on Cloudflare R2.`}
            action={
              <Button
                size="sm"
                onClick={() => {
                  setEditingVideo(null);
                  setFormOpen(true);
                }}
              >
                <CloudUpload className="h-4 w-4" />
                <span>Upload First Video / Short</span>
              </Button>
            }
          />
        ) : (
          <Card>
            <CardContent className="p-0">
              {/* Mobile Cards */}
              <div className="divide-y divide-zinc-100 md:hidden dark:divide-zinc-800/80">
                {videos.map((v) => {
                  const rtl = isRtlText(v.title);
                  const publicHref =
                    v.videoType === "short" ? `/shorts/${v.slug}` : `/watch/${v.slug}`;
                  return (
                    <div key={v.id} className="space-y-3 p-4">
                      <div className="flex items-start gap-3">
                        <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-md border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
                          <VideoThumbnail
                            thumbnailUrl={v.publicThumbnailUrl}
                            videoUrl={v.publicStreamUrl}
                            alt={v.title}
                          />
                          {v.durationSec > 0 ? (
                            <span className="absolute right-1 bottom-0.5 rounded bg-black/80 px-1 font-mono text-[9px] text-white">
                              {formatDuration(v.durationSec)}
                            </span>
                          ) : null}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p
                            dir={rtl ? "rtl" : "ltr"}
                            className={cn(
                              "line-clamp-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100",
                              rtl && "font-urdu text-right",
                            )}
                          >
                            {v.title}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <Badge variant={v.videoType === "short" ? "info" : "neutral"}>
                              {v.videoType === "short" ? "Short 9:16" : "Video"}
                            </Badge>
                            <Badge variant={statusBadgeVariant(v.status)} className="capitalize">
                              {v.status}
                            </Badge>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-zinc-50/80 px-2.5 py-2 text-xs text-zinc-600 dark:bg-zinc-900/60 dark:text-zinc-400">
                        <div className="flex items-center gap-3 font-mono">
                          <span>{v.viewsCount.toLocaleString()} views</span>
                          <span>{v.visitorCount.toLocaleString()} visitors</span>
                        </div>
                        <span className="text-[11px]">{formatShortDate(v.updatedAt)}</span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <Button
                            variant="secondary"
                            size="sm"
                            className="h-8 px-2.5 text-xs"
                            onClick={() => {
                              setEditingVideo(v);
                              setFormOpen(true);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            className="h-8 px-2.5 text-xs"
                            onClick={() => void handleToggleStatus(v)}
                          >
                            {v.status === "published" ? "Unlist" : "Publish"}
                          </Button>
                        </div>
                        <div className="flex items-center gap-1">
                          <Link
                            href={publicHref}
                            target="_blank"
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-200 px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
                          >
                            <span>View</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Link>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-red-500"
                            onClick={() => setDeletingVideo(v)}
                            aria-label="Delete"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Video / Short</TableHead>
                      <TableHead>Type / Playlist</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Views</TableHead>
                      <TableHead>Visitors</TableHead>
                      <TableHead>Updated</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {videos.map((v) => {
                      const rtl = isRtlText(v.title);
                      const publicHref =
                        v.videoType === "short" ? `/shorts/${v.slug}` : `/watch/${v.slug}`;
                      return (
                        <TableRow key={v.id}>
                          <TableCell>
                            <div className="flex items-center gap-3">
                              <div className="relative h-12 w-20 shrink-0 overflow-hidden rounded-md border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
                                <VideoThumbnail
                                  thumbnailUrl={v.publicThumbnailUrl}
                                  videoUrl={v.publicStreamUrl}
                                  alt={v.title}
                                />
                                {v.durationSec > 0 ? (
                                  <span className="absolute right-1 bottom-0.5 rounded bg-black/80 px-1 font-mono text-[9px] text-white">
                                    {formatDuration(v.durationSec)}
                                  </span>
                                ) : null}
                              </div>
                              <div className="min-w-0">
                                <p
                                  dir={rtl ? "rtl" : "ltr"}
                                  className={cn(
                                    "max-w-[260px] truncate text-sm font-medium text-zinc-900 dark:text-zinc-100",
                                    rtl && "font-urdu text-right",
                                  )}
                                >
                                  {v.title}
                                </p>
                                <p className="mt-0.5 max-w-[260px] truncate font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                                  {v.r2VideoKey || publicHref}
                                </p>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">
                            <div className="flex flex-wrap items-center gap-1">
                              <Badge variant={v.videoType === "short" ? "info" : "neutral"}>
                                {v.videoType === "short" ? (
                                  <span className="inline-flex items-center gap-1">
                                    <Smartphone className="h-3 w-3" />
                                    Short
                                  </span>
                                ) : (
                                  "Video"
                                )}
                              </Badge>
                              {v.playlistTitle ? (
                                <Badge variant="neutral">{v.playlistTitle}</Badge>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant={statusBadgeVariant(v.status)} className="capitalize">
                              {v.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs font-semibold">
                            {v.viewsCount.toLocaleString()}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {v.visitorCount.toLocaleString()}
                          </TableCell>
                          <TableCell className="text-xs text-zinc-500">
                            {formatShortDate(v.updatedAt)}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8"
                                title="Edit"
                                onClick={() => {
                                  setEditingVideo(v);
                                  setFormOpen(true);
                                }}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Link
                                href={publicHref}
                                target="_blank"
                                title="View public page"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                              >
                                <ExternalLink className="h-4 w-4" />
                              </Link>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8"
                                title={v.status === "published" ? "Unlist" : "Publish"}
                                onClick={() => void handleToggleStatus(v)}
                              >
                                {v.status === "published" ? (
                                  <EyeOff className="h-4 w-4" />
                                ) : (
                                  <Eye className="h-4 w-4 text-emerald-500" />
                                )}
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                                title="Delete"
                                onClick={() => setDeletingVideo(v)}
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
              </div>
            </CardContent>
          </Card>
        )
      ) : null}

      {/* TAB 2: Analytics & Insights */}
      {tab === "visitors" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-zinc-500">
                  <span>Subscribers</span>
                  <Users className="h-4 w-4 text-sky-500" />
                </div>
                <p className="mt-1.5 text-2xl font-semibold text-zinc-950 dark:text-zinc-50">
                  {(visitors?.summary.subscribersCount ?? 0).toLocaleString()}
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-600 dark:text-emerald-400">
                  +{(visitors?.summary.newSubscribers14d ?? 0).toLocaleString()} in last 14 days
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-zinc-500">
                  <span>Total Likes</span>
                  <Heart className="h-4 w-4 text-rose-500" />
                </div>
                <p className="mt-1.5 text-2xl font-semibold text-zinc-950 dark:text-zinc-50">
                  {(visitors?.summary.totalLikes ?? 0).toLocaleString()}
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-500">Across videos &amp; Shorts</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-zinc-500">
                  <span>Total Comments</span>
                  <MessageSquare className="h-4 w-4 text-amber-500" />
                </div>
                <p className="mt-1.5 text-2xl font-semibold text-zinc-950 dark:text-zinc-50">
                  {(visitors?.summary.totalComments ?? 0).toLocaleString()}
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-500">Manage in Comments tab</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-zinc-500">
                  <span>Unique Visitors</span>
                  <TrendingUp className="h-4 w-4 text-emerald-500" />
                </div>
                <p className="mt-1.5 text-2xl font-semibold text-zinc-950 dark:text-zinc-50">
                  {(visitors?.summary.uniqueVisitors ?? 0).toLocaleString()}
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-500">
                  {(visitors?.summary.profilePageVisitors ?? 0).toLocaleString()} profile ·{" "}
                  {(visitors?.summary.videoPageVisitors ?? 0).toLocaleString()} video
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Daily Visitors (Last 14 Days)</CardTitle>
              <CardDescription>
                Strictly scoped to {activeProfile?.displayName} (@{activeProfile?.handle})
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={visitors?.daily ?? []}
                    margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="rgba(113,113,122,0.16)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(d: string) => d.slice(5)}
                      tick={{ fontSize: 10, fill: "#71717a" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: "#71717a" }}
                      axisLine={false}
                      tickLine={false}
                      allowDecimals={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#09090b",
                        border: "1px solid #27272a",
                        borderRadius: "8px",
                        fontSize: "12px",
                        color: "#f4f4f5",
                      }}
                    />
                    <Bar dataKey="profileVisitors" name="Profile" stackId="a" fill="#0ea5e9" />
                    <Bar
                      dataKey="videoVisitors"
                      name="Videos"
                      stackId="a"
                      fill="#10b981"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          {/* Per-Video Performance Breakdown */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Per-Video Performance</CardTitle>
              <CardDescription>
                Views, likes, comments, and unique page visits across this channel
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {visitors?.topVideos && visitors.topVideos.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Title</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead className="text-right">Views</TableHead>
                      <TableHead className="text-right">Likes</TableHead>
                      <TableHead className="text-right">Comments</TableHead>
                      <TableHead className="text-right">Visitors</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visitors.topVideos.map((tv) => (
                      <TableRow key={tv.id}>
                        <TableCell className="max-w-[260px] truncate text-xs font-medium">
                          <Link
                            href={tv.videoType === "short" ? `/shorts/${tv.slug}` : `/watch/${tv.slug}`}
                            target="_blank"
                            className="hover:underline"
                          >
                            {tv.title}
                          </Link>
                        </TableCell>
                        <TableCell>
                          <Badge variant={tv.videoType === "short" ? "info" : "neutral"}>
                            {tv.videoType === "short" ? "Short" : "Video"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs font-semibold">
                          {tv.viewsCount.toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          {(tv.likesCount ?? 0).toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          {(tv.commentsCount ?? 0).toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          {tv.visitorsCount.toLocaleString()}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <p className="py-8 text-center text-xs text-zinc-500">
                  Publish videos or Shorts to see per-video performance analytics here.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* TAB 3: Comments & Replies Manager */}
      {tab === "comments" ? (
        <div className="space-y-3">
          {studioComments.length === 0 ? (
            <EmptyState
              icon={<MessageSquare className="h-5 w-5" />}
              title="No comments on this channel yet"
              description="Viewer comments on your published videos and Shorts will appear here so you can reply directly or moderate."
            />
          ) : (
            studioComments.map((thread) => (
              <Card key={thread.id}>
                <CardContent className="space-y-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-zinc-950 dark:text-zinc-50">
                          {thread.authorName}
                        </span>
                        {thread.isCreatorReply ? (
                          <Badge variant="info" className="px-1.5 py-0 text-[10px]">
                            Creator
                          </Badge>
                        ) : null}
                        <span className="text-[11px] text-zinc-500">
                          · {formatShortDate(thread.createdAt)}
                        </span>
                      </div>
                      <Link
                        href={
                          thread.videoType === "short"
                            ? `/shorts/${thread.videoSlug}`
                            : `/watch/${thread.videoSlug}`
                        }
                        target="_blank"
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-600 hover:underline dark:text-sky-400"
                      >
                        <span>
                          on {thread.videoType === "short" ? "Short" : "Video"}: {thread.videoTitle}
                        </span>
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setReplyTargetId(replyTargetId === thread.id ? null : thread.id);
                          setReplyDraft("");
                        }}
                      >
                        <CornerDownRight className="h-3.5 w-3.5" />
                        <span>Reply</span>
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={deletingCommentId === thread.id}
                        className="h-8 w-8 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                        onClick={() => void handleDeleteComment(thread.id)}
                        title="Delete comment"
                      >
                        {deletingCommentId === thread.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </div>
                  </div>

                  <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-800 dark:text-zinc-200">
                    {thread.text}
                  </p>

                  {replyTargetId === thread.id ? (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        value={replyDraft}
                        onChange={(e) => setReplyDraft(e.target.value)}
                        placeholder={`Reply as ${activeProfile?.displayName || "Creator"}...`}
                        disabled={replyBusy}
                        className="h-9 flex-1 rounded-lg border border-zinc-200 bg-white px-3 text-xs text-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                      />
                      <Button
                        size="sm"
                        disabled={replyBusy || !replyDraft.trim()}
                        onClick={() => void handleStudioReply(thread.id)}
                      >
                        {replyBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        <span>Post Reply</span>
                      </Button>
                    </div>
                  ) : null}

                  {thread.replies.length > 0 ? (
                    <div className="space-y-2 border-l-2 border-zinc-200 pl-3.5 dark:border-zinc-700">
                      {thread.replies.map((r) => (
                        <div key={r.id} className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-semibold text-zinc-900 dark:text-zinc-100">
                                {r.authorName}
                              </span>
                              {r.isCreatorReply ? (
                                <Badge variant="info" className="px-1.5 py-0 text-[9px]">
                                  Creator
                                </Badge>
                              ) : null}
                              <span className="text-[10px] text-zinc-500">
                                · {formatShortDate(r.createdAt)}
                              </span>
                            </div>
                            <p className="mt-0.5 whitespace-pre-wrap break-words text-xs text-zinc-700 dark:text-zinc-300">
                              {r.text}
                            </p>
                          </div>
                          <Button
                            size="icon"
                            variant="ghost"
                            disabled={deletingCommentId === r.id}
                            className="h-7 w-7 shrink-0 text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10"
                            onClick={() => void handleDeleteComment(r.id)}
                            title="Delete reply"
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      ) : null}

      {/* TAB 3: Dedicated Channel Settings (Logo, Banner, Details, R2 Hierarchy & Playlists) */}
      {tab === "settings" && activeProfile ? (
        <div className="space-y-5">
          {/* Channel Branding Upload Card (Logo & Banner into channels/{r2Folder}/branding/...) */}
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>Channel Branding — {activeProfile.displayName}</CardTitle>
                  <CardDescription>
                    Logo &amp; Banner upload directly into this channel&apos;s isolated Cloudflare R2
                    folder and replace old files cleanly.
                  </CardDescription>
                </div>
                <Badge variant="neutral" className="font-mono text-[10px]">
                  <FolderOpen className="h-3 w-3" />
                  <span>channels/{activeProfile.r2Folder}/</span>
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              {/* Banner Preview + Upload */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
                    Channel Banner (`channels/{activeProfile.r2Folder}/branding/banners/`)
                  </span>
                  <input
                    ref={bannerInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleBrandingUpload(f, "banner");
                    }}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={uploadingBanner}
                    onClick={() => bannerInputRef.current?.click()}
                  >
                    {uploadingBanner ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ImageIcon className="h-3.5 w-3.5" />
                    )}
                    <span>{uploadingBanner ? "Uploading Banner..." : "Upload Banner"}</span>
                  </Button>
                </div>
                <div className="h-32 w-full overflow-hidden rounded-xl border border-zinc-200 bg-zinc-100 sm:h-40 dark:border-zinc-800 dark:bg-zinc-950">
                  {bannerUrlInput ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={bannerUrlInput}
                      alt="Channel banner"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-xs text-zinc-500">
                      No banner uploaded yet (recommended 2048 × 1152)
                    </div>
                  )}
                </div>
              </div>

              {/* Logo / Avatar Preview + Upload */}
              <div className="flex flex-col gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800 dark:bg-zinc-900/50">
                <div className="flex items-center gap-3.5">
                  {avatarUrlInput ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={avatarUrlInput}
                      alt="Channel logo"
                      className="h-16 w-16 shrink-0 rounded-full border border-zinc-200 object-cover dark:border-zinc-800"
                    />
                  ) : (
                    <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-lg font-semibold text-white dark:bg-zinc-100 dark:text-zinc-950">
                      {activeProfile.displayName.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <div>
                    <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Channel Logo / Avatar
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                      channels/{activeProfile.r2Folder}/branding/logo/
                    </p>
                  </div>
                </div>

                <div>
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleBrandingUpload(f, "logo");
                    }}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={uploadingLogo}
                    onClick={() => logoInputRef.current?.click()}
                  >
                    {uploadingLogo ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CloudUpload className="h-3.5 w-3.5" />
                    )}
                    <span>{uploadingLogo ? "Uploading Logo..." : "Upload Logo"}</span>
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Channel Metadata Form */}
            <Card>
              <CardHeader>
                <CardTitle>Channel Identity &amp; Preferences</CardTitle>
                <CardDescription>
                  Public profile details displayed on /channel/{handleInput}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveProfile} className="space-y-3.5">
                  <Input
                    id="set-name"
                    label="Channel Name"
                    value={displayNameInput}
                    onChange={(e) => setDisplayNameInput(e.target.value)}
                    disabled={savingProfile}
                    required
                  />
                  <Input
                    id="set-handle"
                    label="Unique @handle"
                    value={handleInput}
                    onChange={(e) => setHandleInput(e.target.value)}
                    disabled={savingProfile}
                    hint={`Public URL: /channel/${handleInput}`}
                    required
                  />
                  <Select
                    id="set-category"
                    label="Primary Category"
                    value={categoryInput}
                    onChange={(e) => setCategoryInput(e.target.value)}
                    disabled={savingProfile}
                  >
                    {CHANNEL_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </Select>
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="set-bio"
                      className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Channel Bio / Description
                    </label>
                    <textarea
                      id="set-bio"
                      rows={3}
                      value={bioInput}
                      onChange={(e) => setBioInput(e.target.value)}
                      disabled={savingProfile}
                      className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                  </div>
                  <Button type="submit" size="sm" disabled={savingProfile}>
                    {savingProfile ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    <span>{savingProfile ? "Saving..." : "Save Channel Settings"}</span>
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Channel Playlists */}
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <ListVideo className="h-4 w-4 text-sky-500" />
                  <CardTitle>Channel Playlists ({playlists.length})</CardTitle>
                </div>
                <CardDescription>
                  Organize long videos for {activeProfile.displayName} into watch-page queues
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form
                  onSubmit={handleCreatePlaylist}
                  className="space-y-2.5 rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-900/50"
                >
                  <Input
                    id="pl-new-title"
                    label="New Playlist Title"
                    placeholder="e.g., Electrical Cutaways"
                    value={newPlaylistTitle}
                    onChange={(e) => setNewPlaylistTitle(e.target.value)}
                    disabled={creatingPlaylist}
                    required
                  />
                  <Input
                    id="pl-new-desc"
                    label="Short Description"
                    value={newPlaylistDesc}
                    onChange={(e) => setNewPlaylistDesc(e.target.value)}
                    disabled={creatingPlaylist}
                  />
                  <Button type="submit" size="sm" disabled={creatingPlaylist}>
                    {creatingPlaylist ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    <span>Create Playlist</span>
                  </Button>
                </form>

                <div className="space-y-2">
                  {playlists.length === 0 ? (
                    <p className="py-4 text-center text-xs text-zinc-500">
                      No playlists on this channel yet.
                    </p>
                  ) : (
                    playlists.map((pl) => (
                      <div
                        key={pl.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200/80 p-3 dark:border-zinc-800"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                            {pl.title}
                          </p>
                          <p className="truncate text-[11px] text-zinc-500">
                            {pl.videoCount} videos
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-red-500"
                          onClick={() => void handleDeletePlaylist(pl.id, pl.title)}
                          aria-label="Delete playlist"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}

      {/* Create New Channel Modal */}
      <Modal
        open={createChannelOpen}
        onClose={() => !creatingChannel && setCreateChannelOpen(false)}
        title="Create New Public Channel"
        description="Gets its own unique @handle, public profile page, and isolated Cloudflare R2 folder hierarchy."
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              disabled={creatingChannel}
              onClick={() => setCreateChannelOpen(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              type="submit"
              form="studio-create-channel-form"
              disabled={creatingChannel}
            >
              {creatingChannel ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Creating...</span>
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  <span>Create Channel</span>
                </>
              )}
            </Button>
          </>
        }
      >
        <form id="studio-create-channel-form" onSubmit={handleCreateChannel} className="space-y-3.5">
          {createChannelError ? (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{createChannelError}</span>
            </div>
          ) : null}
          <Input
            id="new-ch-name"
            label="Channel Name *"
            placeholder="e.g., Cutaway Engineering"
            value={newChName}
            onChange={(e) => setNewChName(e.target.value)}
            disabled={creatingChannel}
            required
          />
          <Input
            id="new-ch-handle"
            label="Unique @handle *"
            placeholder="e.g., cutaway-engineering"
            value={newChHandle}
            onChange={(e) => setNewChHandle(e.target.value)}
            disabled={creatingChannel}
            hint="Used for /channel/@handle and R2 folder channels/{handle}/"
          />
          <Select
            id="new-ch-cat"
            label="Category"
            value={newChCategory}
            onChange={(e) => setNewChCategory(e.target.value)}
            disabled={creatingChannel}
          >
            {CHANNEL_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </Select>
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="new-ch-bio"
              className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Bio / Description
            </label>
            <textarea
              id="new-ch-bio"
              rows={3}
              value={newChBio}
              onChange={(e) => setNewChBio(e.target.value)}
              disabled={creatingChannel}
              placeholder="What this channel publishes..."
              className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>
        </form>
      </Modal>

      {/* Create / Edit Public Video Modal */}
      {activeProfile ? (
        <PublicVideoFormModal
          open={formOpen}
          channelId={activeProfile.id}
          channelName={activeProfile.displayName}
          channelR2Folder={activeProfile.r2Folder}
          editing={editingVideo}
          playlists={playlists}
          onClose={() => {
            setFormOpen(false);
            setEditingVideo(null);
          }}
          onSaved={(msg) => {
            showNotice("success", msg);
            void loadAll(activeProfile.id, true);
          }}
          onError={(msg) => showNotice("error", msg)}
        />
      ) : null}

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deletingVideo)}
        onClose={() => !deletingBusy && setDeletingVideo(null)}
        title="Delete Video / Short?"
        description="Removes this item from your channel and deletes its files inside this channel's Cloudflare R2 folder."
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              disabled={deletingBusy}
              onClick={() => setDeletingVideo(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={deletingBusy}
              onClick={() => void handleDeleteConfirm()}
            >
              {deletingBusy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Deleting...</span>
                </>
              ) : (
                <>
                  <Trash2 className="h-4 w-4" />
                  <span>Delete Permanently</span>
                </>
              )}
            </Button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
          Are you sure you want to delete{" "}
          <strong className="text-zinc-950 dark:text-zinc-50">
            &ldquo;{deletingVideo?.title}&rdquo;
          </strong>
          ?
        </p>
      </Modal>
    </div>
  );
}
