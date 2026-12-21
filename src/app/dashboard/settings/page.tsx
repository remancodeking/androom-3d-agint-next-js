import { cookies } from "next/headers";
import { SettingsClient, type EnvServiceStatus } from "@/components/settings/SettingsClient";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { isCloudinaryConfigured } from "@/lib/cloudinary";
import { connectDB, getDatabaseName, isDatabaseConfigured } from "@/lib/db";
import { isResendConfigured } from "@/lib/resend";
import { User } from "@/models";

export default async function SettingsPage() {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_COOKIE_NAME)?.value;
  const session = accessToken ? await verifyAccessToken(accessToken) : null;

  let emailVerified = false;
  if (session?.sub && isDatabaseConfigured()) {
    try {
      await connectDB();
      const dbUser = await User.findById(session.sub).lean();
      emailVerified = Boolean(dbUser?.emailVerified);
    } catch {
      // Non-fatal
    }
  }

  const envStatuses: EnvServiceStatus[] = [
    {
      id: "app_url",
      name: "Canonical App Origin (APP_URL)",
      description:
        "Single source of truth for OAuth callbacks, session cookies, and redirects (prevents localhost bounces).",
      envVars: ["APP_URL"],
      configured: Boolean(process.env.APP_URL?.trim()),
    },
    {
      id: "resend",
      name: "Resend Transactional Email (OTP & Alerts)",
      description:
        "Sends 6-digit OTP verification codes for sensitive actions and failure/token-expiry alert emails.",
      envVars: ["RESEND_API_KEY", "RESEND_FROM_EMAIL"],
      configured: isResendConfigured(),
    },
    {
      id: "mongodb",
      name: "MongoDB Database",
      description: `Primary store for channels, API keys, OTP challenges, videos, upload jobs, and logs (DB: ${
        isDatabaseConfigured() ? getDatabaseName() : "not set"
      }).`,
      envVars: ["MONGODB_URI", "MONGODB_DB_NAME"],
      configured: isDatabaseConfigured(),
    },
    {
      id: "jwt",
      name: "JWT & Token Encryption Secrets",
      description:
        "Signing keys for HttpOnly access/refresh JWTs and AES-256-GCM encryption of stored OAuth tokens.",
      envVars: ["JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET", "TOKEN_ENCRYPTION_KEY"],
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
      name: "YouTube Data API v3 (Multi-Channel Shared OAuth)",
      description:
        "Single Google Cloud OAuth app shared across unlimited connected YouTube channels (English, Urdu, Hindi, etc.).",
      envVars: ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET", "YOUTUBE_REDIRECT_URI"],
      configured: Boolean(
        process.env.YOUTUBE_CLIENT_ID?.trim() && process.env.YOUTUBE_CLIENT_SECRET?.trim(),
      ),
    },
    {
      id: "tiktok",
      name: "TikTok Content Posting API",
      description: "Optional app credentials for TikTok Inbox Drafts and Direct Post uploads.",
      envVars: ["TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET", "TIKTOK_REDIRECT_URI"],
      configured: Boolean(
        process.env.TIKTOK_CLIENT_KEY?.trim() && process.env.TIKTOK_CLIENT_SECRET?.trim(),
      ),
      optional: true,
    },
    {
      id: "facebook",
      name: "Facebook / Meta Graph API",
      description: "Optional Facebook Page credentials for publishing Reels (9:16) and Page Videos.",
      envVars: [
        "FACEBOOK_APP_ID",
        "FACEBOOK_APP_SECRET",
        "FACEBOOK_PAGE_ID",
        "FACEBOOK_PAGE_ACCESS_TOKEN",
      ],
      configured: Boolean(
        process.env.FACEBOOK_APP_ID?.trim() && process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim(),
      ),
      optional: true,
    },
  ];

  return (
    <SettingsClient
      user={{
        name: session?.name || "Studio Admin",
        email: session?.email || "admin@agentstudio.local",
        role: session?.role || "admin",
        emailVerified,
      }}
      envStatuses={envStatuses}
    />
  );
}
