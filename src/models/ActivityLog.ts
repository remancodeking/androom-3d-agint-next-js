import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import type { PlatformName } from "./PlatformAccount";

export type ActivityAction =
  | "upload"
  | "publish"
  | "schedule"
  | "retry"
  | "token_refresh"
  | "cleanup"
  | "otp"
  | "channel_disconnect"
  | "delete";

export type ActivityStatus = "success" | "failed" | "processing" | "dry_run";

export interface IActivityLog extends Document {
  source: "api_key" | "dashboard" | "system";
  apiKeyId?: Types.ObjectId | null;
  apiKeyName?: string;
  userId?: Types.ObjectId | null;
  action: ActivityAction;
  platform?: PlatformName | "cloudinary" | "system";
  channelId?: Types.ObjectId | null;
  channelName?: string;
  videoAssetId?: Types.ObjectId | null;
  videoTitle?: string;
  jobId?: string;
  status: ActivityStatus;
  reason?: string;
  meta?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const ActivityLogSchema = new Schema<IActivityLog>(
  {
    source: {
      type: String,
      enum: ["api_key", "dashboard", "system"],
      default: "dashboard",
      index: true,
    },
    apiKeyId: { type: Schema.Types.ObjectId, ref: "ApiKey", default: null, index: true },
    apiKeyName: { type: String, default: "" },
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    action: {
      type: String,
      enum: [
        "upload",
        "publish",
        "schedule",
        "retry",
        "token_refresh",
        "cleanup",
        "otp",
        "channel_disconnect",
        "delete",
      ],
      required: true,
      index: true,
    },
    platform: {
      type: String,
      enum: ["youtube", "tiktok", "facebook", "cloudinary", "system"],
      default: "system",
    },
    channelId: { type: Schema.Types.ObjectId, ref: "PlatformAccount", default: null, index: true },
    channelName: { type: String, default: "" },
    videoAssetId: { type: Schema.Types.ObjectId, ref: "VideoAsset", default: null },
    videoTitle: { type: String, default: "" },
    jobId: { type: String, default: "", index: true },
    status: {
      type: String,
      enum: ["success", "failed", "processing", "dry_run"],
      required: true,
      index: true,
    },
    reason: { type: String, default: "" },
    meta: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

ActivityLogSchema.index({ createdAt: -1 });

export const ActivityLog: Model<IActivityLog> =
  (mongoose.models.ActivityLog as Model<IActivityLog>) ||
  mongoose.model<IActivityLog>("ActivityLog", ActivityLogSchema);
