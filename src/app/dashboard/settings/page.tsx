import { cookies } from "next/headers";
import { SettingsClient, type EnvServiceStatus } from "@/components/settings/SettingsClient";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { isCloudinaryConfigured } from "@/lib/cloudinary";
import { getDatabaseName, isDatabaseConfigured } from "@/lib/db";

export default async function SettingsPage() {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_COOKIE_NAME)?.value;
  const session = accessToken ? await verifyAccessToken(accessToken) : null;

  // Read-only boolean checks computed strictly on the server (zero raw secret exposure)
  const envStatuses: EnvServiceStatus[] = [
    {
      id: "mongodb",
      name: "MongoDB Database",
      description: `Primary store for users, refresh tokens, videos, upload jobs, and playlists (DB: ${
        isDatabaseConfigured() ? getDatabaseName() : "not set"
      }).`,
      envVars: ["MONGODB_URI", "MONGODB_DB_NAME"],
      configured: isDatabaseConfigured(),
    },
    {
      id: "jwt",
      name: "JWT Access & Refresh Secrets",
      description: "Signing keys for HttpOnly access tokens and rotating refresh tokens.",
      envVars: ["JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET"],
      configured: Boolean(
        process.env.JWT_ACCESS_SECRET?.trim() && process.env.JWT_REFRESH_SECRET?.trim(),
      ),
    },
    {
      id: "cloudinary",
      name: "Cloudinary Media Storage",
      description: "Cloud storage for rendered MP4 masters and custom video thumbnails.",
      envVars: ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"],
      configured: isCloudinaryConfigured(),
    },
    {
      id: "youtube",
      name: "YouTube Data API v3",
      description: "OAuth 2.0 credentials for Shorts, standard uploads, playlists, and branding.",
      envVars: ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET", "YOUTUBE_REDIRECT_URI"],
      configured: Boolean(
        process.env.YOUTUBE_CLIENT_ID?.trim() && process.env.YOUTUBE_CLIENT_SECRET?.trim(),
      ),
    },
    {
      id: "tiktok",
      name: "TikTok Content Posting API",
      description: "App credentials for Inbox Draft uploads and audited Direct Post publishing.",
      envVars: ["TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET", "TIKTOK_REDIRECT_URI"],
      configured: Boolean(
        process.env.TIKTOK_CLIENT_KEY?.trim() && process.env.TIKTOK_CLIENT_SECRET?.trim(),
      ),
    },
    {
      id: "facebook",
      name: "Facebook / Meta Graph API",
      description: "Facebook Page credentials for publishing Reels (9:16) and Page Videos.",
      envVars: [
        "FACEBOOK_APP_ID",
        "FACEBOOK_APP_SECRET",
        "FACEBOOK_PAGE_ID",
        "FACEBOOK_PAGE_ACCESS_TOKEN",
      ],
      configured: Boolean(
        process.env.FACEBOOK_APP_ID?.trim() && process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim(),
      ),
    },
  ];

  return (
    <SettingsClient
      user={{
        name: session?.name || "Studio Admin",
        email: session?.email || "admin@agentstudio.local",
        role: session?.role || "admin",
      }}
      envStatuses={envStatuses}
    />
  );
}
