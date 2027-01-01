import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export type OtpActionType =
  | "account_verify"
  | "password_reset"
  | "delete_video"
  | "disconnect_channel"
  | "create_api_key";

export interface IOtpChallenge extends Document {
  userId: Types.ObjectId;
  email: string;
  action: OtpActionType;
  targetId: string;
  codeHash: string;
  attempts: number;
  expiresAt: Date;
  consumedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const OtpChallengeSchema = new Schema<IOtpChallenge>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    action: {
      type: String,
      enum: ["account_verify", "password_reset", "delete_video", "disconnect_channel", "create_api_key"],
      required: true,
      index: true,
    },
    targetId: { type: String, default: "" },
    codeHash: { type: String, required: true, select: false },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    consumedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

export const OtpChallenge: Model<IOtpChallenge> =
  (mongoose.models.OtpChallenge as Model<IOtpChallenge>) ||
  mongoose.model<IOtpChallenge>("OtpChallenge", OtpChallengeSchema);
