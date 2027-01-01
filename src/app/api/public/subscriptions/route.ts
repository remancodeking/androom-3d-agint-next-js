import { NextResponse, type NextRequest } from "next/server";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  getOptionalSession,
  serializePublicProfile,
  serializePublicVideo,
} from "@/lib/public-platform";
import { ChannelSubscription, CreatorProfile, PublicPlaylist, PublicVideo } from "@/models";

export async function GET(request: NextRequest) {
  const session = await getOptionalSession(request);
  if (!session?.sub) {
    return NextResponse.json({ authenticated: false, channels: [], shorts: [], videos: [] });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ authenticated: true, channels: [], shorts: [], videos: [] });
  }

  await connectDB();

  const subs = await ChannelSubscription.find({ subscriberUserId: session.sub })
    .sort({ createdAt: -1 })
    .lean();

  if (subs.length === 0) {
    return NextResponse.json({ authenticated: true, channels: [], shorts: [], videos: [] });
  }

  const channelIds = subs.map((s) => s.channelId);

  const [channels, recentVideos] = await Promise.all([
    CreatorProfile.find({ _id: { $in: channelIds } }).lean(),
    PublicVideo.find({
      profileId: { $in: channelIds },
      isPublic: true,
      status: "published",
    })
      .sort({ createdAt: -1 })
      .limit(48)
      .lean(),
  ]);

  const channelMap = new Map(channels.map((c) => [c._id.toString(), c]));
  const playlistIds = Array.from(
    new Set(recentVideos.map((v) => v.playlistId?.toString()).filter((id): id is string => Boolean(id))),
  );
  const playlists = playlistIds.length
    ? await PublicPlaylist.find({ _id: { $in: playlistIds }, isPublic: true })
        .select("_id title description")
        .lean()
    : [];
  const playlistMap = new Map(playlists.map((p) => [p._id.toString(), p]));

  const serializedVideos = recentVideos.map((v) =>
    serializePublicVideo(
      v,
      channelMap.get(v.profileId.toString()) || null,
      v.playlistId ? playlistMap.get(v.playlistId.toString()) || null : null,
    ),
  );

  return NextResponse.json({
    authenticated: true,
    channels: channels.map((c) => serializePublicProfile(c)),
    shorts: serializedVideos.filter((v) => v.videoType === "short"),
    videos: serializedVideos.filter((v) => v.videoType !== "short"),
  });
}
