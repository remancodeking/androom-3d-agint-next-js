import type { Types } from "mongoose";
import { appendDefaultDescription } from "@/lib/utils";
import {
  DEFAULT_CHANNEL_SETTINGS,
  UploadJob,
  VideoAsset,
  type IChannelSettings,
} from "@/models";

export { appendDefaultDescription };

export interface PreFlightResult {
  passed: boolean;
  warnings: string[];
}

export function normalizeChannelSettings(
  raw?: Partial<IChannelSettings> | null,
): IChannelSettings {
  return {
    ...DEFAULT_CHANNEL_SETTINGS,
    ...(raw || {}),
    preferredSlots:
      Array.isArray(raw?.preferredSlots) && raw.preferredSlots.length > 0
        ? raw.preferredSlots.map((s) => String(s).trim()).filter((s) => /^\d{2}:\d{2}$/.test(s))
        : DEFAULT_CHANNEL_SETTINGS.preferredSlots,
    defaultHashtags: Array.isArray(raw?.defaultHashtags)
      ? raw.defaultHashtags.map((h) => String(h).trim()).filter(Boolean)
      : [],
    minIntervalHours: Math.max(1, Math.min(336, Number(raw?.minIntervalHours ?? 24))),
    minDurationSec: Math.max(0, Number(raw?.minDurationSec ?? 0)),
    autoCleanupDays: raw?.autoCleanupDays === 7 ? 7 : 14,
  };
}

/**
 * Applies channel default metadata presets (title prefix/suffix, default hashtags,
 * default description ALWAYS appended to the very END, AI disclosure label, and category).
 */
export function applyChannelMetadataPresets(input: {
  title: string;
  description?: string;
  tags?: string[];
  categoryId?: string;
  settings?: Partial<IChannelSettings> | null;
}) {
  const s = normalizeChannelSettings(input.settings);

  let title = input.title.trim();
  if (s.titlePrefix && !title.startsWith(s.titlePrefix.trim())) {
    title = `${s.titlePrefix.trim()} ${title}`;
  }
  if (s.titleSuffix && !title.endsWith(s.titleSuffix.trim())) {
    title = `${title} ${s.titleSuffix.trim()}`;
  }
  if (title.length > 100) {
    title = title.slice(0, 100).trim();
  }

  let description = (input.description || "").trim();

  // Append default hashtags BEFORE the default description so Default Description is strictly LAST
  const normalizedHashtags = s.defaultHashtags
    .map((h) => (h.startsWith("#") ? h : `#${h.replace(/\s+/g, "")}`))
    .filter(Boolean);
  const missingHashtags = normalizedHashtags.filter(
    (tag) => !description.toLowerCase().includes(tag.toLowerCase()),
  );
  if (missingHashtags.length > 0) {
    description = description
      ? `${description}\n\n${missingHashtags.join(" ")}`
      : missingHashtags.join(" ");
  }

  // Strictly append Default Description to the VERY END (bottom)
  description = appendDefaultDescription(description, s.descriptionFooter);

  // Merge tags with default hashtags (stripped of `#`)
  const tagSet = new Map<string, string>();
  for (const t of input.tags || []) {
    const clean = t.trim().replace(/^#/, "");
    if (clean) tagSet.set(clean.toLowerCase(), clean);
  }
  for (const h of normalizedHashtags) {
    const clean = h.replace(/^#/, "");
    if (clean && !tagSet.has(clean.toLowerCase())) {
      tagSet.set(clean.toLowerCase(), clean);
    }
  }

  const categoryId = input.categoryId?.trim() || s.defaultCategoryId || "28";

  return {
    title,
    description,
    tags: Array.from(tagSet.values()).slice(0, 30),
    categoryId,
    defaultPlaylistId: s.defaultPlaylistId || "",
    aiGeneratedLabel: Boolean(s.aiGeneratedLabel),
    language: s.defaultLanguage || "en",
  };
}

/**
 * Evaluates per-channel pre-flight rules (minimum duration, aspect ratio, thumbnail presence).
 */
export function runPreFlightChecks(input: {
  durationSec?: number;
  aspectRatio?: "9:16" | "16:9" | string;
  thumbnailUrl?: string;
  settings?: Partial<IChannelSettings> | null;
}): PreFlightResult {
  const s = normalizeChannelSettings(input.settings);
  const warnings: string[] = [];

  if (s.minDurationSec > 0 && typeof input.durationSec === "number" && input.durationSec > 0) {
    if (input.durationSec < s.minDurationSec) {
      warnings.push(
        `Duration (${input.durationSec}s) is shorter than channel minimum (${s.minDurationSec}s).`,
      );
    }
  }

  if (
    s.preferredAspectRatio !== "any" &&
    input.aspectRatio &&
    input.aspectRatio !== s.preferredAspectRatio
  ) {
    warnings.push(
      `Video aspect ratio (${input.aspectRatio}) differs from channel preset (${s.preferredAspectRatio}).`,
    );
  }

  if (s.requireThumbnail && !input.thumbnailUrl?.trim()) {
    warnings.push("Channel pre-flight requires a custom thumbnail, but none is attached.");
  }

  return {
    passed: warnings.length === 0,
    warnings,
  };
}

/**
 * Converts a local wall-clock date + HH:mm in a target IANA timezone into a UTC Date.
 */
function zonedTimeToUtc(year: number, month: number, day: number, hour: number, minute: number, timeZone: string): Date {
  // Start with UTC guess and adjust by observed timezone offset
  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0, 0));
  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
    const parts = formatter.formatToParts(utcGuess);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
    const asUtc = Date.UTC(
      get("year"),
      get("month") - 1,
      get("day"),
      get("hour") === 24 ? 0 : get("hour"),
      get("minute"),
      get("second"),
    );
    const offsetMs = asUtc - utcGuess.getTime();
    return new Date(utcGuess.getTime() - offsetMs);
  } catch {
    return utcGuess;
  }
}

