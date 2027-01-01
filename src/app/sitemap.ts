import type { MetadataRoute } from "next";
import { SITE_CONFIG } from "@/config/siteConfig";
import { connectDB } from "@/lib/db";
import { CreatorProfile, PublicVideo } from "@/models";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = SITE_CONFIG.siteUrl.replace(/\/+$/, "");

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}/`,
      lastModified: new Date(),
      changeFrequency: "hourly",
      priority: 1,
    },
    {
      url: `${baseUrl}/shorts`,
      lastModified: new Date(),
      changeFrequency: "hourly",
      priority: 0.9,
    },
  ];

  try {
    await connectDB();

    // MANDATORY SITEMAP APPROVAL WORKFLOW:
    // Only include videos that are BOTH `published` (isPublic = true) AND admin-approved (`sitemapStatus = 'approved'` & `inSitemap = true`).
    const [approvedVideos, channels] = await Promise.all([
      PublicVideo.find({
        isPublic: true,
        status: "published",
        sitemapStatus: "approved",
        inSitemap: true,
      })
        .select("slug videoType updatedAt createdAt sitemapReviewedAt")
        .sort({ sitemapReviewedAt: -1, createdAt: -1 })
        .limit(5000)
        .lean(),
      CreatorProfile.find({})
        .select("handle updatedAt")
        .sort({ updatedAt: -1 })
        .limit(2000)
        .lean(),
    ]);

    const videoEntries: MetadataRoute.Sitemap = approvedVideos.map((v) => ({
      url:
        v.videoType === "short"
          ? `${baseUrl}/shorts/${encodeURIComponent(v.slug)}`
          : `${baseUrl}/watch/${encodeURIComponent(v.slug)}`,
      lastModified: v.sitemapReviewedAt || v.updatedAt || v.createdAt || new Date(),
      changeFrequency: "weekly",
      priority: v.videoType === "short" ? 0.75 : 0.85,
    }));

    const channelEntries: MetadataRoute.Sitemap = channels.map((c) => ({
      url: `${baseUrl}/channel/${encodeURIComponent(c.handle)}`,
      lastModified: c.updatedAt || new Date(),
      changeFrequency: "weekly",
      priority: 0.7,
    }));

    return [...staticEntries, ...videoEntries, ...channelEntries];
  } catch {
    return staticEntries;
  }
}
