"use client";

import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  FileText,
  Loader2,
  Save,
  Settings,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  useChannelContext,
  type ConnectedChannelItem,
} from "@/components/channels/ChannelContext";
import { Badge, Button, Card, CardContent, Select } from "@/components/ui";
import { YOUTUBE_CATEGORIES } from "@/components/youtube/constants";
import { appendDefaultDescription, cn, isRtlText } from "@/lib/utils";
import type { RealYouTubePlaylist } from "@/lib/youtube";

export interface TopChannelSettingsPanelProps {
  /** Active single channel (or null when viewing "All Channels") */
  activeChannel: ConnectedChannelItem | null;
  /** All connected YouTube channels (for switching/editing even in "All Channels" mode) */
  youtubeChannels: ConnectedChannelItem[];
  playlists?: RealYouTubePlaylist[];
  onSaved?: (message: string) => void;
  onError?: (message: string) => void;
}

const SAMPLE_VIDEO_BODY =
  "In this 3D engineering breakdown, we open the cutaway and explain how every component works inside.";

export function TopChannelSettingsPanel({
  activeChannel,
  youtubeChannels,
  playlists = [],
  onSaved,
  onError,
}: TopChannelSettingsPanelProps) {
  const { refreshChannels, openChannelSettings } = useChannelContext();

  const [targetId, setTargetId] = useState<string>(
    activeChannel?.id || youtubeChannels[0]?.id || "",
  );
  const [expanded, setExpanded] = useState(true);
  const [showPreview, setShowPreview] = useState(true);

  useEffect(() => {
    if (activeChannel?.id) {
      setTargetId(activeChannel.id);
    } else if (youtubeChannels.length > 0 && !youtubeChannels.some((c) => c.id === targetId)) {
      setTargetId(youtubeChannels[0].id);
    }
  }, [activeChannel?.id, youtubeChannels, targetId]);

  const channel = useMemo(
    () =>
      activeChannel ||
      youtubeChannels.find((c) => c.id === targetId) ||
      youtubeChannels[0] ||
      null,
    [activeChannel, youtubeChannels, targetId],
  );

  const [defaultDescription, setDefaultDescription] = useState("");
  const [defaultCategoryId, setDefaultCategoryId] = useState("28");
  const [defaultPlaylistId, setDefaultPlaylistId] = useState("");
  const [defaultHashtags, setDefaultHashtags] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);

  useEffect(() => {
    if (!channel) return;
    setDefaultDescription(channel.settings?.descriptionFooter || "");
    setDefaultCategoryId(channel.settings?.defaultCategoryId || "28");
    setDefaultPlaylistId(channel.settings?.defaultPlaylistId || "");
    setDefaultHashtags((channel.settings?.defaultHashtags || []).join(" "));
    setSavedFlag(false);
  }, [channel]);

  const combinedPreview = useMemo(
    () => appendDefaultDescription(SAMPLE_VIDEO_BODY, defaultDescription),
    [defaultDescription],
  );

  if (!channel) return null;

  const isDirty =
    defaultDescription !== (channel.settings?.descriptionFooter || "") ||
    defaultCategoryId !== (channel.settings?.defaultCategoryId || "28") ||
    defaultPlaylistId !== (channel.settings?.defaultPlaylistId || "") ||
    defaultHashtags !== (channel.settings?.defaultHashtags || []).join(" ");

  const handleSave = async () => {
    setSaving(true);
    setSavedFlag(false);
    try {
      const parsedHashtags = defaultHashtags
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => (t.startsWith("#") ? t : `#${t}`));

      const res = await fetch(`/api/channels/${encodeURIComponent(channel.id)}/settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settings: {
            descriptionFooter: defaultDescription,
            defaultCategoryId,
            defaultPlaylistId,
            defaultHashtags: parsedHashtags,
          },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onError?.(json.error || "Failed to save channel settings.");
        return;
      }
      await refreshChannels();
      setSavedFlag(true);
      onSaved?.(`Saved Default Description & upload presets for ${channel.accountName}.`);
    } catch {
      onError?.("Network error while saving channel settings.");
    } finally {
      setSaving(false);
    }
  };

  const descRtl = isRtlText(defaultDescription);

  return (
    <Card className="border-zinc-200/90 dark:border-zinc-800">
      <CardContent className="p-3.5 sm:p-4">
        {/* Top Bar */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
              <Settings className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="truncate text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                  YouTube Channel Settings · {channel.accountName}
                </h3>
                <Badge variant={defaultDescription.trim() ? "success" : "neutral"}>
                  {defaultDescription.trim()
                    ? "Default Description Active"
                    : "No Default Description"}
                </Badge>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Default Description is automatically appended to the very end (bottom) of every
                uploaded or updated video on this channel.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {!activeChannel && youtubeChannels.length > 1 ? (
              <select
                aria-label="Select YouTube channel to configure"
                value={channel.id}
                onChange={(e) => setTargetId(e.target.value)}
                className="h-8 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              >
                {youtubeChannels.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.accountName}
                  </option>
                ))}
              </select>
            ) : null}

            <Button
              variant="secondary"
              size="sm"
              className="h-8 px-2.5 text-xs"
              onClick={() => openChannelSettings(channel)}
            >
              <span>Full Schedule &amp; Presets</span>
            </Button>

            <Button
              variant="ghost"
              size="sm"
              className="h-8 px-2 text-xs"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
            >
              {expanded ? (
                <>
                  <span>Hide</span>
                  <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  <span>Expand</span>
                  <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Collapsible Body */}
        {expanded ? (
          <div className="mt-3.5 space-y-3 border-t border-zinc-100 pt-3.5 dark:border-zinc-800/80">
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {/* Default Description Input */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={`top-default-desc-${channel.id}`}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200"
                  >
                    <FileText className="h-3.5 w-3.5 text-zinc-400" />
                    <span>Default Description (Appended to Very End)</span>
                  </label>
                  <span className="text-[11px] text-zinc-500">
                    {defaultDescription.length} chars
                  </span>
                </div>
                <textarea
                  id={`top-default-desc-${channel.id}`}
                  dir={descRtl ? "rtl" : "ltr"}
                  rows={4}
                  value={defaultDescription}
                  onChange={(e) => {
                    setDefaultDescription(e.target.value);
                    setSavedFlag(false);
                  }}
                  placeholder={`Subscribe to ${channel.accountName} for more 3D engineering explainers!\nBusiness / Links: ...`}
                  disabled={saving}
                  className={cn(
                    "min-h-[104px] w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100",
                    descRtl && "font-urdu text-right text-sm",
                  )}
                />
              </div>

              {/* Live Combined Description Preview */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200">
                    <Eye className="h-3.5 w-3.5 text-emerald-500" />
                    <span>Live Preview (Final Combined Description)</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowPreview((p) => !p)}
                    className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    {showPreview ? "Compact" : "Show"}
                  </button>
                </div>
                {showPreview ? (
                  <div className="min-h-[104px] rounded-lg border border-zinc-200/80 bg-zinc-50/80 p-3 text-xs leading-relaxed text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900/50 dark:text-zinc-300">
                    <p className="whitespace-pre-wrap break-words">{combinedPreview}</p>
                    {defaultDescription.trim() ? (
                      <p className="mt-2 border-t border-dashed border-zinc-200 pt-1.5 text-[10px] text-emerald-600 dark:border-zinc-800 dark:text-emerald-400">
                        ✓ Default Description is locked to the very bottom of every upload &amp; update.
                      </p>
                    ) : (
                      <p className="mt-2 text-[10px] text-zinc-500">
                        Type a Default Description on the left to preview how it appends below your
                        video description.
                      </p>
                    )}
                  </div>
                ) : null}
              </div>
            </div>

            {/* Compact Quick Defaults + Save Row */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              <Select
                id={`top-cat-${channel.id}`}
                label="Default Category"
                value={defaultCategoryId}
                onChange={(e) => {
                  setDefaultCategoryId(e.target.value);
                  setSavedFlag(false);
                }}
                disabled={saving}
              >
                {YOUTUBE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </Select>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor={`top-hashtags-${channel.id}`}
                  className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Default Hashtags
                </label>
                <input
                  id={`top-hashtags-${channel.id}`}
                  value={defaultHashtags}
                  onChange={(e) => {
                    setDefaultHashtags(e.target.value);
                    setSavedFlag(false);
                  }}
                  placeholder="#3DAnimation #Engineering"
                  disabled={saving}
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>

              <Select
                id={`top-playlist-${channel.id}`}
                label="Default Playlist"
                value={defaultPlaylistId}
                onChange={(e) => {
                  setDefaultPlaylistId(e.target.value);
                  setSavedFlag(false);
                }}
                disabled={saving}
              >
                <option value="">None (Choose per upload)</option>
                {playlists.map((pl) => (
                  <option key={pl.id} value={pl.id}>
                    {pl.title} ({pl.itemCount})
                  </option>
                ))}
              </Select>

              <div className="flex items-end justify-end gap-2">
                <Button
                  size="sm"
                  className="h-9 w-full sm:w-auto"
                  disabled={saving || !isDirty}
                  onClick={() => void handleSave()}
                >
                  {saving ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : savedFlag ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Saved</span>
                    </>
                  ) : (
                    <>
                      <Save className="h-3.5 w-3.5" />
                      <span>Save Channel Settings</span>
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
