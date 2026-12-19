import mongoose, { Schema, type Document, type Model } from "mongoose";

export type PlaylistPrivacy = "public" | "unlisted" | "private";

export interface IPlaylist extends Document {
  platform: "youtube";
  title: string;
  description: string;
  videoCount: number;
  privacy: PlaylistPrivacy;
  externalPlaylistId?: string;
  createdAt: Date;
  updatedAt: Date;
}

const PlaylistSchema = new Schema<IPlaylist>(
  {
    platform: { type: String, enum: ["youtube"], default: "youtube", required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    videoCount: { type: Number, default: 0, min: 0 },
    privacy: { type: String, enum: ["public", "unlisted", "private"], default: "public" },
    externalPlaylistId: { type: String, default: "" },
  },
  { timestamps: true },
);

export const Playlist: Model<IPlaylist> =
  (mongoose.models.Playlist as Model<IPlaylist>) ||
  mongoose.model<IPlaylist>("Playlist", PlaylistSchema);
