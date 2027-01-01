"use client";

import { AlertCircle, Info, Loader2, PlaySquare, Save, Share2 } from "lucide-react";
import Link from "next/link";
import type React from "react";
import { useEffect, useState } from "react";
import { Badge, Button, Input, Modal, Select } from "@/components/ui";
import { cn, isRtlText } from "@/lib/utils";
import type { MediaFolder, VideoLanguage } from "@/models";
import type { MediaLibraryItem } from "./types";

export interface EditMediaModalProps {
  item: MediaLibraryItem | null;
  onClose: () => void;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}

export function EditMediaModal({ item, onClose, onSaved, onError }: EditMediaModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [folder, setFolder] = useState<MediaFolder>("shared");
  const [language, setLanguage] = useState<VideoLanguage>("ur");
  const [saving, setSaving] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setTitle(item.title);
    setDescription(item.description);
    setTags(item.tags.join(", "));
    setFolder(item.folder);
    setLanguage(item.language);
    setInlineError(null);
  }, [item]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;
    setInlineError(null);
    if (!title.trim()) {
      setInlineError("Title is required.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/media/${encodeURIComponent(item.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          tags,
          folder,
          language,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error || "Failed to update video details.";
        setInlineError(msg);
        onError(msg);
        return;
      }
      onSaved(`Updated "${title.trim()}".`);
      onClose();
    } catch {
      const msg = "Network error while saving changes.";
      setInlineError(msg);
      onError(msg);
    } finally {
      setSaving(false);
    }
  };

  const titleRtl = isRtlText(title);
  const descRtl = isRtlText(description);

  return (
    <Modal
      open={Boolean(item)}
      onClose={() => !saving && onClose()}
      title="Edit Media Library Asset"
      description="Updates title, description, tags, target folder, and language in MongoDB."
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button size="sm" type="submit" form="edit-media-form" disabled={saving}>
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
      <form id="edit-media-form" onSubmit={handleSubmit} className="space-y-4">
        {inlineError ? (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{inlineError}</span>
          </div>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <label htmlFor="em-title" className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
            Title *
          </label>
          <input
            id="em-title"
            dir={titleRtl ? "rtl" : "ltr"}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={saving}
            className={cn(
              "h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100",
              titleRtl && "font-urdu text-right",
            )}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="em-desc" className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
            Description
          </label>
          <textarea
            id="em-desc"
            dir={descRtl ? "rtl" : "ltr"}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={saving}
            className={cn(
              "min-h-[84px] w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100",
              descRtl && "font-urdu text-right",
            )}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select
            id="em-folder"
            label="Target Platform Folder"
            value={folder}
            onChange={(e) => setFolder(e.target.value as MediaFolder)}
            disabled={saving}
          >
            <option value="youtube">YouTube</option>
            <option value="tiktok">TikTok</option>
            <option value="facebook">Facebook</option>
            <option value="shared">All Platforms (Shared)</option>
          </Select>
          <Select
            id="em-lang"
            label="Language"
            value={language}
            onChange={(e) => setLanguage(e.target.value as VideoLanguage)}
            disabled={saving}
          >
            <option value="ur">UR · Urdu</option>
            <option value="en">EN · English</option>
            <option value="ar">AR · Arabic</option>
          </Select>
        </div>

        <Input
          id="em-tags"
          label="Tags (comma separated)"
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          disabled={saving}
        />
      </form>
    </Modal>
  );
}

export interface PlatformPlaceholderModalProps {
  target: { platform: "tiktok" | "facebook"; item: MediaLibraryItem } | null;
  onClose: () => void;
}

export function PlatformPlaceholderModal({ target, onClose }: PlatformPlaceholderModalProps) {
  const isTikTok = target?.platform === "tiktok";

  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      title={isTikTok ? "Upload to TikTok (Draft / Direct)" : "Upload to Facebook Page (Reels / Video)"}
      description={
        isTikTok
          ? "Ready for TikTok Content Posting API integration (Inbox Draft or audited Direct Post)."
          : "Ready for Meta Graph API Facebook Page Reels (9:16) & Video integration."
      }
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
          <Link href={isTikTok ? "/dashboard/tiktok" : "/dashboard/facebook"}>
            <Button size="sm">
              {isTikTok ? <PlaySquare className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
              <span>Open {isTikTok ? "TikTok" : "Facebook"} Workspace</span>
            </Button>
          </Link>
        </>
      }
    >
      {target ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                {target.item.title}
              </p>
              <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                Cloudflare R2 URL ready · {target.item.aspectRatio}
              </p>
            </div>
            <Badge variant="warning">API Keys Pending</Badge>
          </div>

          <div className="flex items-start gap-2.5 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-800 dark:border-sky-500/25 dark:bg-sky-500/10 dark:text-sky-300">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="leading-relaxed">
              {isTikTok
                ? "Add TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET in agent-app/.env.local to enable one-click TikTok Inbox Draft or Direct Post uploads from this Cloudflare R2 asset."
                : "Add FACEBOOK_APP_ID, FACEBOOK_PAGE_ID, and FACEBOOK_PAGE_ACCESS_TOKEN in agent-app/.env.local to publish Reels (9:16) and Page Videos directly from Cloudflare R2."}
            </p>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
