import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface IGscConnection extends Document {
  provider: "google_search_console";
  email: string;
  accessToken: string; // AES-256-GCM encrypted
  refreshToken: string; // AES-256-GCM encrypted
  tokenExpiresAt: Date;
  scope: string;
  connectedByUserId: Types.ObjectId | null;
  connected: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const GscConnectionSchema = new Schema<IGscConnection>(
  {
    provider: {
      type: String,
      enum: ["google_search_console"],
      default: "google_search_console",
      unique: true,
      index: true,
    },
    email: { type: String, default: "", trim: true },
    accessToken: { type: String, default: "" },
    refreshToken: { type: String, default: "" },
    tokenExpiresAt: { type: Date, default: () => new Date(0) },
    scope: { type: String, default: "" },
    connectedByUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    connected: { type: Boolean, default: true },
  },
  {
    timestamps: true,
    collection: "gsc_connections",
  },
);

export const GscConnection: Model<IGscConnection> =
  (mongoose.models.GscConnection as Model<IGscConnection>) ||
  mongoose.model<IGscConnection>("GscConnection", GscConnectionSchema);
