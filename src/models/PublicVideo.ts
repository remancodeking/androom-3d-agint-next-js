import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export type PublicVideoStatus = "draft" | "published" | "unlisted";
export type PublicVideoType = "video" | "short";
export type PublicAspectRatio = "16:9" | "9:16" | "1:1";
export type SitemapStatus = "pending_approval" | "approved" | "rejected";
export type IndexingStatus =
  | "pending_approval"
  | "approved"
  | "submitted"
  | "indexed"
  | "failed";

export interface IPublicVideoFaq {
  question: string;
  answer: string;
}

export interface IPublicVideo extends Document {
  userId: Types.ObjectId;
  profileId: Types.ObjectId;
  slug: string;
  title: string;
  metaTitle: string;
  metaDescription: string;
  language: string;
  category: string;
  tags: string[];
  thumbnailAlt: string;
  faq: IPublicVideoFaq[];
  sourceVideoId: string;
  articleContent: string;
  videoType: PublicVideoType;
  aspectRatio: PublicAspectRatio;
  r2VideoKey: string;
  videoUrl: string;
  thumbnailUrl: string;
  thumbnailR2Key: string;
  durationSec: number;
  playlistId: Types.ObjectId | null;
  playlistOrder: number;
  status: PublicVideoStatus;
  isPublic: boolean;
  sitemapStatus: SitemapStatus;
  inSitemap: boolean;
  sitemapRequestedAt: Date | null;
  sitemapReviewedAt: Date | null;
  sitemapReviewedBy: Types.ObjectId | null;
  sitemapAdminNote: string;
  indexingStatus: IndexingStatus;
  lastIndexedAt: Date | null;
  lastGscError: string;
  viewsCount: number;
  likesCount: number;
  commentsCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const PublicVideoSchema = new Schema<IPublicVideo>(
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
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    title: { type: String, required: true, trim: true },
    metaTitle: { type: String, default: "", trim: true },
    metaDescription: { type: String, default: "", trim: true },
    language: { type: String, default: "en", trim: true },
    category: { type: String, default: "", trim: true },
    tags: { type: [String], default: [] },
    thumbnailAlt: { type: String, default: "", trim: true },
    faq: {
      type: [
        {
          question: { type: String, default: "", trim: true },
          answer: { type: String, default: "", trim: true },
        },
      ],
      default: [],
      _id: false,
    },
    sourceVideoId: { type: String, default: "", trim: true, index: true },
    articleContent: { type: String, default: "" },
    videoType: {
      type: String,
      enum: ["video", "short"],
      default: "video",
      index: true,
    },
    aspectRatio: {
      type: String,
      enum: ["16:9", "9:16", "1:1"],
      default: "16:9",
    },
    r2VideoKey: { type: String, default: "", trim: true },
    videoUrl: { type: String, default: "", trim: true },
    thumbnailUrl: { type: String, default: "", trim: true },
    thumbnailR2Key: { type: String, default: "", trim: true },
    durationSec: { type: Number, default: 0, min: 0 },
    playlistId: {
      type: Schema.Types.ObjectId,
      ref: "PublicPlaylist",
      default: null,
      index: true,
    },
    playlistOrder: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ["draft", "published", "unlisted"],
      default: "draft",
      index: true,
    },
    isPublic: { type: Boolean, default: false, index: true },
    sitemapStatus: {
      type: String,
      enum: ["pending_approval", "approved", "rejected"],
      default: "pending_approval",
      index: true,
    },
    inSitemap: { type: Boolean, default: false, index: true },
    sitemapRequestedAt: { type: Date, default: () => new Date() },
    sitemapReviewedAt: { type: Date, default: null },
    sitemapReviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    sitemapAdminNote: { type: String, default: "", trim: true, maxlength: 600 },
    indexingStatus: {
      type: String,
      enum: ["pending_approval", "approved", "submitted", "indexed", "failed"],
      default: "pending_approval",
      index: true,
    },
    lastIndexedAt: { type: Date, default: null },
    lastGscError: { type: String, default: "", trim: true, maxlength: 1000 },
    viewsCount: { type: Number, default: 0, min: 0 },
    likesCount: { type: Number, default: 0, min: 0 },
    commentsCount: { type: Number, default: 0, min: 0 },
  },
  {
    timestamps: true,
    collection: "public_videos",
  },
);

PublicVideoSchema.index({ isPublic: 1, status: 1, videoType: 1, createdAt: -1 });
PublicVideoSchema.index({ isPublic: 1, status: 1, sitemapStatus: 1, inSitemap: 1 });
PublicVideoSchema.index({ profileId: 1, isPublic: 1, status: 1 });
PublicVideoSchema.index({ playlistId: 1, playlistOrder: 1, createdAt: 1 });

export const PublicVideo: Model<IPublicVideo> =
  (mongoose.models.PublicVideo as Model<IPublicVideo>) ||
  mongoose.model<IPublicVideo>("PublicVideo", PublicVideoSchema);
