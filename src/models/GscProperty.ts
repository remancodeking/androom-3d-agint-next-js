import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface IGscProperty extends Document {
  siteUrl: string;
  label: string;
  defaultSitemapUrl: string;
  isPrimary: boolean;
  addedByUserId: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const GscPropertySchema = new Schema<IGscProperty>(
  {
    siteUrl: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    label: { type: String, default: "", trim: true },
    defaultSitemapUrl: { type: String, default: "", trim: true },
    isPrimary: { type: Boolean, default: false },
    addedByUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  {
    timestamps: true,
    collection: "gsc_properties",
  },
);

export const GscProperty: Model<IGscProperty> =
  (mongoose.models.GscProperty as Model<IGscProperty>) ||
  mongoose.model<IGscProperty>("GscProperty", GscPropertySchema);
