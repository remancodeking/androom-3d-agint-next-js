"use client";

import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, Input, Modal, Tabs } from "@/components/ui";
import type { ChannelLanguageCode, IChannelSettings } from "@/models/PlatformAccount";
import { useChannelContext } from "./ChannelContext";

type SettingsTab = "timing" | "metadata" | "preflight" | "cleanup";

const TIMEZONES = [
  { value: "Europe/London", label: "UK / London (English)" },
  { value: "Asia/Karachi", label: "Pakistan / Karachi (Urdu)" },
  { value: "Asia/Riyadh", label: "Saudi Arabia / Riyadh (Arabic/Urdu)" },
  { value: "America/New_York", label: "US Eastern / New York" },
  { value: "America/Los_Angeles", label: "US Pacific / Los Angeles" },
  { value: "Asia/Kolkata", label: "India / Kolkata (Hindi)" },
  { value: "Asia/Dubai", label: "UAE / Dubai" },
  { value: "UTC", label: "UTC" },
];

const LANGUAGES: Array<{ value: ChannelLanguageCode; label: string }> = [
  { value: "en", label: "English (en)" },
  { value: "ur", label: "Urdu (ur)" },
  { value: "hi", label: "Hindi (hi)" },
  { value: "ar", label: "Arabic (ar)" },
  { value: "es", label: "Spanish (es)" },
  { value: "other", label: "Other" },
];

