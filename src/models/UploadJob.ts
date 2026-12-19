import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import type { PlatformName } from "./PlatformAccount";

export type UploadJobStatus = "pending" | "uploading" | "scheduled" | "uploaded" | "failed";

export interface IUploadJob extends Document {
  videoId: Types.ObjectId;
  platform: PlatformName;
  status: UploadJobStatus;
  scheduledFor?: Date;
  externalPostId?: string;
  externalUrl?: string;
  errorMessage?: string;
  createdAt: Date;
  updatedAt: Date;
}

const UploadJobSchema = new Schema<IUploadJob>(
  {
    videoId: { type: Schema.Types.ObjectId, ref: "VideoAsset", required: true, index: true },
    platform: {
      type: String,
      enum: ["youtube", "tiktok", "facebook"],
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ["pending", "uploading", "scheduled", "uploaded", "failed"],
      default: "pending",
      index: true,
    },
    scheduledFor: { type: Date },
    externalPostId: { type: String, default: "" },
    externalUrl: { type: String, default: "" },
    errorMessage: { type: String, default: "" },
  },
  { timestamps: true },
);

export const UploadJob: Model<IUploadJob> =
  (mongoose.models.UploadJob as Model<IUploadJob>) ||
  mongoose.model<IUploadJob>("UploadJob", UploadJobSchema);
