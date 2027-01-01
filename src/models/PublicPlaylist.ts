import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface IPublicPlaylist extends Document {
  userId: Types.ObjectId;
  profileId: Types.ObjectId;
  title: string;
  description: string;
  isPublic: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const PublicPlaylistSchema = new Schema<IPublicPlaylist>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    profileId: {
      type: Schema.Types.ObjectId,
      ref: "CreatorProfile",
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "", trim: true },
    isPublic: { type: Boolean, default: true, index: true },
  },
  {
    timestamps: true,
    collection: "public_playlists",
  },
);

PublicPlaylistSchema.index({ profileId: 1, isPublic: 1, createdAt: -1 });

export const PublicPlaylist: Model<IPublicPlaylist> =
  (mongoose.models.PublicPlaylist as Model<IPublicPlaylist>) ||
  mongoose.model<IPublicPlaylist>("PublicPlaylist", PublicPlaylistSchema);
