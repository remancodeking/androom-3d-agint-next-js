"use client";

import {
  AlertCircle,
  Check,
  Film,
  ListPlus,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import type React from "react";
import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Input, Modal, Select, Textarea } from "@/components/ui";
import type { RealYouTubePlaylist, RealYouTubeVideo } from "@/lib/youtube";

export interface PlaylistFormModalProps {
  open: boolean;
  editing: RealYouTubePlaylist | null;
  onClose: () => void;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}

export function PlaylistFormModal({
  open,
  editing,
  onClose,
  onSaved,
  onError,
}: PlaylistFormModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [privacyStatus, setPrivacyStatus] = useState<"public" | "unlisted" | "private">("public");
  const [saving, setSaving] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setTitle(editing.title);
      setDescription(editing.description);
      const p = editing.privacyStatus;
      setPrivacyStatus(p === "private" || p === "unlisted" ? p : "public");
    } else {
      setTitle("");
      setDescription("");
      setPrivacyStatus("public");
    }
    setInlineError(null);
  }, [open, editing]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInlineError(null);
    if (!title.trim()) {
      setInlineError("Playlist title is required.");
      return;
    }

    setSaving(true);
    try {
      const endpoint = editing
        ? `/api/youtube/playlists/${encodeURIComponent(editing.id)}`
        : "/api/youtube/playlists";
      const res = await fetch(endpoint, {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          privacyStatus,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error || "Failed to save playlist.";
        setInlineError(msg);
        onError(msg);
        return;
      }

      onSaved(editing ? `Updated playlist "${title.trim()}".` : `Created playlist "${title.trim()}".`);
      onClose();
    } catch {
      const msg = "Network error while saving playlist.";
      setInlineError(msg);
      onError(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title={editing ? "Edit YouTube Playlist" : "Create YouTube Playlist"}
      description={
        editing
          ? "Updates live playlist metadata via playlists.update."
          : "Creates a new playlist on your connected YouTube channel via playlists.insert."
      }
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button size="sm" type="submit" form="yt-playlist-form" disabled={saving}>
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <span>{editing ? "Save Changes" : "Create Playlist"}</span>
            )}
          </Button>
        </>
      }
    >
      <form id="yt-playlist-form" onSubmit={handleSubmit} className="space-y-4">
        {inlineError ? (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{inlineError}</span>
          </div>
        ) : null}

        <Input
          id="yt-pl-title"
          label="Playlist Title *"
          placeholder="e.g. Urdu 3D Explainers"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={saving}
        />

        <Textarea
          id="yt-pl-desc"
          label="Description"
          placeholder="Describe the videos in this playlist..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          disabled={saving}
        />

        <Select
          id="yt-pl-privacy"
          label="Visibility"
          value={privacyStatus}
          onChange={(e) => setPrivacyStatus(e.target.value as "public" | "unlisted" | "private")}
          disabled={saving}
        >
          <option value="public">Public</option>
          <option value="unlisted">Unlisted</option>
          <option value="private">Private</option>
        </Select>
      </form>
    </Modal>
  );
}

export interface AddToPlaylistModalProps {
  video: RealYouTubeVideo | null;
  playlists: RealYouTubePlaylist[];
  onClose: () => void;
  onAdded: (message: string) => void;
  onError: (message: string) => void;
}

