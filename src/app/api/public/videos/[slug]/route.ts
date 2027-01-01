import { NextResponse, type NextRequest } from "next/server";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  getOptionalSession,
  serializePublicProfile,
  serializePublicVideo,
} from "@/lib/public-platform";
import { CreatorProfile, PublicPlaylist, PublicVideo } from "@/models";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  await connectDB();

  const { slug } = await context.params;
  const cleanSlug = (slug || "").trim().toLowerCase();
  if (!cleanSlug) {
    return NextResponse.json({ error: "Missing video slug." }, { status: 400 });
  }

  const video = await PublicVideo.findOne({ slug: cleanSlug }).lean();
  if (!video) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }

  // STRICT MULTI-TENANT CHECK: Drafts are ONLY visible to their authenticated owner
  if (video.status === "draft") {
    const session = await getOptionalSession(request);
    if (!session || session.sub !== video.userId.toString()) {
      return NextResponse.json({ error: "Video not found." }, { status: 404 });
    }
  }

  const [creator, playlist] = await Promise.all([
    CreatorProfile.findById(video.profileId).lean(),
    video.playlistId
      ? PublicPlaylist.findOne({ _id: video.playlistId, isPublic: true }).lean()
      : null,
  ]);

  // If this video belongs to a public playlist, load the ordered playlist queue (published only)
  const playlistVideos = playlist
    ? await PublicVideo.find({
        playlistId: playlist._id,
        isPublic: true,
        status: "published",
      })
        .sort({ playlistOrder: 1, createdAt: 1 })
        .limit(50)
        .lean()
    : [];

  // Load recommended / standalone public videos excluding current video and current playlist items
  const excludeIds = [video._id, ...playlistVideos.map((v) => v._id)];
  const recommendedRaw = await PublicVideo.find({
    _id: { $nin: excludeIds },
    isPublic: true,
    status: "published",
  })
    .sort({ viewsCount: -1, createdAt: -1 })
    .limit(12)
    .lean();

  const extraProfileIds = Array.from(
    new Set(recommendedRaw.map((v) => v.profileId.toString())),
  );
  const extraProfiles = extraProfileIds.length
    ? await CreatorProfile.find({ _id: { $in: extraProfileIds } }).lean()
    : [];
  const profileMap = new Map(extraProfiles.map((p) => [p._id.toString(), p]));
  if (creator) profileMap.set(creator._id.toString(), creator);

  return NextResponse.json({
    video: serializePublicVideo(video, creator, playlist),
    playlist: playlist
      ? {
          id: playlist._id.toString(),
          title: playlist.title,
          description: playlist.description || "",
          creator: creator ? serializePublicProfile(creator) : null,
          videos: playlistVideos.map((pv) => serializePublicVideo(pv, creator, playlist)),
        }
      : null,
    recommended: recommendedRaw.map((rv) =>
      serializePublicVideo(rv, profileMap.get(rv.profileId.toString()) || null, null),
    ),
  });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  await connectDB();
  const { slug } = await context.params;
  const cleanSlug = (slug || "").trim().toLowerCase();

  const body = (await request.json().catch(() => ({}))) as { action?: string };
  if (body.action !== "like" && body.action !== "unlike") {
    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  }

  const delta = body.action === "unlike" ? -1 : 1;
  const updated = await PublicVideo.findOneAndUpdate(
    { slug: cleanSlug, status: { $in: ["published", "unlisted"] } },
    { $inc: { likesCount: delta } },
    { new: true },
  );

  if (!updated) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }

  if (updated.likesCount < 0) {
    updated.likesCount = 0;
    await updated.save();
  }

  return NextResponse.json({ ok: true, likesCount: updated.likesCount });
}
