import { cookies } from "next/headers";
import { PublicHomeClient } from "@/components/public/PublicHomeClient";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { resolveLiveNavbarUser, serializePublicVideo } from "@/lib/public-platform";
import { CreatorProfile, PublicPlaylist, PublicVideo } from "@/models";

export const dynamic = "force-dynamic";

const INITIAL_VIDEOS_LIMIT = 12;
const INITIAL_SHORTS_LIMIT = 10;

export default async function HomePage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;

  if (!isDatabaseConfigured()) {
    const fallbackUser = session
      ? {
          id: session.sub,
          name: session.name || "Creator",
          email: session.email || "",
          role: session.role === "admin" ? ("admin" as const) : ("user" as const),
        }
      : null;
    return (
      <PublicHomeClient
        initialUser={fallbackUser}
        initialVideos={[]}
        initialVideosHasMore={false}
        initialShorts={[]}
        initialShortsHasMore={false}
      />
    );
  }

  await connectDB();
  const initialUser = await resolveLiveNavbarUser(session);

  // STRICT REAL-DATA QUERY: Zero dummy/seeded videos — ONLY real published videos & Shorts
  const videoFilter = {
    isPublic: true,
    status: "published",
    $or: [{ videoType: "video" }, { videoType: { $exists: false } }],
  };
  const shortFilter = {
    isPublic: true,
    status: "published",
    videoType: "short",
  };

  const [totalVideos, videosRaw, totalShorts, shortsRaw] = await Promise.all([
    PublicVideo.countDocuments(videoFilter),
    PublicVideo.find(videoFilter).sort({ createdAt: -1 }).limit(INITIAL_VIDEOS_LIMIT).lean(),
    PublicVideo.countDocuments(shortFilter),
    PublicVideo.find(shortFilter).sort({ createdAt: -1 }).limit(INITIAL_SHORTS_LIMIT).lean(),
  ]);

  const combined = [...videosRaw, ...shortsRaw];
  const profileIds = Array.from(new Set(combined.map((v) => v.profileId.toString())));
  const playlistIds = Array.from(
    new Set(combined.filter((v) => v.playlistId).map((v) => v.playlistId!.toString())),
  );

  const [profiles, playlists] = await Promise.all([
    profileIds.length > 0 ? CreatorProfile.find({ _id: { $in: profileIds } }).lean() : [],
    playlistIds.length > 0
      ? PublicPlaylist.find({ _id: { $in: playlistIds }, isPublic: true }).lean()
      : [],
  ]);

  const profileMap = new Map(profiles.map((p) => [p._id.toString(), p]));
  const playlistMap = new Map(playlists.map((pl) => [pl._id.toString(), pl]));

  const initialVideos = videosRaw.map((v) =>
    serializePublicVideo(
      v,
      profileMap.get(v.profileId.toString()) || null,
      v.playlistId ? playlistMap.get(v.playlistId.toString()) || null : null,
    ),
  );
  const initialShorts = shortsRaw.map((s) =>
    serializePublicVideo(
      s,
      profileMap.get(s.profileId.toString()) || null,
      s.playlistId ? playlistMap.get(s.playlistId.toString()) || null : null,
    ),
  );

  return (
    <PublicHomeClient
      initialUser={initialUser}
      initialVideos={initialVideos}
      initialVideosHasMore={totalVideos > initialVideos.length}
      initialShorts={initialShorts}
      initialShortsHasMore={totalShorts > initialShorts.length}
    />
  );
}
