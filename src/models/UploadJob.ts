import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import type { PlatformName } from "./PlatformAccount";

export type UploadJobStatus =
  | "pending"
  | "processing"
  | "uploading"
  | "scheduled"
  | "uploaded"
  | "completed"
  | "dry_run"
  | "failed";

export interface IUploadJob extends Document {
  jobId: string;
  videoId?: Types.ObjectId | null;
  channelId?: Types.ObjectId | null;
  apiKeyId?: Types.ObjectId | null;
  platform: PlatformName | "cloudinary";
  status: UploadJobStatus;
  idempotencyKey?: string;
  dryRun: boolean;
  attempts: number;
  maxAttempts: number;
  scheduledFor?: Date;
  externalPostId?: string;
  externalUrl?: string;
  errorMessage?: string;
  warnings: string[];
  resultMeta?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const UploadJobSchema = new Schema<IUploadJob>(
  {
    jobId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      default: () => crypto.randomUUID(),
    },
    videoId: { type: Schema.Types.ObjectId, ref: "VideoAsset", default: null, index: true },
    channelId: { type: Schema.Types.ObjectId, ref: "PlatformAccount", default: null, index: true },
    apiKeyId: { type: Schema.Types.ObjectId, ref: "ApiKey", default: null, index: true },
    platform: {
      type: String,
      enum: ["youtube", "tiktok", "facebook", "cloudinary"],
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: [
        "pending",
        "processing",
        "uploading",
        "scheduled",
        "uploaded",
        "completed",
        "dry_run",
        "failed",
      ],
      default: "pending",
      index: true,
    },
    idempotencyKey: { type: String, sparse: true, unique: true },
    dryRun: { type: Boolean, default: false },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 3 },
    scheduledFor: { type: Date },
    externalPostId: { type: String, default: "" },
    externalUrl: { type: String, default: "" },
    errorMessage: { type: String, default: "" },
    warnings: { type: [String], default: [] },
    resultMeta: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

export const UploadJob: Model<IUploadJob> =
  (mongoose.models.UploadJob as Model<IUploadJob>) ||
  mongoose.model<IUploadJob>("UploadJob", UploadJobSchema);
