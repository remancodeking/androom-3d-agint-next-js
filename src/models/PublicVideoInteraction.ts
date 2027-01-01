import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface IPublicVideoInteraction extends Document {
  userId: Types.ObjectId;
  videoId: Types.ObjectId;
  liked: boolean;
  saved: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const PublicVideoInteractionSchema = new Schema<IPublicVideoInteraction>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    videoId: {
      type: Schema.Types.ObjectId,
      ref: "PublicVideo",
      required: true,
      index: true,
    },
    liked: { type: Boolean, default: false },
    saved: { type: Boolean, default: false },
  },
  {
    timestamps: true,
    collection: "public_video_interactions",
  },
);

PublicVideoInteractionSchema.index({ userId: 1, videoId: 1 }, { unique: true });
PublicVideoInteractionSchema.index({ userId: 1, saved: 1, updatedAt: -1 });

export const PublicVideoInteraction: Model<IPublicVideoInteraction> =
  (mongoose.models.PublicVideoInteraction as Model<IPublicVideoInteraction>) ||
  mongoose.model<IPublicVideoInteraction>(
    "PublicVideoInteraction",
    PublicVideoInteractionSchema,
  );
