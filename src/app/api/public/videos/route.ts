import { NextResponse, type NextRequest } from "next/server";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  getOptionalSession,
  serializePublicProfile,
  serializePublicVideo,
} from "@/lib/public-platform";
import {
  CreatorProfile,
  PublicPlaylist,
  PublicVideo,
  PublicVideoInteraction,
} from "@/models";

export async function GET(request: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({
      items: [],
      videos: [],
      playlists: [],
      creators: [],
      page: 1,
      nextPage: null,
      hasMore: false,
      total: 0,
    });
  }

  await connectDB();

  const search = (request.nextUrl.searchParams.get("search") || "").trim();
  const typeParam = (request.nextUrl.searchParams.get("type") || "all").trim().toLowerCase();
  const playlistId = (request.nextUrl.searchParams.get("playlistId") || "").trim();
  const handle = (request.nextUrl.searchParams.get("handle") || "").trim().toLowerCase();
  const page = Math.max(1, Number(request.nextUrl.searchParams.get("page") || 1) || 1);
  const limit = Math.min(48, Math.max(1, Number(request.nextUrl.searchParams.get("limit") || 12) || 12));
  const skip = (page - 1) * limit;

  // STRICT PUBLIC FILTER: ONLY real videos explicitly published by creators
  const filter: Record<string, unknown> = {
    isPublic: true,
    status: "published",
  };

  if (typeParam === "short") {
    filter.videoType = "short";
  } else if (typeParam === "video") {
    filter.$or = [{ videoType: "video" }, { videoType: { $exists: false } }];
  }

  if (playlistId && /^[a-f\d]{24}$/i.test(playlistId)) {
    filter.playlistId = playlistId;
  }

  if (handle) {
    const creatorDoc = await CreatorProfile.findOne({ handle }).select("_id").lean();
    if (!creatorDoc) {
      return NextResponse.json({
        items: [],
        videos: [],
        playlists: [],
        creators: [],
        page,
        nextPage: null,
        hasMore: false,
        total: 0,
      });
    }
    filter.profileId = creatorDoc._id;
  }

  if (search) {
    const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const matchingCreators = await CreatorProfile.find({
      $or: [{ displayName: rx }, { handle: rx }],
    })
      .select("_id")
      .lean();
    const matchingCreatorIds = matchingCreators.map((c) => c._id);

    const searchOr: Array<Record<string, unknown>> = [
      { title: rx },
      { articleContent: rx },
    ];
    if (matchingCreatorIds.length > 0) {
      searchOr.push({ profileId: { $in: matchingCreatorIds } });
    }

    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchOr }];
      delete filter.$or;
    } else {
      filter.$or = searchOr;
    }
  }

  const [total, videos, session] = await Promise.all([
    PublicVideo.countDocuments(filter),
    PublicVideo.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    getOptionalSession(request),
  ]);

  const profileIds = Array.from(new Set(videos.map((v) => v.profileId.toString())));
  const playlistIds = Array.from(
    new Set(videos.filter((v) => v.playlistId).map((v) => v.playlistId!.toString())),
  );
  const videoIds = videos.map((v) => v._id);

  const [profiles, playlists, userInteractions] = await Promise.all([
    profileIds.length > 0 ? CreatorProfile.find({ _id: { $in: profileIds } }).lean() : [],
    playlistIds.length > 0
      ? PublicPlaylist.find({ _id: { $in: playlistIds }, isPublic: true }).lean()
      : [],
    session?.sub && videoIds.length > 0
      ? PublicVideoInteraction.find({
          userId: session.sub,
          videoId: { $in: videoIds },
        }).lean()
      : [],
  ]);

  const profileMap = new Map(profiles.map((p) => [p._id.toString(), p]));
  const playlistMap = new Map(playlists.map((pl) => [pl._id.toString(), pl]));
  const interactionMap = new Map(userInteractions.map((i) => [i.videoId.toString(), i]));

  const serializedVideos = videos.map((v) => {
    const base = serializePublicVideo(
      v,
      profileMap.get(v.profileId.toString()) || null,
      v.playlistId ? playlistMap.get(v.playlistId.toString()) || null : null,
    );
    const inter = interactionMap.get(v._id.toString());
    return {
      ...base,
      likedByMe: Boolean(inter?.liked),
      savedByMe: Boolean(inter?.saved),
    };
  });

  const hasMore = skip + videos.length < total;

  return NextResponse.json({
    items: serializedVideos,
    videos: serializedVideos,
    playlists: playlists.map((pl) => ({
      id: pl._id.toString(),
      title: pl.title,
      description: pl.description || "",
    })),
    creators: profiles.map(serializePublicProfile),
    page,
    nextPage: hasMore ? page + 1 : null,
    hasMore,
    total,
  });
}
