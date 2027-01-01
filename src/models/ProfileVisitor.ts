import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export type VisitorPageType = "profile" | "video";

export interface IProfileVisitor extends Document {
  profileId: Types.ObjectId;
  videoId: Types.ObjectId | null;
  visitorSessionId: string;
  pageType: VisitorPageType;
  referrer: string;
  createdAt: Date;
}

const ProfileVisitorSchema = new Schema<IProfileVisitor>(
  {
    profileId: {
      type: Schema.Types.ObjectId,
      ref: "CreatorProfile",
      required: true,
      index: true,
    },
    videoId: {
      type: Schema.Types.ObjectId,
      ref: "PublicVideo",
      default: null,
      index: true,
    },
    visitorSessionId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    pageType: {
      type: String,
      enum: ["profile", "video"],
      required: true,
      index: true,
    },
    referrer: { type: String, default: "", trim: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: "profile_visitors",
  },
);

ProfileVisitorSchema.index({ profileId: 1, pageType: 1, createdAt: -1 });
ProfileVisitorSchema.index({ videoId: 1, visitorSessionId: 1, createdAt: -1 });

export const ProfileVisitor: Model<IProfileVisitor> =
  (mongoose.models.ProfileVisitor as Model<IProfileVisitor>) ||
  mongoose.model<IProfileVisitor>("ProfileVisitor", ProfileVisitorSchema);
