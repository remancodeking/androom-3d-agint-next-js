import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface IChannelSubscription extends Document {
  subscriberUserId: Types.ObjectId;
  channelId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ChannelSubscriptionSchema = new Schema<IChannelSubscription>(
  {
    subscriberUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    channelId: {
      type: Schema.Types.ObjectId,
      ref: "CreatorProfile",
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
    collection: "channel_subscriptions",
  },
);

ChannelSubscriptionSchema.index({ subscriberUserId: 1, channelId: 1 }, { unique: true });

export const ChannelSubscription: Model<IChannelSubscription> =
  (mongoose.models.ChannelSubscription as Model<IChannelSubscription>) ||
  mongoose.model<IChannelSubscription>("ChannelSubscription", ChannelSubscriptionSchema);
