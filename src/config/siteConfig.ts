/**
 * Single source of truth for the public Video & Article Streaming platform branding.
 * Rename the entire platform in one place by editing `SITE_CONFIG`.
 */
export const SITE_CONFIG = {
  name: "Vidbrix",
  domain: "vidbrix.com",
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL || "https://vidbrix.com",
  tagline: "Watch the breakdown. Read the full essay.",
  description:
    "Vidbrix (vidbrix.com) — an editorial video, Shorts, and long-form article streaming platform powered by Cloudflare R2.",
  studioName: "Vidbrix Studio",
  handlePrefix: "@",
  storageBucket: process.env.R2_BUCKET_NAME || "androom-3d",
  logoPath: "/vidbrix-logo.svg",
  iconPath: "/vidbrix-icon.svg",
  faviconPath: "/favicon.ico",
} as const;
