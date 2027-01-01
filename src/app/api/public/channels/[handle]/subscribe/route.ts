import { NextResponse, type NextRequest } from "next/server";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { getOptionalSession, sanitizeHandle } from "@/lib/public-platform";
import { ChannelSubscription, CreatorProfile } from "@/models";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ handle: string }> },
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ subscribed: false, subscribersCount: 0 });
  }

  await connectDB();
  const { handle: rawHandle } = await context.params;
  const handle = sanitizeHandle(decodeURIComponent(rawHandle || ""), "");
  if (!handle) {
    return NextResponse.json({ error: "Channel not found." }, { status: 404 });
  }

  const channel = await CreatorProfile.findOne({ handle })
    .select("_id subscribersCount")
    .lean();
  if (!channel) {
    return NextResponse.json({ error: "Channel not found." }, { status: 404 });
  }

  const session = await getOptionalSession(request);
  const [subscribersCount, existingSub] = await Promise.all([
    ChannelSubscription.countDocuments({ channelId: channel._id }),
    session?.sub
      ? ChannelSubscription.findOne({
          subscriberUserId: session.sub,
          channelId: channel._id,
        })
          .select("_id")
          .lean()
      : Promise.resolve(null),
  ]);

  return NextResponse.json({
    channelId: channel._id.toString(),
    subscribed: Boolean(existingSub),
    subscribersCount,
  });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ handle: string }> },
) {
  const session = await getOptionalSession(request);
  if (!session?.sub) {
    return NextResponse.json(
      { error: "Please sign in to subscribe to channels.", authRequired: true },
      { status: 401 },
    );
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  await connectDB();
  const { handle: rawHandle } = await context.params;
  const handle = sanitizeHandle(decodeURIComponent(rawHandle || ""), "");
  const channel = await CreatorProfile.findOne({ handle });
  if (!channel) {
    return NextResponse.json({ error: "Channel not found." }, { status: 404 });
  }

  const existing = await ChannelSubscription.findOne({
    subscriberUserId: session.sub,
    channelId: channel._id,
  });

  let subscribed = false;
  if (existing) {
    await ChannelSubscription.deleteOne({ _id: existing._id });
    subscribed = false;
  } else {
    try {
      await ChannelSubscription.create({
        subscriberUserId: session.sub,
        channelId: channel._id,
      });
    } catch {
      // Ignore concurrent duplicate insert
    }
    subscribed = true;
  }

  const subscribersCount = await ChannelSubscription.countDocuments({ channelId: channel._id });
  channel.subscribersCount = subscribersCount;
  await channel.save();

  return NextResponse.json({
    ok: true,
    channelId: channel._id.toString(),
    subscribed,
    subscribersCount,
  });
}
