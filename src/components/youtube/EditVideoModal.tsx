"use client";

import { AlertCircle, Eye, Image as ImageIcon, Loader2, Save, X } from "lucide-react";
import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Input, Modal, Select } from "@/components/ui";
import { appendDefaultDescription, cn, isRtlText } from "@/lib/utils";
import type { RealYouTubeVideo } from "@/lib/youtube";
import { YOUTUBE_CATEGORIES } from "./constants";

export interface EditVideoModalProps {
  video: RealYouTubeVideo | null;
  channelId?: string;
  defaultDescription?: string;
  onClose: () => void;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}

export function EditVideoModal({
  video,
  channelId,
  defaultDescription = "",
  onClose,
  onSaved,
  onError,
}: EditVideoModalProps) {
  const thumbInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [categoryId, setCategoryId] = useState("28");
  const [privacyStatus, setPrivacyStatus] = useState<"public" | "unlisted" | "private">("private");
  const [madeForKids, setMadeForKids] = useState(false);
  const [thumbnail, setThumbnail] = useState<File | null>(null);
  const [thumbPreview, setThumbPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);

  useEffect(() => {
    if (!video) return;
    setTitle(video.title);
    setDescription(video.description);
    setTags(video.tags.join(", "));
    setCategoryId(video.categoryId || "28");
    const priv = video.privacyStatus;
    setPrivacyStatus(priv === "public" || priv === "unlisted" ? priv : "private");
    setMadeForKids(video.madeForKids);
    setThumbnail(null);
    setThumbPreview(null);
    setInlineError(null);
  }, [video]);

  const handleThumbPick = (picked: File | null) => {
    if (thumbPreview) URL.revokeObjectURL(thumbPreview);
    if (!picked) {
      setThumbnail(null);
      setThumbPreview(null);
      return;
    }
    if (picked.size > 2 * 1024 * 1024) {
      setInlineError("Custom thumbnail must be 2 MB or smaller.");
      return;
    }
    setThumbnail(picked);
    setThumbPreview(URL.createObjectURL(picked));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!video) return;
    setInlineError(null);

    if (!title.trim()) {
      setInlineError("Video title cannot be empty.");
      return;
    }

    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("title", title.trim());
      fd.append("description", description);
      fd.append("tags", tags);
      fd.append("categoryId", categoryId);
      fd.append("privacyStatus", privacyStatus);
      fd.append("selfDeclaredMadeForKids", String(madeForKids));
      if (thumbnail) fd.append("thumbnail", thumbnail);

      const qs = channelId && channelId !== "all" ? `?channelId=${encodeURIComponent(channelId)}` : "";
      const res = await fetch(`/api/youtube/videos/${encodeURIComponent(video.id)}${qs}`, {
        method: "PATCH",
        body: fd,
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        thumbnailWarning?: string | null;
      };

      if (!res.ok) {
        const msg = data.error || "Failed to update video metadata.";
        setInlineError(msg);
        onError(msg);
        return;
      }

      onSaved(
        data.thumbnailWarning
          ? data.thumbnailWarning
          : `Updated metadata for "${title.trim()}".`,
      );
      onClose();
    } catch {
      const msg = "Network error while saving video metadata.";
      setInlineError(msg);
      onError(msg);
    } finally {
      setSaving(false);
    }
  };

  const titleRtl = isRtlText(title);
  const descRtl = isRtlText(description);
  const finalCombinedDescription = useMemo(
    () => appendDefaultDescription(description, defaultDescription),
    [description, defaultDescription],
  );

  return (
    <Modal
      open={Boolean(video)}
      onClose={() => !saving && onClose()}
      title="Edit YouTube Video Metadata"
      description="Updates live video details via YouTube Data API v3 (videos.update)."
      className="max-w-xl"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button size="sm" type="submit" form="yt-edit-video-form" disabled={saving}>
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                <span>Save Changes</span>
              </>
            )}
          </Button>
        </>
      }
    >
      <form id="yt-edit-video-form" onSubmit={handleSubmit} className="space-y-4">
        {inlineError ? (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{inlineError}</span>
          </div>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="edit-video-title"
              className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Title *
            </label>
            <span className="text-[11px] text-zinc-500">{title.length} / 100</span>
          </div>
          <input
            id="edit-video-title"
            maxLength={100}
            dir={titleRtl ? "rtl" : "ltr"}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={saving}
            className={cn(
              "h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100",
              titleRtl && "font-urdu text-right",
            )}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="edit-video-desc"
            className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
          >
            Description
          </label>
          <textarea
            id="edit-video-desc"
            dir={descRtl ? "rtl" : "ltr"}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={saving}
            className={cn(
              "min-h-[100px] w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100",
              descRtl && "font-urdu text-right",
            )}
          />
          {defaultDescription.trim() ? (
            <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/80 p-2.5 text-[11px] dark:border-zinc-800 dark:bg-zinc-900/50">
              <p className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                <Eye className="h-3 w-3" />
                <span>Final Combined Description Preview (Channel Default appended at end)</span>
              </p>
              <p className="mt-1 max-h-24 overflow-y-auto whitespace-pre-wrap break-words text-zinc-600 dark:text-zinc-300">
                {finalCombinedDescription}
              </p>
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            id="edit-video-tags"
            label="Tags (comma separated)"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            disabled={saving}
          />
          <Select
            id="edit-video-cat"
            label="Category"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            disabled={saving}
          >
            {YOUTUBE_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </Select>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select
            id="edit-video-privacy"
            label="Visibility"
            value={privacyStatus}
            onChange={(e) =>
              setPrivacyStatus(e.target.value as "public" | "unlisted" | "private")
            }
            disabled={saving}
          >
            <option value="public">Public</option>
            <option value="unlisted">Unlisted</option>
            <option value="private">Private</option>
          </Select>

          <label className="mt-auto flex h-9 items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs dark:border-zinc-800 dark:bg-zinc-900/50 cursor-pointer">
            <span className="font-medium text-zinc-800 dark:text-zinc-200">Made for Kids</span>
            <input
              type="checkbox"
              checked={madeForKids}
              onChange={(e) => setMadeForKids(e.target.checked)}
              disabled={saving}
              className="h-4 w-4 accent-zinc-900 dark:accent-zinc-100"
            />
          </label>
        </div>

        {/* Replace Thumbnail */}
        <div className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900/50">
          <input
            ref={thumbInputRef}
            type="file"
            accept="image/jpeg,image/png"
            className="hidden"
            onChange={(e) => handleThumbPick(e.target.files?.[0] || null)}
          />
          <div className="flex items-center gap-3 min-w-0">
            {thumbPreview || video?.thumbnailUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={thumbPreview || video?.thumbnailUrl}
                alt="Thumbnail"
                className="h-10 w-16 shrink-0 rounded border border-zinc-200 object-cover dark:border-zinc-800"
              />
            ) : (
              <ImageIcon className="h-5 w-5 shrink-0 text-zinc-400" />
            )}
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">
                {thumbnail ? thumbnail.name : "Replace Custom Thumbnail"}
              </p>
              <p className="text-[11px] text-zinc-500">JPG or PNG, 1280×720 recommended (≤ 2 MB)</p>
            </div>
          </div>
          {thumbnail ? (
            <Button
              variant="ghost"
              size="icon"
              disabled={saving}
              onClick={() => handleThumbPick(null)}
            >
              <X className="h-4 w-4" />
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              disabled={saving}
              onClick={() => thumbInputRef.current?.click()}
            >
              Replace
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
}
