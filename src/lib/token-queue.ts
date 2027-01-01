import { deleteCloudinaryAsset, isCloudinaryConfigured } from "@/lib/cloudinary";
import { decryptSecret, encryptSecret, isEncryptedSecret } from "@/lib/crypto";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { sendAlertEmail } from "@/lib/resend";
import { refreshYouTubeAccessToken } from "@/lib/youtube";
import {
  ActivityLog,
  PlatformAccount,
  User,
  VideoAsset,
  type IPlatformAccount,
} from "@/models";

const PROACTIVE_REFRESH_WINDOW_MS = 10 * 60 * 1000; // Refresh proactively 10 min before expiry
const SWEEP_THROTTLE_MS = 10 * 60 * 1000;

let lastSweepAt = 0;

async function getAdminAlertEmail(): Promise<string> {
  if (process.env.ADMIN_EMAIL?.trim()) return process.env.ADMIN_EMAIL.trim();
  const admin = await User.findOne({ role: "admin" }).lean();
  return admin?.email || "";
}

/**
 * Ensures a channel's OAuth access token is decrypted and fresh.
 * Automatically re-encrypts legacy plaintext tokens at rest and proactively refreshes
 * expiring tokens before uploads start so jobs never fail mid-transfer.
 */
export async function ensureFreshChannelToken(
  channel: IPlatformAccount,
): Promise<{ ok: true; accessToken: string } | { ok: false; error: string }> {
  let accessToken = decryptSecret(channel.accessToken);
  const refreshToken = decryptSecret(channel.refreshToken);

  // Transparently migrate any legacy plaintext tokens to AES-256-GCM at rest
  let needsEncryptSave = false;
  if (channel.accessToken && !isEncryptedSecret(channel.accessToken)) {
    channel.accessToken = encryptSecret(accessToken);
    needsEncryptSave = true;
  }
  if (channel.refreshToken && !isEncryptedSecret(channel.refreshToken)) {
    channel.refreshToken = encryptSecret(refreshToken);
    needsEncryptSave = true;
  }

  const isExpiringSoon =
    !channel.tokenExpiresAt ||
    channel.tokenExpiresAt.getTime() <= Date.now() + PROACTIVE_REFRESH_WINDOW_MS;

  if (channel.platform === "youtube" && (!accessToken || isExpiringSoon) && refreshToken) {
    try {
      const refreshed = await refreshYouTubeAccessToken(refreshToken);
      accessToken = refreshed.access_token;
      channel.accessToken = encryptSecret(refreshed.access_token);
      if (refreshed.refresh_token) {
        channel.refreshToken = encryptSecret(refreshed.refresh_token);
      }
      channel.tokenExpiresAt = new Date(Date.now() + (refreshed.expires_in || 3600) * 1000);
      channel.tokenRefreshFailures = 0;
      await channel.save();

      await ActivityLog.create({
        source: "system",
        action: "token_refresh",
        platform: "youtube",
        channelId: channel._id,
        channelName: channel.accountName,
        status: "success",
        reason: "Proactive YouTube OAuth access token refresh succeeded.",
      }).catch(() => undefined);

      return { ok: true, accessToken };
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "Unable to refresh Google OAuth token.";
      channel.tokenRefreshFailures = (channel.tokenRefreshFailures || 0) + 1;

      const recentlyAlerted =
        channel.tokenAlertSentAt &&
        Date.now() - channel.tokenAlertSentAt.getTime() < 6 * 3600 * 1000;

      if (!recentlyAlerted) {
        const alertTo = await getAdminAlertEmail();
        if (alertTo) {
          await sendAlertEmail({
            to: alertTo,
            subject: `[Agent Studio] OAuth Token Refresh Failed — ${channel.accountName}`,
            headline: `Action needed: ${channel.accountName} (${channel.platform}) token refresh failed`,
            details: [
              `Channel: ${channel.accountName} (${channel.handle})`,
              `Error: ${msg}`,
              "Reconnect the channel in Agent Studio to restore scheduled uploads.",
            ],
          });
          channel.tokenAlertSentAt = new Date();
        }
      }

      await channel.save().catch(() => undefined);

      await ActivityLog.create({
        source: "system",
        action: "token_refresh",
        platform: channel.platform,
        channelId: channel._id,
        channelName: channel.accountName,
        status: "failed",
        reason: msg,
      }).catch(() => undefined);

      return { ok: false, error: msg };
    }
  }

  // Non-refreshable tokens nearing expiry (< 48 hours): send proactive email alert once per 24h
  if (
    channel.tokenExpiresAt &&
    !refreshToken &&
    channel.tokenExpiresAt.getTime() <= Date.now() + 48 * 3600 * 1000
  ) {
    const recentlyAlerted =
      channel.tokenAlertSentAt &&
      Date.now() - channel.tokenAlertSentAt.getTime() < 24 * 3600 * 1000;
    if (!recentlyAlerted) {
      const alertTo = await getAdminAlertEmail();
      if (alertTo) {
        await sendAlertEmail({
          to: alertTo,
          subject: `[Agent Studio] Token Expiring Soon — ${channel.accountName}`,
          headline: `${channel.accountName} (${channel.platform}) token is expiring soon`,
          details: [
            `Expires at: ${channel.tokenExpiresAt.toISOString()}`,
            "Please reconnect the channel before scheduled uploads fail.",
          ],
        });
        channel.tokenAlertSentAt = new Date();
        needsEncryptSave = true;
      }
    }
  }

  if (needsEncryptSave) {
    await channel.save().catch(() => undefined);
  }

  if (!accessToken) {
    return {
      ok: false,
      error: `Missing valid ${channel.platform} access token. Please reconnect the channel.`,
    };
  }

  return { ok: true, accessToken };
}

