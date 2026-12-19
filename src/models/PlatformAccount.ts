import mongoose, { Schema, type Document, type Model } from "mongoose";

export type PlatformName = "youtube" | "tiktok" | "facebook";
export type PlatformPostMode = "direct_post" | "draft_inbox";

export interface IPlatformAccount extends Document {
  platform: PlatformName;
  accountName: string;
  handle: string;
  channelId?: string;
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
  scope?: string;
  lastSyncedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const PlatformAccountSchema = new Schema<IPlatformAccount>(
  {
    platform: {
      type: String,
      enum: ["youtube", "tiktok", "facebook"],
      required: true,
      index: true,
    },
    accountName: { type: String, required: true, trim: true },
    handle: { type: String, required: true, trim: true },
    channelId: { type: String, default: "" },
    description: { type: String, default: "" },
    avatarUrl: { type: String, default: "" },
    bannerUrl: { type: String, default: "" },
    uploadsPlaylistId: { type: String, default: "" },
    connected: { type: Boolean, default: false },
    mode: { type: String, enum: ["direct_post", "draft_inbox"], default: "draft_inbox" },
    subscriberCount: { type: Number, default: 0 },
    videoCount: { type: Number, default: 0 },
    viewCount: { type: Number, default: 0 },
    accessToken: { type: String, select: false },
    refreshToken: { type: String, select: false },
    tokenExpiresAt: { type: Date },
    scope: { type: String, default: "" },
    lastSyncedAt: { type: Date },
  },
  { timestamps: true },
);

export const PlatformAccount: Model<IPlatformAccount> =
  (mongoose.models.PlatformAccount as Model<IPlatformAccount>) ||
  mongoose.model<IPlatformAccount>("PlatformAccount", PlatformAccountSchema);
