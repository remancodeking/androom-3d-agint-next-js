import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export type VideoLanguage = "ur" | "en" | "ar" | "hi" | "es" | "other";
export type VideoStatus = "draft" | "pending" | "scheduled" | "published" | "failed";
export type MediaFolder = "all" | "youtube" | "tiktok" | "facebook" | "shared";

export type YouTubePlatformStatus =
  | "not_uploaded"
  | "scheduled"
  | "uploaded"
  | "deleted"
  | "failed";

export type TikTokPlatformStatus =
  | "not_uploaded"
  | "draft_sent"
  | "uploaded"
  | "deleted"
  | "failed";

export type FacebookPlatformStatus =
  | "not_uploaded"
  | "scheduled"
  | "uploaded"
  | "deleted"
  | "failed";

export interface IPlatformStatusBlock {
  youtube: {
    status: YouTubePlatformStatus;
    videoId?: string;
    url?: string;
    scheduledFor?: Date;
    lastUpdatedAt?: Date;
  };
  tiktok: {
    status: TikTokPlatformStatus;
    postId?: string;
    lastUpdatedAt?: Date;
  };
  facebook: {
    status: FacebookPlatformStatus;
    postId?: string;
    lastUpdatedAt?: Date;
  };
}

export interface IVideoAsset extends Document {
  title: string;
  slug: string;
  description: string;
  tags: string[];
  language: VideoLanguage;
  durationSec: number;
  aspectRatio: "9:16" | "16:9";
  cloudinaryUrl: string;
  cloudinaryPublicId: string;
  cloudinaryCleanedUpAt?: Date | null;
  channelId?: Types.ObjectId | null;
  idempotencyKey?: string;
  thumbnailUrl: string;
  thumbnailPublicId: string;
  folder: MediaFolder;
  status: VideoStatus;
  platformStatus: IPlatformStatusBlock;
  createdAt: Date;
  updatedAt: Date;
}

const VideoAssetSchema = new Schema<IVideoAsset>(
  {
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    description: { type: String, default: "" },
    tags: { type: [String], default: [] },
    language: {
      type: String,
      enum: ["ur", "en", "ar", "hi", "es", "other"],
      default: "ur",
      index: true,
    },
    durationSec: { type: Number, default: 0, min: 0 },
    aspectRatio: { type: String, enum: ["9:16", "16:9"], default: "9:16" },
    cloudinaryUrl: { type: String, required: true, default: "" },
    cloudinaryPublicId: { type: String, default: "", index: true },
    cloudinaryCleanedUpAt: { type: Date, default: null },
    channelId: { type: Schema.Types.ObjectId, ref: "PlatformAccount", default: null, index: true },
    idempotencyKey: { type: String, sparse: true, index: true },
    thumbnailUrl: { type: String, default: "" },
    thumbnailPublicId: { type: String, default: "" },
    folder: {
      type: String,
      enum: ["all", "youtube", "tiktok", "facebook", "shared"],
      default: "shared",
      index: true,
    },
    status: {
      type: String,
      enum: ["draft", "pending", "scheduled", "published", "failed"],
      default: "draft",
      index: true,
    },
    platformStatus: {
      youtube: {
        status: {
          type: String,
          enum: ["not_uploaded", "scheduled", "uploaded", "deleted", "failed"],
          default: "not_uploaded",
        },
        videoId: { type: String, default: "" },
        url: { type: String, default: "" },
        scheduledFor: { type: Date },
        lastUpdatedAt: { type: Date },
      },
      tiktok: {
        status: {
          type: String,
          enum: ["not_uploaded", "draft_sent", "uploaded", "deleted", "failed"],
          default: "not_uploaded",
        },
        postId: { type: String, default: "" },
        lastUpdatedAt: { type: Date },
      },
      facebook: {
        status: {
          type: String,
          enum: ["not_uploaded", "scheduled", "uploaded", "deleted", "failed"],
          default: "not_uploaded",
        },
        postId: { type: String, default: "" },
        lastUpdatedAt: { type: Date },
      },
    },
  },
  { timestamps: true },
);

export const VideoAsset: Model<IVideoAsset> =
  (mongoose.models.VideoAsset as Model<IVideoAsset>) ||
  mongoose.model<IVideoAsset>("VideoAsset", VideoAssetSchema);