/**
 * Background maintenance sweep:
 * 1. Proactively refreshes OAuth tokens expiring within 15 minutes across all connected channels.
 * 2. Runs optional Cloudinary MP4 auto-cleanup (7 or 14 days post-publish) keeping DB metadata/thumbnails intact.
 */
export async function runBackgroundMaintenance(force = false): Promise<{
  skipped?: boolean;
  refreshed: number;
  refreshFailed: number;
  cleanedAssets: number;
}> {
  if (!force && Date.now() - lastSweepAt < SWEEP_THROTTLE_MS) {
    return { skipped: true, refreshed: 0, refreshFailed: 0, cleanedAssets: 0 };
  }
  if (!isDatabaseConfigured()) {
    return { skipped: true, refreshed: 0, refreshFailed: 0, cleanedAssets: 0 };
  }

  lastSweepAt = Date.now();
  await connectDB();

  let refreshed = 0;
  let refreshFailed = 0;
  let cleanedAssets = 0;

  // 1. Proactive Token Refresh Queue
  const expiringChannels = await PlatformAccount.find({
    connected: true,
    $or: [
      { tokenExpiresAt: { $lte: new Date(Date.now() + 15 * 60 * 1000) } },
      { tokenExpiresAt: { $exists: false } },
    ],
  }).select("+accessToken +refreshToken");

  for (const ch of expiringChannels) {
    const res = await ensureFreshChannelToken(ch);
    if (res.ok) refreshed += 1;
    else refreshFailed += 1;
  }

  // 2. Auto-Cleanup of heavy Cloudinary MP4 files after 7 or 14 days post-publish
  if (isCloudinaryConfigured()) {
    const cleanupChannels = await PlatformAccount.find({
      connected: true,
      "settings.autoCleanupEnabled": true,
    }).lean();

    for (const ch of cleanupChannels) {
      const days = ch.settings?.autoCleanupDays === 7 ? 7 : 14;
      const cutoff = new Date(Date.now() - days * 86400 * 1000);

      const candidates = await VideoAsset.find({
        channelId: ch._id,
        cloudinaryPublicId: { $ne: "" },
        cloudinaryCleanedUpAt: null,
        status: "published",
        updatedAt: { $lte: cutoff },
      }).limit(25);

      for (const asset of candidates) {
        const deleted = await deleteCloudinaryAsset(asset.cloudinaryPublicId, "video");
        if (deleted) {
          asset.cloudinaryCleanedUpAt = new Date();
          asset.cloudinaryPublicId = "";
          asset.cloudinaryUrl = "";
          await asset.save();
          cleanedAssets += 1;

          await ActivityLog.create({
            source: "system",
            action: "cleanup",
            platform: "cloudinary",
            channelId: ch._id,
            channelName: ch.accountName,
            videoAssetId: asset._id,
            videoTitle: asset.title,
            status: "success",
            reason: `Auto-deleted heavy MP4 from Cloudflare R2 ${days}d after publish (DB title, thumbnail, and live URL preserved).`,
          }).catch(() => undefined);
        }
      }
    }
  }

  return { refreshed, refreshFailed, cleanedAssets };
}
