"use client";

import {
  Image as ImageIcon,
  Info,
  Loader2,
  Save,
  Stamp,
  Trash2,
  Upload,
} from "lucide-react";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Select,
} from "@/components/ui";
import { cn, isRtlText } from "@/lib/utils";
import type { YouTubeChannelSummary } from "@/lib/youtube";
import { CHANNEL_COUNTRIES, CHANNEL_LANGUAGES } from "./constants";

export interface ChannelBrandingPanelProps {
  channel: YouTubeChannelSummary;
  onUpdated: (message: string) => void;
  onError: (message: string) => void;
}

export function ChannelBrandingPanel({
  channel,
  onUpdated,
  onError,
}: ChannelBrandingPanelProps) {
  const bannerInputRef = useRef<HTMLInputElement>(null);
  const watermarkInputRef = useRef<HTMLInputElement>(null);

  const [description, setDescription] = useState(channel.description || "");
  const [defaultLanguage, setDefaultLanguage] = useState(channel.defaultLanguage || "");
  const [country, setCountry] = useState(channel.country || "");
  const [savingBranding, setSavingBranding] = useState(false);

  const [uploadingBanner, setUploadingBanner] = useState(false);

  const [watermarkFile, setWatermarkFile] = useState<File | null>(null);
  const [watermarkTiming, setWatermarkTiming] = useState<"offsetFromStart" | "offsetFromEnd">(
    "offsetFromStart",
  );
  const [watermarkOffsetSec, setWatermarkOffsetSec] = useState("5");
  const [busyWatermark, setBusyWatermark] = useState(false);

  useEffect(() => {
    setDescription(channel.description || "");
    setDefaultLanguage(channel.defaultLanguage || "");
    setCountry(channel.country || "");
  }, [channel.description, channel.defaultLanguage, channel.country]);

  const handleSaveDescription = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBranding(true);
    try {
      const res = await fetch("/api/youtube/channel/branding", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: description.trim(),
          defaultLanguage,
          country,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onError(data.error || "Failed to update channel description.");
        return;
      }
      onUpdated("Channel description and details saved to YouTube!");
    } catch {
      onError("Network error while saving channel branding.");
    } finally {
      setSavingBranding(false);
    }
  };

  const handleBannerUpload = async (file: File) => {
    if (file.size > 6 * 1024 * 1024) {
      onError("Banner image must be 6 MB or smaller.");
      return;
    }
    setUploadingBanner(true);
    try {
      const fd = new FormData();
      fd.append("banner", file);
      const res = await fetch("/api/youtube/channel/banner", {
        method: "POST",
        body: fd,
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onError(data.error || "Failed to update channel banner.");
        return;
      }
      onUpdated("Channel banner uploaded and applied to YouTube!");
    } catch {
      onError("Network error while uploading channel banner.");
    } finally {
      setUploadingBanner(false);
      if (bannerInputRef.current) bannerInputRef.current.value = "";
    }
  };

  const handleSetWatermark = async () => {
    if (!watermarkFile) {
      onError("Select a PNG or GIF watermark image first.");
      return;
    }
    setBusyWatermark(true);
    try {
      const fd = new FormData();
      fd.append("watermark", watermarkFile);
      fd.append("timingType", watermarkTiming);
      fd.append("offsetMs", String(Math.max(0, Number(watermarkOffsetSec || 5)) * 1000));
      const res = await fetch("/api/youtube/channel/watermark", {
        method: "POST",
        body: fd,
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onError(data.error || "Failed to apply video watermark.");
        return;
      }
      setWatermarkFile(null);
      if (watermarkInputRef.current) watermarkInputRef.current.value = "";
      onUpdated("Video branding watermark applied to your channel!");
    } catch {
      onError("Network error while uploading watermark.");
    } finally {
      setBusyWatermark(false);
    }
  };

  const handleRemoveWatermark = async () => {
    setBusyWatermark(true);
    try {
      const res = await fetch("/api/youtube/channel/watermark", {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onError(data.error || "Failed to remove video watermark.");
        return;
      }
      onUpdated("Video branding watermark removed from your channel.");
    } catch {
      onError("Network error while removing watermark.");
    } finally {
      setBusyWatermark(false);
    }
  };

  const descRtl = isRtlText(description);

  return (
    <div className="space-y-4">
      {/* Studio Limitation Notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-800 dark:border-sky-500/25 dark:bg-sky-500/10 dark:text-sky-300">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <p className="leading-relaxed">
          <strong>YouTube API Note:</strong> Channel <strong>Name</strong> and{" "}
          <strong>Profile Picture (Avatar)</strong> cannot be changed via YouTube Data API v3 and
          must be updated manually in <strong>YouTube Studio → Customization</strong>.
        </p>
      </div>

      {/* Live Channel Description Editor */}
      <Card>
        <CardHeader>
          <CardTitle>Channel Description & Regional Settings</CardTitle>
          <CardDescription>
            Edits your live channel description, default language, and country via{" "}
            <code className="rounded bg-zinc-100 px-1 py-0.5 dark:bg-zinc-800">
              channels.update
            </code>
            .
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveDescription} className="space-y-4">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="branding-desc"
                  className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Channel Description
                </label>
                <span
                  className={cn(
                    "text-[11px]",
                    description.length > 1000
                      ? "font-semibold text-red-500"
                      : "text-zinc-500 dark:text-zinc-400",
                  )}
                >
                  {description.length} / 1,000
                </span>
              </div>
              <textarea
                id="branding-desc"
                maxLength={1000}
                dir={descRtl ? "rtl" : "ltr"}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={savingBranding}
                placeholder="Write a clear channel bio in Urdu or English..."
                className={cn(
                  "min-h-[110px] w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100",
                  descRtl && "font-urdu text-right",
                )}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select
                id="branding-lang"
                label="Default Language"
                value={defaultLanguage}
                onChange={(e) => setDefaultLanguage(e.target.value)}
                disabled={savingBranding}
              >
                {CHANNEL_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </Select>
              <Select
                id="branding-country"
                label="Channel Country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                disabled={savingBranding}
              >
                {CHANNEL_COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex justify-end">
              <Button type="submit" size="sm" disabled={savingBranding}>
                {savingBranding ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    <span>Save Description</span>
                  </>
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Channel Banner & Video Watermark Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Banner Upload Card */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle>Channel Banner</CardTitle>
              <CardDescription>
                Recommended 2560×1440 (min 2048×1152, 16:9 PNG/JPG ≤ 6 MB)
              </CardDescription>
            </div>
            <input
              ref={bannerInputRef}
              type="file"
              accept="image/png,image/jpeg"
              className="hidden"
              onChange={(e) => {
                const picked = e.target.files?.[0];
                if (picked) void handleBannerUpload(picked);
              }}
            />
            <Button
              variant="secondary"
              size="sm"
              disabled={uploadingBanner}
              onClick={() => bannerInputRef.current?.click()}
            >
              {uploadingBanner ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Uploading...</span>
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" />
                  <span>Upload Banner</span>
                </>
              )}
            </Button>
          </CardHeader>
          <CardContent>
            {channel.bannerUrl ? (
              <div className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={channel.bannerUrl}
                  alt={`${channel.title} channel banner`}
                  className="h-44 w-full object-cover"
                />
              </div>
            ) : (
              <div className="flex h-44 flex-col items-center justify-center rounded-lg border border-dashed border-zinc-300 bg-zinc-50 text-center dark:border-zinc-700 dark:bg-zinc-950/50">
                <ImageIcon className="h-5 w-5 text-zinc-400" />
                <p className="mt-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  No banner uploaded on YouTube yet
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Video Watermark Card */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Stamp className="h-4 w-4 text-zinc-500" />
              <CardTitle>Video Watermark</CardTitle>
            </div>
            <CardDescription>150×150 PNG/GIF ≤ 1 MB via watermarks.set</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <input
              ref={watermarkInputRef}
              type="file"
              accept="image/png,image/gif,image/jpeg"
              className="hidden"
              onChange={(e) => setWatermarkFile(e.target.files?.[0] || null)}
            />

            <button
              type="button"
              onClick={() => watermarkInputRef.current?.click()}
              disabled={busyWatermark}
              className="flex w-full flex-col items-center justify-center rounded-lg border border-dashed border-zinc-300 bg-zinc-50 px-3 py-4 text-center transition-colors hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950/50 cursor-pointer"
            >
              <Upload className="h-4 w-4 text-zinc-400" />
              <span className="mt-1.5 max-w-full truncate text-xs font-medium text-zinc-700 dark:text-zinc-300">
                {watermarkFile ? watermarkFile.name : "Choose PNG / GIF Watermark"}
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <Select
                id="wm-timing"
                label="Display Timing"
                value={watermarkTiming}
                onChange={(e) =>
                  setWatermarkTiming(e.target.value as "offsetFromStart" | "offsetFromEnd")
                }
                disabled={busyWatermark}
              >
                <option value="offsetFromStart">From start</option>
                <option value="offsetFromEnd">End of video</option>
              </Select>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="wm-offset"
                  className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Offset (sec)
                </label>
                <input
                  id="wm-offset"
                  type="number"
                  min={0}
                  max={600}
                  value={watermarkOffsetSec}
                  onChange={(e) => setWatermarkOffsetSec(e.target.value)}
                  disabled={busyWatermark}
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-sm text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <Button
                size="sm"
                className="flex-1"
                disabled={busyWatermark || !watermarkFile}
                onClick={() => void handleSetWatermark()}
              >
                {busyWatermark ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                <span>Apply</span>
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={busyWatermark}
                onClick={() => void handleRemoveWatermark()}
                title="Remove watermark from channel"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Remove</span>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
