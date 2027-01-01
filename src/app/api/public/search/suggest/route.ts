import { NextResponse, type NextRequest } from "next/server";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { resolvePublicMediaUrl } from "@/lib/public-platform";
import { CreatorProfile, PublicVideo } from "@/models";

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") || "").trim();
  if (!q || !isDatabaseConfigured()) {
    return NextResponse.json({ channels: [], items: [], queries: [] });
  }

  await connectDB();
  const rx = new RegExp(escapeRegex(q), "i");

  const [channels, videos] = await Promise.all([
    CreatorProfile.find({
      $or: [{ displayName: rx }, { handle: rx }, { bio: rx }],
    })
      .select("_id handle displayName bio avatarUrl avatarR2Key subscribersCount")
      .sort({ subscribersCount: -1, createdAt: -1 })
      .limit(5)
      .lean(),
    PublicVideo.find({
      isPublic: true,
      status: "published",
      $or: [{ title: rx }, { articleContent: rx }],
    })
      .select(
        "_id slug title videoType videoUrl r2VideoKey thumbnailUrl thumbnailR2Key viewsCount profileId",
      )
      .sort({ viewsCount: -1, createdAt: -1 })
      .limit(8)
      .lean(),
  ]);

  const profileIds = Array.from(new Set(videos.map((v) => v.profileId.toString())));
  const profiles = profileIds.length
    ? await CreatorProfile.find({ _id: { $in: profileIds } })
        .select("_id handle displayName")
        .lean()
    : [];
  const profileMap = new Map(profiles.map((p) => [p._id.toString(), p]));

  const serializedChannels = channels.map((c) => ({
    id: c._id.toString(),
    handle: c.handle,
    displayName: c.displayName,
    bio: c.bio || "",
    avatarUrl: resolvePublicMediaUrl(c.avatarUrl || "", c.avatarR2Key || ""),
    subscribersCount: Number(c.subscribersCount || 0),
  }));

  const serializedItems = videos.map((v) => {
    const creator = profileMap.get(v.profileId.toString());
    return {
      id: v._id.toString(),
      slug: v.slug,
      title: v.title,
      videoType: v.videoType === "short" ? ("short" as const) : ("video" as const),
      videoUrl: resolvePublicMediaUrl(v.videoUrl || "", v.r2VideoKey || "", v.slug),
      thumbnailUrl: resolvePublicMediaUrl(v.thumbnailUrl || "", v.thumbnailR2Key || "", v.slug),
      viewsCount: Number(v.viewsCount || 0),
      creatorName: creator?.displayName || "",
      creatorHandle: creator?.handle || "",
    };
  });

  const queries = Array.from(
    new Set([
      ...serializedChannels.map((c) => c.displayName),
      ...serializedItems.map((v) => v.title),
    ]),
  ).slice(0, 6);

  return NextResponse.json({
    channels: serializedChannels,
    items: serializedItems,
    queries,
  });
}
