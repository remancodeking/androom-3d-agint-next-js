import mongoose, { Schema, type Document, type Model } from "mongoose";

export type UserRole = "admin" | "user";
export type AccountStatus = "active" | "suspended";

export interface IUser extends Document {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  accountStatus: AccountStatus;
  lastActiveAt?: Date | null;
  deleteVideoOtpVerifiedUntil?: Date | null;
  avatarUrl?: string;
  emailVerified?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ["admin", "user"], default: "user", index: true },
    accountStatus: {
      type: String,
      enum: ["active", "suspended"],
      default: "active",
      index: true,
    },
    lastActiveAt: { type: Date, default: null },
    deleteVideoOtpVerifiedUntil: { type: Date, default: null },
    avatarUrl: { type: String, default: "" },
    emailVerified: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const User: Model<IUser> =
  (mongoose.models.User as Model<IUser>) || mongoose.model<IUser>("User", UserSchema);
