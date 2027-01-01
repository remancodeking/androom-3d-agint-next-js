import { NextResponse, type NextRequest } from "next/server";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { getOptionalSession } from "@/lib/public-platform";
import { PublicVideo, PublicVideoInteraction } from "@/models";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ liked: false, saved: false, likesCount: 0 });
  }

  await connectDB();
  const { slug } = await context.params;
  const video = await PublicVideo.findOne({
    slug: decodeURIComponent(slug || "").trim().toLowerCase(),
    status: { $in: ["published", "unlisted"] },
  })
    .select("_id likesCount commentsCount")
    .lean();

  if (!video) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }

  const session = await getOptionalSession(request);
  if (!session?.sub) {
    return NextResponse.json({
      authenticated: false,
      liked: false,
      saved: false,
      likesCount: Number(video.likesCount || 0),
      commentsCount: Number(video.commentsCount || 0),
    });
  }

  const interaction = await PublicVideoInteraction.findOne({
    userId: session.sub,
    videoId: video._id,
  }).lean();

  return NextResponse.json({
    authenticated: true,
    liked: Boolean(interaction?.liked),
    saved: Boolean(interaction?.saved),
    likesCount: Number(video.likesCount || 0),
    commentsCount: Number(video.commentsCount || 0),
  });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const session = await getOptionalSession(request);
  if (!session?.sub) {
    return NextResponse.json(
      { error: "Please sign in to like or save videos.", authRequired: true },
      { status: 401 },
    );
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  await connectDB();
  const { slug } = await context.params;
  const video = await PublicVideo.findOne({
    slug: decodeURIComponent(slug || "").trim().toLowerCase(),
    status: { $in: ["published", "unlisted"] },
  });

  if (!video) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    action?: "like" | "save";
  };
  if (body.action !== "like" && body.action !== "save") {
    return NextResponse.json({ error: "Action must be 'like' or 'save'." }, { status: 400 });
  }

  let interaction = await PublicVideoInteraction.findOne({
    userId: session.sub,
    videoId: video._id,
  });

  if (!interaction) {
    interaction = await PublicVideoInteraction.create({
      userId: session.sub,
      videoId: video._id,
      liked: false,
      saved: false,
    });
  }

  if (body.action === "like") {
    const nextLiked = !interaction.liked;
    interaction.liked = nextLiked;
    await interaction.save();

    video.likesCount = Math.max(0, Number(video.likesCount || 0) + (nextLiked ? 1 : -1));
    await video.save();
  } else {
    interaction.saved = !interaction.saved;
    await interaction.save();
  }

  return NextResponse.json({
    ok: true,
    liked: interaction.liked,
    saved: interaction.saved,
    likesCount: Number(video.likesCount || 0),
  });
}