export function AddToPlaylistModal({
  video,
  playlists,
  onClose,
  onAdded,
  onError,
}: AddToPlaylistModalProps) {
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleAdd = async (playlist: RealYouTubePlaylist) => {
    if (!video) return;
    setBusyId(playlist.id);
    try {
      const res = await fetch(
        `/api/youtube/playlists/${encodeURIComponent(playlist.id)}/items`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ videoId: video.id }),
        },
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onError(data.error || "Failed to add video to playlist.");
        return;
      }
      onAdded(`Added video to "${playlist.title}".`);
      onClose();
    } catch {
      onError("Network error while adding video to playlist.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Modal
      open={Boolean(video)}
      onClose={() => !busyId && onClose()}
      title="Add Video to Playlist"
      description={video ? `Choose a playlist for "${video.title}"` : undefined}
    >
      {playlists.length === 0 ? (
        <p className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
          You don&apos;t have any playlists yet. Create a playlist first in the Playlists tab.
        </p>
      ) : (
        <div className="space-y-2">
          {playlists.map((pl) => (
            <div
              key={pl.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 px-3.5 py-2.5 dark:border-zinc-800"
            >
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  {pl.title}
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {pl.itemCount} videos · {pl.privacyStatus}
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                disabled={Boolean(busyId)}
                onClick={() => void handleAdd(pl)}
              >
                {busyId === pl.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ListPlus className="h-3.5 w-3.5" />
                )}
                <span>Add</span>
              </Button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

interface PlaylistItemRow {
  playlistItemId: string;
  videoId: string;
  title: string;
  thumbnailUrl: string;
}

export interface ManagePlaylistItemsModalProps {
  playlist: RealYouTubePlaylist | null;
  channelVideos: RealYouTubeVideo[];
  onClose: () => void;
  onChanged: (message: string) => void;
  onError: (message: string) => void;
}

export function ManagePlaylistItemsModal({
  playlist,
  channelVideos,
  onClose,
  onChanged,
  onError,
}: ManagePlaylistItemsModalProps) {
  const [items, setItems] = useState<PlaylistItemRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const loadItems = useCallback(async (playlistId: string) => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/youtube/playlists/${encodeURIComponent(playlistId)}/items`,
        { cache: "no-store" },
      );
      const data = (await res.json().catch(() => ({}))) as {
        items?: PlaylistItemRow[];
        error?: string;
      };
      if (res.ok) {
        setItems(data.items || []);
      } else {
        onError(data.error || "Failed to load playlist videos.");
      }
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    if (playlist) {
      void loadItems(playlist.id);
    } else {
      setItems([]);
    }
  }, [playlist, loadItems]);

  const handleAdd = async (videoId: string) => {
    if (!playlist) return;
    setBusyKey(`add:${videoId}`);
    try {
      const res = await fetch(
        `/api/youtube/playlists/${encodeURIComponent(playlist.id)}/items`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ videoId }),
        },
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onError(data.error || "Failed to add video.");
        return;
      }
      await loadItems(playlist.id);
      onChanged(`Added video to "${playlist.title}".`);
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemove = async (playlistItemId: string) => {
    if (!playlist) return;
    setBusyKey(`del:${playlistItemId}`);
    try {
      const res = await fetch(
        `/api/youtube/playlists/${encodeURIComponent(playlist.id)}/items`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ playlistItemId }),
        },
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onError(data.error || "Failed to remove video.");
        return;
      }
      setItems((prev) => prev.filter((i) => i.playlistItemId !== playlistItemId));
      onChanged(`Removed video from "${playlist.title}".`);
    } finally {
      setBusyKey(null);
    }
  };

  const inPlaylistIds = new Set(items.map((i) => i.videoId));

  return (
    <Modal
      open={Boolean(playlist)}
      onClose={onClose}
      title={playlist ? `Manage Videos — ${playlist.title}` : "Manage Playlist Videos"}
      description="Add channel videos to this playlist or remove existing entries."
      className="max-w-2xl"
    >
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-xs text-zinc-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Loading playlist items...</span>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Current Items */}
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              In This Playlist ({items.length})
            </h4>
            {items.length === 0 ? (
              <p className="rounded-lg border border-dashed border-zinc-200 py-5 text-center text-xs text-zinc-500 dark:border-zinc-800">
                No videos in this playlist yet.
              </p>
            ) : (
              <div className="space-y-2">
                {items.map((item) => (
                  <div
                    key={item.playlistItemId}
                    className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 px-3 py-2 dark:border-zinc-800"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {item.thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.thumbnailUrl}
                          alt={item.title}
                          className="h-9 w-16 shrink-0 rounded object-cover"
                        />
                      ) : (
                        <Film className="h-4 w-4 shrink-0 text-zinc-400" />
                      )}
                      <p className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">
                        {item.title}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={Boolean(busyKey)}
                      onClick={() => void handleRemove(item.playlistItemId)}
                      className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-500/10"
                    >
                      {busyKey === `del:${item.playlistItemId}` ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      <span>Remove</span>
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Add From Channel Uploads */}
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Add from Your Channel Videos
            </h4>
            {channelVideos.length === 0 ? (
              <p className="rounded-lg border border-dashed border-zinc-200 py-5 text-center text-xs text-zinc-500 dark:border-zinc-800">
                Upload a video to your channel first to add it here.
              </p>
            ) : (
              <div className="space-y-2">
                {channelVideos.map((v) => {
                  const alreadyIn = inPlaylistIds.has(v.id);
                  return (
                    <div
                      key={v.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 px-3 py-2 dark:border-zinc-800"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {v.thumbnailUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={v.thumbnailUrl}
                            alt={v.title}
                            className="h-9 w-16 shrink-0 rounded object-cover"
                          />
                        ) : (
                          <Film className="h-4 w-4 shrink-0 text-zinc-400" />
                        )}
                        <p className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">
                          {v.title}
                        </p>
                      </div>
                      {alreadyIn ? (
                        <Badge variant="success">
                          <Check className="h-3 w-3" />
                          <span>Added</span>
                        </Badge>
                      ) : (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={Boolean(busyKey)}
                          onClick={() => void handleAdd(v.id)}
                        >
                          {busyKey === `add:${v.id}` ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Plus className="h-3.5 w-3.5" />
                          )}
                          <span>Add</span>
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
