import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface ICreatorProfile extends Document {
  userId: Types.ObjectId;
  handle: string;
  r2Folder: string;
  displayName: string;
  bio: string;
  category: string;
  avatarUrl: string;
  avatarR2Key: string;
  bannerUrl: string;
  bannerR2Key: string;
  subscribersCount: number;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const CreatorProfileSchema = new Schema<ICreatorProfile>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    handle: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    r2Folder: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    displayName: { type: String, required: true, trim: true },
    bio: { type: String, default: "", trim: true },
    category: { type: String, default: "Education", trim: true },
    avatarUrl: { type: String, default: "", trim: true },
    avatarR2Key: { type: String, default: "", trim: true },
    bannerUrl: { type: String, default: "", trim: true },
    bannerR2Key: { type: String, default: "", trim: true },
    subscribersCount: { type: Number, default: 0, min: 0 },
    isDefault: { type: Boolean, default: false },
  },
  {
    timestamps: true,
    collection: "creator_profiles",
  },
);

CreatorProfileSchema.index({ userId: 1, createdAt: 1 });

export const CreatorProfile: Model<ICreatorProfile> =
  (mongoose.models.CreatorProfile as Model<ICreatorProfile>) ||
  mongoose.model<ICreatorProfile>("CreatorProfile", CreatorProfileSchema);
