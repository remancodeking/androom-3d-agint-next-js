import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface IDriveChannelFolderMapping {
  channelId: string;
  slug: string;
  name: string;
  platform: "vidbrix" | "youtube" | "facebook" | "tiktok";
  language: string;
  folderId: string;
  pendingFolderId: string;
  completedFolderId: string;
}

export interface IGoogleDriveConnection extends Document {
  userId: Types.ObjectId;
  connected: boolean;
  googleEmail: string;
  accessToken?: string;
  refreshToken?: string;
  tokenExpiresAt?: Date | null;
  scope: string;

  // Root & core folder IDs
  rootFolderId: string;
  aiFolderId: string;
  automationFolderId: string;
  channelsFolderId: string;
  publicVideosFolderId: string;
  publicVideosPublishedFolderId: string;

  // Core file IDs
  stateFileId: string;
  commandsFileId: string;
  commandsSheetId: string;
  logsFileId: string;
  geminiPromptFileId: string;
  antigravityPromptFileId: string;
  defaultTemplatesFileId: string;
  publicVideoTemplateFileId: string;

  // Dynamic per-channel Drive folder mappings (strictly owned by this user)
  channelFolders: IDriveChannelFolderMapping[];

  // Google Drive changes.watch webhook state
  webhookChannelId: string;
  webhookResourceId: string;
  webhookToken: string;
  webhookExpiration?: Date | null;
  startPageToken: string;

  // Sync, loop protection & idempotency
  lastSyncedAt?: Date | null;
  lastAppWriteAt?: Date | null;
  processingLockUntil?: Date | null;
  lastProcessedCommandIds: string[];
  lastError?: string | null;

  createdAt: Date;
  updatedAt: Date;
}

const DriveChannelFolderSchema = new Schema<IDriveChannelFolderMapping>(
  {
    channelId: { type: String, required: true },
    slug: { type: String, required: true },
    name: { type: String, required: true },
    platform: {
      type: String,
      enum: ["vidbrix", "youtube", "facebook", "tiktok"],
      default: "vidbrix",
    },
    language: { type: String, default: "en" },
    folderId: { type: String, required: true },
    pendingFolderId: { type: String, required: true },
    completedFolderId: { type: String, required: true },
  },
  { _id: false },
);

const GoogleDriveConnectionSchema = new Schema<IGoogleDriveConnection>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true,
    },
    connected: { type: Boolean, default: false, index: true },
    googleEmail: { type: String, default: "", trim: true },
    accessToken: { type: String, select: false },
    refreshToken: { type: String, select: false },
    tokenExpiresAt: { type: Date, default: null },
    scope: { type: String, default: "" },

    rootFolderId: { type: String, default: "" },
    aiFolderId: { type: String, default: "" },
    automationFolderId: { type: String, default: "" },
    channelsFolderId: { type: String, default: "" },
    publicVideosFolderId: { type: String, default: "" },
    publicVideosPublishedFolderId: { type: String, default: "" },

    stateFileId: { type: String, default: "" },
    commandsFileId: { type: String, default: "" },
    commandsSheetId: { type: String, default: "" },
    logsFileId: { type: String, default: "" },
    geminiPromptFileId: { type: String, default: "" },
    antigravityPromptFileId: { type: String, default: "" },
    defaultTemplatesFileId: { type: String, default: "" },
    publicVideoTemplateFileId: { type: String, default: "" },

    channelFolders: { type: [DriveChannelFolderSchema], default: [] },

    webhookChannelId: { type: String, default: "", index: true },
    webhookResourceId: { type: String, default: "" },
    webhookToken: { type: String, default: "", select: false },
    webhookExpiration: { type: Date, default: null },
    startPageToken: { type: String, default: "" },

    lastSyncedAt: { type: Date, default: null },
    lastAppWriteAt: { type: Date, default: null },
    processingLockUntil: { type: Date, default: null },
    lastProcessedCommandIds: { type: [String], default: [] },
    lastError: { type: String, default: null },
  },
  { timestamps: true },
);

export const GoogleDriveConnection: Model<IGoogleDriveConnection> =
  (mongoose.models.GoogleDriveConnection as Model<IGoogleDriveConnection>) ||
  mongoose.model<IGoogleDriveConnection>(
    "GoogleDriveConnection",
    GoogleDriveConnectionSchema,
    "google_drive_connections",
  );
