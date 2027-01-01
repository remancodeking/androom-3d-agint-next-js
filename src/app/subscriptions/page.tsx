import { cookies } from "next/headers";
import { SubscriptionsClient } from "@/components/public/SubscriptionsClient";
import type { NavbarUser } from "@/components/public/PublicNavbar";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { serializePublicProfile, serializePublicVideo } from "@/lib/public-platform";
import { ChannelSubscription, CreatorProfile, PublicPlaylist, PublicVideo, User } from "@/models";

export const dynamic = "force-dynamic";

export default async function SubscriptionsPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;

  let initialUser: NavbarUser | null = null;
  let channels: ReturnType<typeof serializePublicProfile>[] = [];
  let shorts: ReturnType<typeof serializePublicVideo>[] = [];
  let videos: ReturnType<typeof serializePublicVideo>[] = [];

  if (session?.sub && isDatabaseConfigured()) {
    try {
      await connectDB();
      const user = await User.findById(session.sub).select("name email role avatarUrl").lean();
      if (user) {
        initialUser = {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          role: user.role === "admin" ? "admin" : "user",
          avatarUrl: user.avatarUrl || "",
        };
      }

      const subs = await ChannelSubscription.find({ subscriberUserId: session.sub })
        .sort({ createdAt: -1 })
        .lean();

      if (subs.length > 0) {
        const channelIds = subs.map((s) => s.channelId);
        const [channelDocs, videoDocs] = await Promise.all([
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

        const channelMap = new Map(channelDocs.map((c) => [c._id.toString(), c]));
        const playlistIds = Array.from(
          new Set(
            videoDocs.map((v) => v.playlistId?.toString()).filter((id): id is string => Boolean(id)),
          ),
        );
        const playlists = playlistIds.length
          ? await PublicPlaylist.find({ _id: { $in: playlistIds }, isPublic: true })
              .select("_id title description")
              .lean()
          : [];
        const playlistMap = new Map(playlists.map((p) => [p._id.toString(), p]));

        channels = channelDocs.map((c) => serializePublicProfile(c));
        const allSerialized = videoDocs.map((v) =>
          serializePublicVideo(
            v,
            channelMap.get(v.profileId.toString()) || null,
            v.playlistId ? playlistMap.get(v.playlistId.toString()) || null : null,
          ),
        );
        shorts = allSerialized.filter((v) => v.videoType === "short");
        videos = allSerialized.filter((v) => v.videoType !== "short");
      }
    } catch (error) {
      console.error("[SubscriptionsPage] load error:", error);
    }
  }

  return (
    <SubscriptionsClient
      initialUser={initialUser}
      channels={channels}
      shorts={shorts}
      videos={videos}
    />
  );
}
