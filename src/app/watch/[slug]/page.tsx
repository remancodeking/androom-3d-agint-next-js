import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { WatchArticleClient } from "@/components/public/WatchArticleClient";
import { SITE_CONFIG } from "@/config/siteConfig";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { resolveLiveNavbarUser, serializePublicVideo } from "@/lib/public-platform";
import { CreatorProfile, PublicPlaylist, PublicVideo } from "@/models";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  if (!isDatabaseConfigured()) return {};
  const { slug } = await params;
  const cleanSlug = decodeURIComponent(slug || "").trim().toLowerCase();
  if (!cleanSlug) return {};

  await connectDB();
  const video = await PublicVideo.findOne({ slug: cleanSlug, status: { $ne: "draft" } })
    .select("title metaTitle metaDescription tags thumbnailUrl thumbnailAlt slug")
    .lean();
  if (!video) return {};

  const title = video.metaTitle?.trim() || `${video.title} | ${SITE_CONFIG.name}`;
  const description = video.metaDescription?.trim() || video.title;
  const canonical = `${SITE_CONFIG.siteUrl}/watch/${video.slug}`;

  return {
    title,
    description,
    keywords: Array.isArray(video.tags) && video.tags.length > 0 ? video.tags : undefined,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      type: "article",
      images: video.thumbnailUrl
        ? [{ url: video.thumbnailUrl, alt: video.thumbnailAlt || video.title }]
        : undefined,
    },
  };
}

export default async function WatchPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  if (!isDatabaseConfigured()) {
    notFound();
  }

  const { slug } = await params;
  const cleanSlug = decodeURIComponent(slug || "").trim().toLowerCase();
  if (!cleanSlug) notFound();

  const cookieStore = await cookies();
  const token = cookieStore.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;

  await connectDB();
  const initialUser = await resolveLiveNavbarUser(session);

  const video = await PublicVideo.findOne({ slug: cleanSlug }).lean();
  if (!video) notFound();

  // STRICT MULTI-TENANT ISOLATION: Private drafts return 404 to everyone except their owner
  if (video.status === "draft") {
    if (!session || session.sub !== video.userId.toString()) {
      notFound();
    }
  }

  const [creator, playlist] = await Promise.all([
    CreatorProfile.findById(video.profileId).lean(),
    video.playlistId
      ? PublicPlaylist.findOne({ _id: video.playlistId, isPublic: true }).lean()
      : null,
  ]);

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

  const excludeIds = [video._id, ...playlistVideos.map((pv) => pv._id)];
  const recommendedRaw = await PublicVideo.find({
    _id: { $nin: excludeIds },
    isPublic: true,
    status: "published",
  })
    .sort({ viewsCount: -1, createdAt: -1 })
    .limit(10)
    .lean();

  const extraProfileIds = Array.from(
    new Set(recommendedRaw.map((rv) => rv.profileId.toString())),
  );
  const extraProfiles = extraProfileIds.length
    ? await CreatorProfile.find({ _id: { $in: extraProfileIds } }).lean()
    : [];
  const profileMap = new Map(extraProfiles.map((p) => [p._id.toString(), p]));
  if (creator) profileMap.set(creator._id.toString(), creator);

  return (
    <WatchArticleClient
      initialUser={initialUser}
      video={serializePublicVideo(video, creator, playlist)}
      playlist={
        playlist
          ? {
              id: playlist._id.toString(),
              title: playlist.title,
              description: playlist.description || "",
              videos: playlistVideos.map((pv) => serializePublicVideo(pv, creator, playlist)),
            }
          : null
      }
      recommended={recommendedRaw.map((rv) =>
        serializePublicVideo(rv, profileMap.get(rv.profileId.toString()) || null, null),
      )}
    />
  );
}