/**
 * Computes the next available smart queue posting slot (`next_slot`) for a channel
 * based on its timezone, preferred HH:mm slots, minIntervalHours, and existing scheduled posts.
 */
export async function computeNextQueueSlot(
  channelId: string | Types.ObjectId,
  settingsInput?: Partial<IChannelSettings> | null,
): Promise<Date> {
  const s = normalizeChannelSettings(settingsInput);
  const timeZone = s.timezone || "UTC";
  const slots = s.preferredSlots.length > 0 ? s.preferredSlots : ["18:00"];
  const minIntervalMs = s.minIntervalHours * 3600 * 1000;

  // Find latest already-scheduled timestamp for this channel across UploadJobs & VideoAssets
  const [latestJob, latestAsset] = await Promise.all([
    UploadJob.findOne({
      channelId,
      status: { $in: ["scheduled", "pending", "processing"] },
      scheduledFor: { $gt: new Date() },
    })
      .sort({ scheduledFor: -1 })
      .lean(),
    VideoAsset.findOne({
      channelId,
      "platformStatus.youtube.status": "scheduled",
      "platformStatus.youtube.scheduledFor": { $gt: new Date() },
    })
      .sort({ "platformStatus.youtube.scheduledFor": -1 })
      .lean(),
  ]);

  const jobTime = latestJob?.scheduledFor ? new Date(latestJob.scheduledFor).getTime() : 0;
  const assetTime = latestAsset?.platformStatus?.youtube?.scheduledFor
    ? new Date(latestAsset.platformStatus.youtube.scheduledFor).getTime()
    : 0;
  const latestScheduledMs = Math.max(jobTime, assetTime);

  // Earliest allowed time: at least 15 minutes from now, AND minIntervalMs after latest scheduled post
  const earliestMs = Math.max(
    Date.now() + 15 * 60 * 1000,
    latestScheduledMs > 0 ? latestScheduledMs + minIntervalMs : 0,
  );

  const parsedSlots = slots
    .map((slot) => {
      const [h, m] = slot.split(":").map(Number);
      return { hour: Number.isFinite(h) ? h : 18, minute: Number.isFinite(m) ? m : 0 };
    })
    .sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));

  // Search up to 30 days ahead in the channel's timezone for the first matching preferred slot >= earliestMs
  const startDate = new Date(earliestMs);
  for (let dayOffset = 0; dayOffset <= 30; dayOffset++) {
    const probe = new Date(startDate.getTime() + dayOffset * 86400 * 1000);
    let y = probe.getUTCFullYear();
    let mo = probe.getUTCMonth() + 1;
    let d = probe.getUTCDate();
    try {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(probe);
      y = Number(parts.find((p) => p.type === "year")?.value || y);
      mo = Number(parts.find((p) => p.type === "month")?.value || mo);
      d = Number(parts.find((p) => p.type === "day")?.value || d);
    } catch {
      // Fallback to UTC date components
    }

    for (const slot of parsedSlots) {
      const candidate = zonedTimeToUtc(y, mo, d, slot.hour, slot.minute, timeZone);
      if (candidate.getTime() >= earliestMs) {
        return candidate;
      }
    }
  }

  return new Date(earliestMs);
}