export function ChannelSettingsModal() {
  const { settingsChannel, closeChannelSettings, refreshChannels } = useChannelContext();
  const [tab, setTab] = useState<SettingsTab>("timing");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  // Editable state
  const [language, setLanguage] = useState<ChannelLanguageCode>("en");
  const [timezone, setTimezone] = useState("UTC");
  const [slotsText, setSlotsText] = useState("18:00");
  const [minIntervalHours, setMinIntervalHours] = useState(24);

  const [titlePrefix, setTitlePrefix] = useState("");
  const [titleSuffix, setTitleSuffix] = useState("");
  const [descriptionFooter, setDescriptionFooter] = useState("");
  const [hashtagsText, setHashtagsText] = useState("");
  const [defaultPlaylistId, setDefaultPlaylistId] = useState("");
  const [defaultCategoryId, setDefaultCategoryId] = useState("28");

  const [aiGeneratedLabel, setAiGeneratedLabel] = useState(true);
  const [minDurationSec, setMinDurationSec] = useState(0);
  const [preferredAspectRatio, setPreferredAspectRatio] = useState<"any" | "9:16" | "16:9">("any");
  const [requireThumbnail, setRequireThumbnail] = useState(false);

  const [autoCleanupEnabled, setAutoCleanupEnabled] = useState(false);
  const [autoCleanupDays, setAutoCleanupDays] = useState<7 | 14>(14);

  useEffect(() => {
    if (!settingsChannel) return;
    const s = settingsChannel.settings;
    setTab("timing");
    setError(null);
    setSavedNotice(false);
    setLanguage(settingsChannel.language || s.defaultLanguage || "en");
    setTimezone(s.timezone || "UTC");
    setSlotsText((s.preferredSlots || ["18:00"]).join(", "));
    setMinIntervalHours(s.minIntervalHours || 24);
    setTitlePrefix(s.titlePrefix || "");
    setTitleSuffix(s.titleSuffix || "");
    setDescriptionFooter(s.descriptionFooter || "");
    setHashtagsText((s.defaultHashtags || []).join(", "));
    setDefaultPlaylistId(s.defaultPlaylistId || "");
    setDefaultCategoryId(s.defaultCategoryId || "28");
    setAiGeneratedLabel(s.aiGeneratedLabel ?? true);
    setMinDurationSec(s.minDurationSec ?? 0);
    setPreferredAspectRatio(s.preferredAspectRatio || "any");
    setRequireThumbnail(Boolean(s.requireThumbnail));
    setAutoCleanupEnabled(Boolean(s.autoCleanupEnabled));
    setAutoCleanupDays(s.autoCleanupDays === 7 ? 7 : 14);
  }, [settingsChannel]);

  if (!settingsChannel) return null;

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSavedNotice(false);

    const preferredSlots = slotsText
      .split(",")
      .map((s) => s.trim())
      .filter((s) => /^\d{2}:\d{2}$/.test(s));

    if (preferredSlots.length === 0) {
      setError("Enter at least one posting slot in 24-hour HH:mm format (e.g., 18:00, 21:00).");
      setSaving(false);
      return;
    }

    const defaultHashtags = hashtagsText
      .split(/[,\s]+/)
      .map((h) => h.trim())
      .filter(Boolean);

    const payload: { language: ChannelLanguageCode; settings: IChannelSettings } = {
      language,
      settings: {
        timezone,
        preferredSlots,
        minIntervalHours: Number(minIntervalHours) || 24,
        defaultLanguage: language,
        titlePrefix: titlePrefix.trim(),
        titleSuffix: titleSuffix.trim(),
        descriptionFooter: descriptionFooter.trim(),
        defaultHashtags,
        defaultPlaylistId: defaultPlaylistId.trim(),
        defaultCategoryId: defaultCategoryId.trim() || "28",
        aiGeneratedLabel,
        minDurationSec: Math.max(0, Number(minDurationSec) || 0),
        preferredAspectRatio,
        requireThumbnail,
        autoCleanupEnabled,
        autoCleanupDays,
      },
    };

    try {
      const res = await fetch(`/api/channels/${encodeURIComponent(settingsChannel.id)}/settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to save channel settings.");
        return;
      }

      setSavedNotice(true);
      await refreshChannels();
      setTimeout(() => {
        closeChannelSettings();
      }, 650);
    } catch {
      setError("Network error while saving settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(settingsChannel)}
      onClose={closeChannelSettings}
      title={`Channel Settings — ${settingsChannel.accountName}`}
      description={`${settingsChannel.handle} · ${settingsChannel.platform.toUpperCase()} · Channel ID: ${settingsChannel.id}`}
      size="lg"
    >
      <div className="space-y-4">
        <Tabs<SettingsTab>
          value={tab}
          onChange={setTab}
          options={[
            { value: "timing", label: "Smart Queue", icon: <Clock className="h-3.5 w-3.5" /> },
            { value: "metadata", label: "Presets", icon: <FileText className="h-3.5 w-3.5" /> },
            { value: "preflight", label: "Pre-Flight & AI", icon: <ShieldCheck className="h-3.5 w-3.5" /> },
            { value: "cleanup", label: "Auto-Cleanup", icon: <Trash2 className="h-3.5 w-3.5" /> },
          ]}
        />

        {error ? (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        {savedNotice ? (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Channel presets saved to MongoDB.</span>
          </div>
        ) : null}

        {/* TAB 1: Upload Timing & Smart Queue */}
        {tab === "timing" ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Channel Timezone
                </label>
                <select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-900 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  {TIMEZONES.map((tz) => (
                    <option key={tz.value} value={tz.value}>
                      {tz.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Minimum Interval Between Posts
                </label>
                <select
                  value={minIntervalHours}
                  onChange={(e) => setMinIntervalHours(Number(e.target.value))}
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-900 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  <option value={12}>Every 12 hours</option>
                  <option value={24}>Every 24 hours (Daily)</option>
                  <option value={48}>Every 48 hours (Every 2 days)</option>
                  <option value={72}>Every 72 hours (Every 3 days)</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Preferred Posting Time Slots (24h HH:mm, comma-separated)
              </label>
              <Input
                value={slotsText}
                onChange={(e) => setSlotsText(e.target.value)}
                placeholder="18:00, 21:00"
              />
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                When multiple videos are queued via dashboard or API (`schedule_mode: next_slot`),
                Agent Studio automatically assigns the next available slot respecting this timezone
                and minimum interval.
              </p>
            </div>
          </div>
        ) : null}

        {/* TAB 2: Default Metadata Presets */}
        {tab === "metadata" ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Channel Language Tag
                </label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as ChannelLanguageCode)}
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-900 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.value} value={l.value}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Default Category ID
                </label>
                <Input
                  value={defaultCategoryId}
                  onChange={(e) => setDefaultCategoryId(e.target.value)}
                  placeholder="28 (Science & Technology)"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Title Prefix (Optional)
                </label>
                <Input
                  value={titlePrefix}
                  onChange={(e) => setTitlePrefix(e.target.value)}
                  placeholder="e.g. [3D Explainer]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Title Suffix (Optional)
                </label>
                <Input
                  value={titleSuffix}
                  onChange={(e) => setTitleSuffix(e.target.value)}
                  placeholder="e.g. | Androon 3D"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Default Description Footer (Appended Automatically)
              </label>
              <textarea
                rows={3}
                value={descriptionFooter}
                onChange={(e) => setDescriptionFooter(e.target.value)}
                placeholder="Subscribe for daily 3D engineering breakdowns..."
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              />
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Appended cleanly below each video&apos;s custom description without overwriting it.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Default Hashtags
                </label>
                <Input
                  value={hashtagsText}
                  onChange={(e) => setHashtagsText(e.target.value)}
                  placeholder="#3DAnimation, #Engineering, #Shorts"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Default Playlist ID (Optional)
                </label>
                <Input
                  value={defaultPlaylistId}
                  onChange={(e) => setDefaultPlaylistId(e.target.value)}
                  placeholder="PLxxxxxxxxxxxx"
                />
              </div>
            </div>
          </div>
        ) : null}

        {/* TAB 3: Platform Defaults & Pre-Flight Rules */}
        {tab === "preflight" ? (
          <div className="space-y-4">
            <label className="flex items-start justify-between gap-4 rounded-lg border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/60 cursor-pointer">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-sky-500" />
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    AI-Generated Content Disclosure (`ai_generated_label`)
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Automatically sends `containsSyntheticMedia: true` on YouTube uploads and AI
                  disclosure flags on TikTok/Facebook.
                </p>
              </div>
              <input
                type="checkbox"
                checked={aiGeneratedLabel}
                onChange={(e) => setAiGeneratedLabel(e.target.checked)}
                className="mt-1 h-4 w-4 accent-zinc-900 dark:accent-zinc-100"
              />
            </label>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Minimum Duration Warning (seconds)
                </label>
                <Input
                  type="number"
                  min={0}
                  max={3600}
                  value={minDurationSec}
                  onChange={(e) => setMinDurationSec(Number(e.target.value))}
                />
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Set `60` for TikTok Creator Rewards eligibility checks, or `0` to disable.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Preferred Aspect Ratio Check
                </label>
                <select
                  value={preferredAspectRatio}
                  onChange={(e) =>
                    setPreferredAspectRatio(e.target.value as "any" | "9:16" | "16:9")
                  }
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-900 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  <option value="any">Any (9:16 or 16:9)</option>
                  <option value="9:16">Vertical 9:16 (Shorts / Reels / TikTok)</option>
                  <option value="16:9">Widescreen 16:9 (Long-form)</option>
                </select>
              </div>
            </div>

            <label className="flex items-center justify-between gap-4 rounded-lg border border-zinc-200 px-3.5 py-3 dark:border-zinc-800 cursor-pointer">
              <div>
                <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                  Require Custom Thumbnail Pre-Flight Check
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Flags a warning if an upload lacks an attached thumbnail image.
                </p>
              </div>
              <input
                type="checkbox"
                checked={requireThumbnail}
                onChange={(e) => setRequireThumbnail(e.target.checked)}
                className="h-4 w-4 accent-zinc-900 dark:accent-zinc-100"
              />
            </label>
          </div>
        ) : null}

        {/* TAB 4: Auto-Cleanup */}
        {tab === "cleanup" ? (
          <div className="space-y-4">
            <label className="flex items-start justify-between gap-4 rounded-lg border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/60 cursor-pointer">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Auto-Delete Heavy Cloudflare R2 MP4 Files After Publishing
                  </span>
                  <Badge variant={autoCleanupEnabled ? "success" : "neutral"}>
                    {autoCleanupEnabled ? "Enabled" : "Off"}
                  </Badge>
                </div>
                <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Automatically frees Cloudflare R2 storage by deleting raw MP4 video files after
                  successful publishing across target platforms. Title, thumbnail, analytics,
                  status, and live platform URLs remain permanently preserved in MongoDB.
                </p>
              </div>
              <input
                type="checkbox"
                checked={autoCleanupEnabled}
                onChange={(e) => setAutoCleanupEnabled(e.target.checked)}
                className="mt-1 h-4 w-4 accent-zinc-900 dark:accent-zinc-100"
              />
            </label>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Retention Window After Publish
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                {([7, 14] as const).map((days) => (
                  <button
                    key={days}
                    type="button"
                    disabled={!autoCleanupEnabled}
                    onClick={() => setAutoCleanupDays(days)}
                    className={`rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                      autoCleanupDays === days
                        ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                        : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
                    } ${!autoCleanupEnabled ? "opacity-50" : ""}`}
                  >
                    {days} days after publish
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
          <Button variant="secondary" size="sm" onClick={closeChannelSettings}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => void handleSave()} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            <span>{saving ? "Saving..." : "Save Channel Presets"}</span>
          </Button>
        </div>
      </div>
    </Modal>
  );
}
