import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export type PlatformName = "youtube" | "tiktok" | "facebook";
export type PlatformPostMode = "direct_post" | "draft_inbox";
export type ChannelLanguageCode = "en" | "ur" | "hi" | "ar" | "es" | "other";

export interface IChannelSettings {
  // Upload Timing & Smart Queue
  timezone: string;
  preferredSlots: string[]; // HH:mm in channel timezone, e.g. ["18:00", "21:00"]
  minIntervalHours: number; // e.g. 24 or 48

  // Default Metadata Presets
  defaultLanguage: ChannelLanguageCode;
  titlePrefix: string;
  titleSuffix: string;
  descriptionFooter: string;
  defaultHashtags: string[];
  defaultPlaylistId: string;
  defaultCategoryId: string;

  // Platform Defaults
  aiGeneratedLabel: boolean;

  // Pre-Flight Rules
  minDurationSec: number; // e.g. 60 for TikTok Creator Rewards, 0 to disable
  preferredAspectRatio: "any" | "9:16" | "16:9";
  requireThumbnail: boolean;

  // Auto-Cleanup
  autoCleanupEnabled: boolean;
  autoCleanupDays: 7 | 14;
}

export const DEFAULT_CHANNEL_SETTINGS: IChannelSettings = {
  timezone: "UTC",
  preferredSlots: ["18:00"],
  minIntervalHours: 24,
  defaultLanguage: "en",
  titlePrefix: "",
  titleSuffix: "",
  descriptionFooter: "",
  defaultHashtags: [],
  defaultPlaylistId: "",
  defaultCategoryId: "28",
  aiGeneratedLabel: true,
  minDurationSec: 0,
  preferredAspectRatio: "any",
  requireThumbnail: false,
  autoCleanupEnabled: false,
  autoCleanupDays: 14,
};

export interface IPlatformAccount extends Document {
  userId?: Types.ObjectId;
  platform: PlatformName;
  accountName: string;
  handle: string;
  channelId: string;
  language: ChannelLanguageCode;
  isDefault: boolean;
  description?: string;
  avatarUrl?: string;
  bannerUrl?: string;
  uploadsPlaylistId?: string;
  connected: boolean;
  mode: PlatformPostMode;
  subscriberCount?: number;
  videoCount?: number;
  viewCount?: number;
  accessToken?: string;
  refreshToken?: string;
  tokenExpiresAt?: Date;
  tokenRefreshFailures?: number;
  tokenAlertSentAt?: Date;
  scope?: string;
  lastSyncedAt?: Date;
  settings: IChannelSettings;
  createdAt: Date;
  updatedAt: Date;
}

const ChannelSettingsSchema = new Schema<IChannelSettings>(
  {
    timezone: { type: String, default: "UTC", trim: true },
    preferredSlots: { type: [String], default: ["18:00"] },
    minIntervalHours: { type: Number, default: 24, min: 1, max: 336 },
    defaultLanguage: {
      type: String,
      enum: ["en", "ur", "hi", "ar", "es", "other"],
      default: "en",
    },
    titlePrefix: { type: String, default: "" },
    titleSuffix: { type: String, default: "" },
    descriptionFooter: { type: String, default: "" },
    defaultHashtags: { type: [String], default: [] },
    defaultPlaylistId: { type: String, default: "" },
    defaultCategoryId: { type: String, default: "28" },
    aiGeneratedLabel: { type: Boolean, default: true },
    minDurationSec: { type: Number, default: 0, min: 0 },
    preferredAspectRatio: {
      type: String,
      enum: ["any", "9:16", "16:9"],
      default: "any",
    },
    requireThumbnail: { type: Boolean, default: false },
    autoCleanupEnabled: { type: Boolean, default: false },
    autoCleanupDays: { type: Number, enum: [7, 14], default: 14 },
  },
  { _id: false },
);

const PlatformAccountSchema = new Schema<IPlatformAccount>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    platform: {
      type: String,
      enum: ["youtube", "tiktok", "facebook"],
      required: true,
      index: true,
    },
    accountName: { type: String, required: true, trim: true },
    handle: { type: String, required: true, trim: true },
    channelId: { type: String, default: "", index: true },
    language: {
      type: String,
      enum: ["en", "ur", "hi", "ar", "es", "other"],
      default: "ur",
      index: true,
    },
    isDefault: { type: Boolean, default: false },
    description: { type: String, default: "" },
    avatarUrl: { type: String, default: "" },
    bannerUrl: { type: String, default: "" },
    uploadsPlaylistId: { type: String, default: "" },
    connected: { type: Boolean, default: false, index: true },
    mode: { type: String, enum: ["direct_post", "draft_inbox"], default: "draft_inbox" },
    subscriberCount: { type: Number, default: 0 },
    videoCount: { type: Number, default: 0 },
    viewCount: { type: Number, default: 0 },
    accessToken: { type: String, select: false },
    refreshToken: { type: String, select: false },
    tokenExpiresAt: { type: Date },
    tokenRefreshFailures: { type: Number, default: 0 },
    tokenAlertSentAt: { type: Date },
    scope: { type: String, default: "" },
    lastSyncedAt: { type: Date },
    settings: { type: ChannelSettingsSchema, default: () => ({ ...DEFAULT_CHANNEL_SETTINGS }) },
  },
  { timestamps: true },
);

PlatformAccountSchema.index({ userId: 1, platform: 1, channelId: 1 });

export const PlatformAccount: Model<IPlatformAccount> =
  (mongoose.models.PlatformAccount as Model<IPlatformAccount>) ||
  mongoose.model<IPlatformAccount>("PlatformAccount", PlatformAccountSchema);
