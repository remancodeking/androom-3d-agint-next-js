import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { ShortsViewerClient } from "@/components/public/ShortsViewerClient";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { serializePublicVideo } from "@/lib/public-platform";
import { CreatorProfile, PublicVideo, PublicVideoInteraction } from "@/models";

export const dynamic = "force-dynamic";

export default async function ShortDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  if (!isDatabaseConfigured()) notFound();

  const { slug } = await params;
  const cleanSlug = decodeURIComponent(slug || "").trim().toLowerCase();
  if (!cleanSlug) notFound();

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

  const target = await PublicVideo.findOne({ slug: cleanSlug }).lean();
  if (!target) notFound();
  if (target.status === "draft" && (!session || session.sub !== target.userId.toString())) {
    notFound();
  }

  const others = await PublicVideo.find({
    _id: { $ne: target._id },
    isPublic: true,
    status: "published",
    videoType: "short",
  })
    .sort({ createdAt: -1 })
    .limit(9)
    .lean();

  const rawShorts = [target, ...others];
  const profileIds = Array.from(new Set(rawShorts.map((s) => s.profileId.toString())));
  const videoIds = rawShorts.map((s) => s._id);

  const [profiles, interactions, totalShorts] = await Promise.all([
    profileIds.length > 0 ? CreatorProfile.find({ _id: { $in: profileIds } }).lean() : [],
    session?.sub && videoIds.length > 0
      ? PublicVideoInteraction.find({ userId: session.sub, videoId: { $in: videoIds } }).lean()
      : [],
    PublicVideo.countDocuments({ isPublic: true, status: "published", videoType: "short" }),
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
      initialSlug={cleanSlug}
      initialHasMore={totalShorts > initialShorts.length}
    />
  );
}
