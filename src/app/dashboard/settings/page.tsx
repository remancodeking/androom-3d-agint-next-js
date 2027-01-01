import { cookies } from "next/headers";
import { SettingsClient, type EnvServiceStatus } from "@/components/settings/SettingsClient";
import { SITE_CONFIG } from "@/config/siteConfig";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, getDatabaseName, isDatabaseConfigured } from "@/lib/db";
import { getGscConfigStatusAsync } from "@/lib/google-search-console";
import { r2Storage } from "@/lib/r2Storage";
import { isResendConfigured } from "@/lib/resend";
import { User } from "@/models";

export default async function SettingsPage() {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_COOKIE_NAME)?.value;
  const session = accessToken ? await verifyAccessToken(accessToken) : null;

  let emailVerified = false;
  let liveName = session?.name || "Creator";
  let liveEmail = session?.email || "";
  let liveRole = session?.role || "user";

  if (session?.sub && isDatabaseConfigured()) {
    try {
      await connectDB();
      const dbUser = await User.findById(session.sub)
        .select("name email role emailVerified")
        .lean();
      if (dbUser) {
        emailVerified = Boolean(dbUser.emailVerified);
        if (dbUser.name) liveName = dbUser.name;
        if (dbUser.email) liveEmail = dbUser.email;
        if (dbUser.role) liveRole = dbUser.role;
      }
    } catch {
      // Non-fatal
    }
  }

  const r2Summary = r2Storage.getConfigSummary();
  const gscStatus = await getGscConfigStatusAsync().catch(() => ({
    configured: false,
    authMode: "none" as const,
    siteUrl: `sc-domain:${SITE_CONFIG.domain}`,
    defaultSitemapUrl: `${SITE_CONFIG.siteUrl}/sitemap.xml`,
    clientEmailConfigured: false,
    privateKeyConfigured: false,
    oauthReady: false,
    connectedEmail: undefined,
  }));

  const envStatuses: EnvServiceStatus[] = [
    {
      id: "app_url",
      name: `Canonical App & Site Origin (${SITE_CONFIG.domain})`,
      description:
        "Single source of truth for OAuth callbacks, session cookies, sitemap URLs, and public canonical links.",
      envVars: ["APP_URL", "NEXT_PUBLIC_SITE_URL"],
      configured: Boolean(process.env.APP_URL?.trim()),
    },
    {
      id: "cloudflare_r2",
      name: `Cloudflare R2 Media Storage (${r2Summary.bucketName})`,
      description: `S3-compatible object storage for MP4 videos, Shorts, custom thumbnails, and per-channel folders (channels/{handle}/). Range streaming (HTTP 206) active.`,
      envVars: [
        "R2_ACCOUNT_ID",
        "R2_ACCESS_KEY_ID",
        "R2_SECRET_ACCESS_KEY",
        "R2_BUCKET_NAME",
        "R2_PUBLIC_URL",
      ],
      configured: r2Summary.configured,
    },
    {
      id: "mongodb",
      name: "MongoDB Database",
      description: `Primary store for users, Vidbrix channels, public videos, Media Library assets, API keys, OTP challenges, and logs (DB: ${
        isDatabaseConfigured() ? getDatabaseName() : "not set"
      }).`,
      envVars: ["MONGODB_URI", "MONGODB_DB_NAME"],
      configured: isDatabaseConfigured(),
    },
    {
      id: "google_search_console",
      name: `Google Search Console (${gscStatus.siteUrl})`,
      description:
        gscStatus.authMode === "oauth"
          ? `Connected via Google OAuth${gscStatus.connectedEmail ? ` (${gscStatus.connectedEmail})` : ""}. Supports sitemap submission, URL inspection, and search analytics.`
          : gscStatus.authMode === "service_account"
            ? "Connected via Google Cloud Service Account for sitemap submission, URL inspection, and search analytics."
            : "Connect via one-click Google OAuth in Admin → Search Console or configure a Google Cloud Service Account.",
      envVars: ["GSC_SITE_URL", "GSC_CLIENT_EMAIL", "GSC_PRIVATE_KEY"],
      configured: gscStatus.configured,
      optional: true,
    },
    {
      id: "resend",
      name: "Resend Transactional Email (OTP & Alerts)",
      description:
        "Sends 6-digit OTP verification codes for sensitive actions (API keys & weekly video delete verification) and failure alerts.",
      envVars: ["RESEND_API_KEY", "RESEND_FROM_EMAIL"],
      configured: isResendConfigured(),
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
  ];

  return (
    <SettingsClient
      user={{
        name: liveName,
        email: liveEmail,
        role: liveRole,
        emailVerified,
      }}
      r2BucketName={r2Summary.bucketName}
      envStatuses={envStatuses}
    />
  );
}
