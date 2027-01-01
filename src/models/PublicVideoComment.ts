import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface IPublicVideoComment extends Document {
  videoId: Types.ObjectId;
  userId: Types.ObjectId;
  parentCommentId: Types.ObjectId | null;
  isCreatorReply: boolean;
  authorName: string;
  authorAvatar: string;
  text: string;
  createdAt: Date;
  updatedAt: Date;
}

const PublicVideoCommentSchema = new Schema<IPublicVideoComment>(
  {
    videoId: {
      type: Schema.Types.ObjectId,
      ref: "PublicVideo",
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    parentCommentId: {
      type: Schema.Types.ObjectId,
      ref: "PublicVideoComment",
      default: null,
      index: true,
    },
    isCreatorReply: { type: Boolean, default: false },
    authorName: { type: String, required: true, trim: true },
    authorAvatar: { type: String, default: "", trim: true },
    text: { type: String, required: true, trim: true, maxlength: 1500 },
  },
  {
    timestamps: true,
    collection: "public_video_comments",
  },
);

PublicVideoCommentSchema.index({ videoId: 1, parentCommentId: 1, createdAt: -1 });

export const PublicVideoComment: Model<IPublicVideoComment> =
  (mongoose.models.PublicVideoComment as Model<IPublicVideoComment>) ||
  mongoose.model<IPublicVideoComment>("PublicVideoComment", PublicVideoCommentSchema);
