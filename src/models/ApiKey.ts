import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import {
  ALL_API_KEY_SCOPES,
  API_KEY_SCOPES,
  type ApiKeyScope,
  type StoredApiKeyScope,
} from "@/lib/api-scopes";

export { ALL_API_KEY_SCOPES, API_KEY_SCOPES, type ApiKeyScope, type StoredApiKeyScope };

export interface IApiKey extends Document {
  name: string;
  keyPrefix: string;
  keyHash: string;
  scopes: StoredApiKeyScope[];
  channelId: Types.ObjectId;
  expiresAt: Date;
  revokedAt?: Date | null;
  lastUsedAt?: Date | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ApiKeySchema = new Schema<IApiKey>(
  {
    name: { type: String, required: true, trim: true },
    keyPrefix: { type: String, required: true, index: true },
    keyHash: { type: String, required: true, unique: true, index: true, select: false },
    scopes: {
      type: [String],
      enum: ALL_API_KEY_SCOPES,
      required: true,
      default: [],
    },
    channelId: {
      type: Schema.Types.ObjectId,
      ref: "PlatformAccount",
      required: true,
      index: true,
    },
    expiresAt: { type: Date, required: true, index: true },
    revokedAt: { type: Date, default: null },
    lastUsedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

export const ApiKey: Model<IApiKey> =
  (mongoose.models.ApiKey as Model<IApiKey>) ||
  mongoose.model<IApiKey>("ApiKey", ApiKeySchema);
