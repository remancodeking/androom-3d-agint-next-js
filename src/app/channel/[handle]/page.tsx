import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { ChannelProfileClient } from "@/components/public/ChannelProfileClient";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  serializePublicProfile,
  serializePublicVideo,
} from "@/lib/public-platform";
import { CreatorProfile, ProfileVisitor, PublicPlaylist, PublicVideo } from "@/models";

export const dynamic = "force-dynamic";

export default async function ChannelPage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  if (!isDatabaseConfigured()) notFound();

  const { handle } = await params;
  const cleanHandle = decodeURIComponent(handle || "")
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();
  if (!cleanHandle) notFound();

  const cookieStore = await cookies();
  const token = cookieStore.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;

  const initialUser = session
    ? {
        id: session.sub,
        name: session.name || "Creator",
        email: session.email || "",
        role: session.role === "admin" ? ("admin" as const) : ("user" as const),
      }
    : null;

  await connectDB();

  const profile = await CreatorProfile.findOne({ handle: cleanHandle }).lean();
  if (!profile) notFound();

  // STRICT PUBLIC FILTER: ONLY published & isPublic = true items
  const [videos, playlists, totalVisitors] = await Promise.all([
    PublicVideo.find({
      profileId: profile._id,
      isPublic: true,
      status: "published",
    })
      .sort({ createdAt: -1 })
      .lean(),
    PublicPlaylist.find({
      profileId: profile._id,
      isPublic: true,
    })
      .sort({ createdAt: -1 })
      .lean(),
    ProfileVisitor.countDocuments({ profileId: profile._id }),
  ]);

  const playlistMap = new Map(playlists.map((pl) => [pl._id.toString(), pl]));
  const serializedVideos = videos.map((v) =>
    serializePublicVideo(
      v,
      profile,
      v.playlistId ? playlistMap.get(v.playlistId.toString()) || null : null,
    ),
  );

  const serializedPlaylists = playlists.map((pl) => {
    const items = serializedVideos
      .filter((v) => v.playlistId === pl._id.toString())
      .sort((a, b) => a.playlistOrder - b.playlistOrder);
    return {
      id: pl._id.toString(),
      title: pl.title,
      description: pl.description || "",
      videoCount: items.length,
      coverThumbnail: items[0]?.thumbnailUrl || "",
      firstVideoSlug: items[0]?.slug || null,
    };
  });

  const totalViews = videos.reduce((sum, v) => sum + Number(v.viewsCount || 0), 0);

  return (
    <ChannelProfileClient
      initialUser={initialUser}
      profile={serializePublicProfile(profile)}
      stats={{
        publicVideosCount: videos.length,
        publicPlaylistsCount: playlists.length,
        totalViews,
        totalVisitors,
      }}
      videos={serializedVideos}
      playlists={serializedPlaylists}
    />
  );
}
