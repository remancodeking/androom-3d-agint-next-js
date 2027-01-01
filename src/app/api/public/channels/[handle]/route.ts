import { NextResponse, type NextRequest } from "next/server";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  serializePublicProfile,
  serializePublicVideo,
} from "@/lib/public-platform";
import { CreatorProfile, ProfileVisitor, PublicPlaylist, PublicVideo } from "@/models";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ handle: string }> },
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  await connectDB();

  const { handle } = await context.params;
  const cleanHandle = decodeURIComponent(handle || "")
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();

  if (!cleanHandle) {
    return NextResponse.json({ error: "Missing creator handle." }, { status: 400 });
  }

  const profile = await CreatorProfile.findOne({ handle: cleanHandle }).lean();
  if (!profile) {
    return NextResponse.json({ error: "Creator channel not found." }, { status: 404 });
  }

  // STRICT PUBLIC FILTER: ONLY published & isPublic = true videos and public playlists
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
      videos: items,
    };
  });

  const totalViews = videos.reduce((sum, v) => sum + Number(v.viewsCount || 0), 0);

  return NextResponse.json({
    profile: serializePublicProfile(profile),
    stats: {
      publicVideosCount: videos.length,
      publicPlaylistsCount: playlists.length,
      totalViews,
      totalVisitors,
    },
    videos: serializedVideos,
    playlists: serializedPlaylists,
  });
}
