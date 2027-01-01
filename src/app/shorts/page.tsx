import { cookies } from "next/headers";
import { ShortsViewerClient } from "@/components/public/ShortsViewerClient";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { serializePublicVideo } from "@/lib/public-platform";
import { CreatorProfile, PublicVideo, PublicVideoInteraction } from "@/models";

export const dynamic = "force-dynamic";

export default async function ShortsFeedPage() {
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

  if (!isDatabaseConfigured()) {
    return (
      <ShortsViewerClient
        initialUser={initialUser}
        initialShorts={[]}
        initialHasMore={false}
      />
    );
  }

  await connectDB();

  const filter = { isPublic: true, status: "published", videoType: "short" };
  const [total, rawShorts] = await Promise.all([
    PublicVideo.countDocuments(filter),
    PublicVideo.find(filter).sort({ createdAt: -1 }).limit(10).lean(),
  ]);

  const profileIds = Array.from(new Set(rawShorts.map((s) => s.profileId.toString())));
  const videoIds = rawShorts.map((s) => s._id);

  const [profiles, interactions] = await Promise.all([
    profileIds.length > 0 ? CreatorProfile.find({ _id: { $in: profileIds } }).lean() : [],
    session?.sub && videoIds.length > 0
      ? PublicVideoInteraction.find({ userId: session.sub, videoId: { $in: videoIds } }).lean()
      : [],
  ]);

  const profileMap = new Map(profiles.map((p) => [p._id.toString(), p]));
  const interMap = new Map(interactions.map((i) => [i.videoId.toString(), i]));

  const initialShorts = rawShorts.map((s) => {
    const base = serializePublicVideo(s, profileMap.get(s.profileId.toString()) || null, null);
    const inter = interMap.get(s._id.toString());
    return {
      ...base,
      likedByMe: Boolean(inter?.liked),
      savedByMe: Boolean(inter?.saved),
    };
  });

  return (
    <ShortsViewerClient
      initialUser={initialUser}
      initialShorts={initialShorts}
      initialHasMore={total > initialShorts.length}
    />
  );
}
