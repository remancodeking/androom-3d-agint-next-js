import crypto from "node:crypto";
import { SITE_CONFIG } from "@/config/siteConfig";
import { getAppUrl } from "@/lib/app-url";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { fetchFacebookPageVideos } from "@/lib/facebook";
import {
  ANTIGRAVITY_PROMPT_TXT,
  buildInitialCommandsFile,
  buildInitialLogsFile,
  COMMANDS_SHEET_HEADERS,
  COMMANDS_SHEET_NAME,
  COMMANDS_TAB_NAME,
  DEFAULT_TEMPLATES_JSON,
  GEMINI_PROMPT_TXT,
  PUBLIC_VIDEO_TEMPLATE_JSON,
  type DriveCommandAction,
  type DriveCommandItem,
  type DriveCommandsFile,
  type DriveLogEntry,
  type DriveLogsFile,
  type DriveStateChannel,
  type DriveStateFile,
  type DriveStateVideo,
  type DriveVideoStatus,
  type PublicVideoJsonPayload,
} from "@/lib/google-drive-templates";
import { hasMeaningfulArticleContent, sanitizeArticleHtml } from "@/lib/html-sanitizer";
import { slugify } from "@/lib/public-platform";
import { ensureFreshChannelToken } from "@/lib/token-queue";
import {
  fetchMyYouTubeChannel,
  fetchMyYouTubeVideos,
  getYouTubeOAuthConfig,
  updateYouTubeVideoSurgical,
} from "@/lib/youtube";
import {
  ActivityLog,
  CreatorProfile,
  GoogleDriveConnection,
  PlatformAccount,
  PublicVideo,
  User,
  VideoAsset,
  type IDriveChannelFolderMapping,
  type IGoogleDriveConnection,
} from "@/models";

const GOOGLE_AUTH_URI = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URI = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URI = "https://www.googleapis.com/oauth2/v2/userinfo";
const DRIVE_API_BASE = "https://www.googleapis.com/drive/v3";
const DRIVE_UPLOAD_BASE = "https://www.googleapis.com/upload/drive/v3";
const SHEETS_API_BASE = "https://sheets.googleapis.com/v4/spreadsheets";
const SPREADSHEET_MIME_TYPE = "application/vnd.google-apps.spreadsheet";

const DRIVE_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/drive",
  "https://www.googleapis.com/auth/userinfo.email",
];

export function hasFullDriveAccessScope(scope: string | undefined | null): boolean {
  if (!scope) return false;
  return /(^|\s)https:\/\/www\.googleapis\.com\/auth\/drive(\s|$)/.test(scope);
}

const SAFE_COMMAND_ACTIONS = new Set<DriveCommandAction>([
  "publish",
  "publish_public_video",
  "unpublish",
  "private",
  "update_title",
  "update_metadata",
  "push",
  "search_video",
]);

const MAX_LOGS_ENTRIES = 200;
const MAX_PROCESSED_IDS = 300;
const WEBHOOK_TTL_MS = 604_800 * 1000; // 7 days (Google Drive max)
const WEBHOOK_RENEW_THRESHOLD_MS = 24 * 60 * 60 * 1000; // Renew lazily when < 24h left
const PROCESSING_LOCK_MS = 45 * 1000;
const LOOP_GUARD_WINDOW_MS = 8 * 1000;

export const GOOGLE_DRIVE_OAUTH_STATE_COOKIE = "vidbrix_drive_oauth_state";

export function getDriveOAuthConfig(origin?: string) {
  const ytCfg = getYouTubeOAuthConfig(origin);
  const clientId = process.env.GOOGLE_DRIVE_CLIENT_ID?.trim() || ytCfg.clientId;
  const clientSecret = process.env.GOOGLE_DRIVE_CLIENT_SECRET?.trim() || ytCfg.clientSecret;
  // Reuse the already-whitelisted YouTube Google OAuth redirect URI so connecting Drive
  // works immediately with zero redirect_uri_mismatch errors.
  const redirectUri = process.env.GOOGLE_DRIVE_REDIRECT_URI?.trim() || ytCfg.redirectUri;
  return {
    configured: Boolean(clientId && clientSecret),
    clientId,
    clientSecret,
    redirectUri,
  };
}

export function buildDriveOAuthUrl(state: string, origin?: string): string {
  const cfg = getDriveOAuthConfig(origin);
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: "code",
    scope: DRIVE_OAUTH_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `${GOOGLE_AUTH_URI}?${params.toString()}`;
}

export async function exchangeDriveCode(code: string, origin?: string) {
  const cfg = getDriveOAuthConfig(origin);
  const res = await fetch(GOOGLE_TOKEN_URI, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
      grant_type: "authorization_code",
    }).toString(),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token) {
    throw new Error(
      json.error_description || json.error || `Google Drive OAuth exchange failed (HTTP ${res.status}).`,
    );
  }
  return json as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };
}

export async function fetchGoogleDriveEmail(accessToken: string): Promise<string> {
  const res = await fetch(GOOGLE_USERINFO_URI, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!res.ok) return "";
  const json = (await res.json().catch(() => ({}))) as { email?: string };
  return (json.email || "").trim().toLowerCase();
}

export async function ensureFreshDriveToken(
  conn: IGoogleDriveConnection,
  origin?: string,
): Promise<string> {
  const currentAccess = conn.accessToken ? decryptSecret(conn.accessToken) : "";
  const expiresAtMs = conn.tokenExpiresAt ? new Date(conn.tokenExpiresAt).getTime() : 0;

  if (currentAccess && expiresAtMs > Date.now() + 90_000) {
    return currentAccess;
  }

  const refreshToken = conn.refreshToken ? decryptSecret(conn.refreshToken) : "";
  if (!refreshToken) {
    throw new Error("Google Drive refresh token is missing. Please reconnect Google Drive.");
  }

  const cfg = getDriveOAuthConfig(origin);
  if (!cfg.configured) {
    throw new Error("Google OAuth client credentials are not configured on the server.");
  }

  const res = await fetch(GOOGLE_TOKEN_URI, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }).toString(),
    cache: "no-store",
  });

  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };

  if (!res.ok || !json.access_token) {
    throw new Error(
      json.error_description ||
        json.error ||
        `Failed to refresh Google Drive token (HTTP ${res.status}).`,
    );
  }

  conn.accessToken = encryptSecret(json.access_token);
  conn.tokenExpiresAt = new Date(Date.now() + (json.expires_in || 3600) * 1000);
  await conn.save();

  return json.access_token;
}

// ---------------------------------------------------------------------------
// Google Drive REST v3 Primitives
// ---------------------------------------------------------------------------

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

export async function findOrCreateDriveFolder(
  accessToken: string,
  name: string,
  parentId?: string,
): Promise<string> {
  const safeName = escapeDriveQueryValue(name);
  const parts = [
    `mimeType = 'application/vnd.google-apps.folder'`,
    `name = '${safeName}'`,
    `trashed = false`,
  ];
  if (parentId) {
    parts.push(`'${escapeDriveQueryValue(parentId)}' in parents`);
  }

  const searchUrl = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(parts.join(" and "))}&fields=files(id,name)&pageSize=5`;
  const searchRes = await fetch(searchUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });

  if (searchRes.ok) {
    const data = (await searchRes.json().catch(() => ({}))) as {
      files?: Array<{ id?: string; name?: string }>;
    };
    const existingId = data.files?.[0]?.id;
    if (existingId) return existingId;
  }

  const createRes = await fetch(`${DRIVE_API_BASE}/files?fields=id`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name,
      mimeType: "application/vnd.google-apps.folder",
      ...(parentId ? { parents: [parentId] } : {}),
    }),
    cache: "no-store",
  });

  const created = (await createRes.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string };
  };
  if (!createRes.ok || !created.id) {
    throw new Error(
      created.error?.message || `Failed to create Google Drive folder "${name}" (HTTP ${createRes.status}).`,
    );
  }
  return created.id;
}

export async function findDriveFileInFolder(
  accessToken: string,
  name: string,
  parentId: string,
): Promise<string | null> {
  const q = `name = '${escapeDriveQueryValue(name)}' and '${escapeDriveQueryValue(parentId)}' in parents and trashed = false`;
  const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=3`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!res.ok) return null;
  const json = (await res.json().catch(() => ({}))) as { files?: Array<{ id?: string }> };
  return json.files?.[0]?.id || null;
}

export async function createOrUpdateDriveTextFile(
  accessToken: string,
  options: {
    fileId?: string;
    name: string;
    parentId: string;
    content: string;
    mimeType: "application/json" | "text/plain";
  },
): Promise<string> {
  let targetId = options.fileId || "";
  if (!targetId) {
    targetId = (await findDriveFileInFolder(accessToken, options.name, options.parentId)) || "";
  }

  if (targetId) {
    const patchRes = await fetch(
      `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(targetId)}?uploadType=media&fields=id`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": `${options.mimeType}; charset=UTF-8`,
        },
        body: options.content,
        cache: "no-store",
      },
    );
    if (patchRes.ok) {
      const patched = (await patchRes.json().catch(() => ({}))) as { id?: string };
      return patched.id || targetId;
    }
    // If file was trashed/deleted on Drive (404), fall through to recreate it
    if (patchRes.status !== 404) {
      const errBody = await patchRes.text().catch(() => "");
      throw new Error(`Failed to update Drive file "${options.name}" (HTTP ${patchRes.status}): ${errBody.slice(0, 160)}`);
    }
  }

  const boundary = `vidbrix_${crypto.randomBytes(8).toString("hex")}`;
  const metadata = JSON.stringify({
    name: options.name,
    parents: [options.parentId],
    mimeType: options.mimeType,
  });

  const multipartBody = [
    `--${boundary}`,
    "Content-Type: application/json; charset=UTF-8",
    "",
    metadata,
    `--${boundary}`,
    `Content-Type: ${options.mimeType}; charset=UTF-8`,
    "",
    options.content,
    `--${boundary}--`,
  ].join("\r\n");

  const createRes = await fetch(`${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
    cache: "no-store",
  });

  const created = (await createRes.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string };
  };
  if (!createRes.ok || !created.id) {
    throw new Error(
      created.error?.message || `Failed to create Drive file "${options.name}" (HTTP ${createRes.status}).`,
    );
  }
  return created.id;
}

export async function readDriveTextFile(
  accessToken: string,
  fileId: string,
): Promise<string | null> {
  if (!fileId) return null;
  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!res.ok) return null;
  return res.text();
}

// ---------------------------------------------------------------------------
// Dynamic Per-User Channel Discovery & Folder Sync (ZERO Hardcoded Channels)
// ---------------------------------------------------------------------------

export async function collectUserChannelsForDrive(userId: string): Promise<DriveStateChannel[]> {
  const [creatorProfiles, platformAccounts] = await Promise.all([
    CreatorProfile.find({ userId }).sort({ isDefault: -1, createdAt: 1 }).lean(),
    PlatformAccount.find({ userId, connected: true }).sort({ isDefault: -1, updatedAt: -1 }).lean(),
  ]);

  const bySlug = new Map<string, DriveStateChannel>();

  for (const acc of platformAccounts) {
    const slug = slugify(acc.handle || acc.accountName || acc.channelId, `channel-${acc._id.toString().slice(-6)}`);
    if (!bySlug.has(slug)) {
      bySlug.set(slug, {
        id: acc._id.toString(),
        slug,
        name: acc.accountName || acc.handle,
        platform: acc.platform,
        language: acc.language || acc.settings?.defaultLanguage || "en",
      });
    }
  }

  for (const prof of creatorProfiles) {
    const slug = slugify(prof.r2Folder || prof.handle || prof.displayName, `vidbrix-${prof._id.toString().slice(-6)}`);
    if (!bySlug.has(slug)) {
      bySlug.set(slug, {
        id: prof._id.toString(),
        slug,
        name: prof.displayName || prof.handle,
        platform: "vidbrix",
        language: "en",
      });
    }
  }

  return Array.from(bySlug.values());
}

/**
 * Dynamically creates `AgentApp/channels/<channel-slug>/pending/` and `completed/`
 * ONLY for channels that actually exist in this user's database.
 * If 0 channels exist, leaves `channels/` completely empty.
 * NEVER overwrites or deletes existing files inside `pending/` or `completed/`.
 */
export async function syncUserChannelFolders(
  accessToken: string,
  conn: IGoogleDriveConnection,
  userId: string,
): Promise<IDriveChannelFolderMapping[]> {
  const userChannels = await collectUserChannelsForDrive(userId);
  if (userChannels.length === 0) {
    conn.channelFolders = [];
    return [];
  }

  const existingBySlug = new Map(conn.channelFolders.map((m) => [m.slug, m]));
  const updatedMappings: IDriveChannelFolderMapping[] = [];

  for (const ch of userChannels) {
    const existing = existingBySlug.get(ch.slug);
    let folderId = existing?.folderId || "";
    let pendingFolderId = existing?.pendingFolderId || "";
    let completedFolderId = existing?.completedFolderId || "";

    if (!folderId) {
      folderId = await findOrCreateDriveFolder(accessToken, ch.slug, conn.channelsFolderId);
    }
    if (!pendingFolderId) {
      pendingFolderId = await findOrCreateDriveFolder(accessToken, "pending", folderId);
    }
    if (!completedFolderId) {
      completedFolderId = await findOrCreateDriveFolder(accessToken, "completed", folderId);
    }

    updatedMappings.push({
      channelId: ch.id,
      slug: ch.slug,
      name: ch.name,
      platform: ch.platform,
      language: ch.language,
      folderId,
      pendingFolderId,
      completedFolderId,
    });
  }

  conn.channelFolders = updatedMappings;
  return updatedMappings;
}

// ---------------------------------------------------------------------------
// Full Multi-Platform Compact `state.json` Builder (Vidbrix + YouTube + Facebook + Media Library)
// ---------------------------------------------------------------------------

export async function buildCompactDriveState(
  userId: string,
  previousState?: DriveStateFile | null,
): Promise<DriveStateFile> {
  const dbUser = await User.findById(userId).select("role").lean();
  const isAdmin = dbUser?.role === "admin";
  const assetOwnerFilter = isAdmin
    ? { $or: [{ userId }, { userId: null }, { userId: { $exists: false } }] }
    : { userId };

  const [channels, mediaAssets, publicVideos, connectedAccounts] = await Promise.all([
    collectUserChannelsForDrive(userId),
    VideoAsset.find(assetOwnerFilter)
      .select("_id title folder status channelId platformStatus createdAt updatedAt")
      .sort({ createdAt: -1 })
      .limit(1000)
      .lean(),
    PublicVideo.find({ userId })
      .select("_id slug title videoType profileId status isPublic createdAt updatedAt")
      .sort({ createdAt: -1 })
      .limit(1000)
      .lean(),
    PlatformAccount.find({ userId, connected: true })
      .select("+accessToken +refreshToken")
      .sort({ isDefault: -1, updatedAt: -1 }),
  ]);

  const channelNameById = new Map(channels.map((c) => [c.id, c.name]));
  const videos: DriveStateVideo[] = [];
  const seenKey = new Set<string>();

  const pushUnique = (item: DriveStateVideo) => {
    const key = `${item.platform}:${item.source}:${item.id}`;
    if (seenKey.has(key)) return;
    seenKey.add(key);
    videos.push(item);
  };

  // 1. ALL Vidbrix Public Videos (published, draft, unlisted -> unpublished)
  for (const pv of publicVideos) {
    const status: DriveVideoStatus =
      pv.status === "published"
        ? "published"
        : pv.status === "unlisted"
          ? "unpublished"
          : "draft";
    const createdIso = pv.createdAt ? new Date(pv.createdAt).toISOString() : new Date().toISOString();
    const watchPath = pv.videoType === "short" ? "shorts" : "watch";
    const profileIdStr = pv.profileId ? pv.profileId.toString() : "";

    pushUnique({
      id: pv._id.toString(),
      title: pv.title,
      platform: "vidbrix",
      channel: channelNameById.get(profileIdStr) || "",
      channelId: profileIdStr,
      status,
      source: "public_video",
      uploadedAt: pv.status === "published" ? createdIso : null,
      createdAt: createdIso,
      externalUrl: `${SITE_CONFIG.siteUrl}/${watchPath}/${pv.slug}`,
    });
  }

  // 2. ALL Media Library Assets (pending, draft, scheduled, published, failed)
  for (const a of mediaAssets) {
    const yt = a.platformStatus?.youtube;
    const fb = a.platformStatus?.facebook;
    const tt = a.platformStatus?.tiktok;
    const ytStatus = yt?.status || "not_uploaded";
    const fbStatus = fb?.status || "not_uploaded";
    const ttStatus = tt?.status || "not_uploaded";

    const isPublished = ytStatus === "uploaded" || fbStatus === "uploaded" || ttStatus === "uploaded";
    const isScheduled = ytStatus === "scheduled" || fbStatus === "scheduled";
    const isFailed = ytStatus === "failed" || fbStatus === "failed" || ttStatus === "failed";
    const status: DriveVideoStatus = isPublished
      ? "published"
      : isScheduled
        ? "scheduled"
        : isFailed
          ? "failed"
          : a.status === "draft"
            ? "draft"
            : "pending";

    const platform: DriveStateVideo["platform"] =
      a.folder === "facebook"
        ? "facebook"
        : a.folder === "tiktok"
          ? "tiktok"
          : "youtube";
    const chId = a.channelId ? a.channelId.toString() : "";
    const createdIso = a.createdAt ? new Date(a.createdAt).toISOString() : new Date().toISOString();
    const uploadedIso =
      (yt?.lastUpdatedAt && ytStatus === "uploaded" && new Date(yt.lastUpdatedAt).toISOString()) ||
      (fb?.lastUpdatedAt && fbStatus === "uploaded" && new Date(fb.lastUpdatedAt).toISOString()) ||
      null;

    pushUnique({
      id: a._id.toString(),
      title: a.title,
      platform,
      channel: channelNameById.get(chId) || "",
      channelId: chId,
      status,
      source: "media_library",
      uploadedAt: uploadedIso,
      createdAt: createdIso,
      externalUrl: yt?.url || "",
    });
  }

  // 3. Live YouTube Videos across ALL connected YouTube channels owned by this user
  const ytAccounts = connectedAccounts.filter((acc) => acc.platform === "youtube");
  for (const ytDoc of ytAccounts) {
    const chMongoId = ytDoc._id.toString();
    try {
      const tokenRes = await ensureFreshChannelToken(ytDoc);
      if (!tokenRes.ok) throw new Error(tokenRes.error);
      let uploadsPlaylistId = ytDoc.uploadsPlaylistId || "";
      if (!uploadsPlaylistId) {
        const ch = await fetchMyYouTubeChannel(tokenRes.accessToken);
        uploadsPlaylistId = ch?.uploadsPlaylistId || "";
      }
      const ytVideos = await fetchMyYouTubeVideos(tokenRes.accessToken, uploadsPlaylistId);
      for (const v of ytVideos) {
        const isFutureSchedule =
          Boolean(v.publishAt) && new Date(v.publishAt!).getTime() > Date.now();
        const status: DriveVideoStatus = isFutureSchedule
          ? "scheduled"
          : v.privacyStatus === "public"
            ? "published"
            : "unpublished";
        pushUnique({
          id: v.id,
          title: v.title,
          platform: "youtube",
          channel: ytDoc.accountName || ytDoc.handle,
          channelId: chMongoId,
          status,
          source: "youtube",
          uploadedAt: v.publishedAt || null,
          createdAt: v.publishedAt || new Date().toISOString(),
          externalUrl: v.url || `https://www.youtube.com/watch?v=${v.id}`,
        });
      }
    } catch {
      // Preserve previously cached YouTube videos for this channel so transient API errors never wipe them
      const cached = (previousState?.videos || []).filter(
        (v) => v.source === "youtube" && (v.channelId === chMongoId || v.channel === ytDoc.accountName),
      );
      for (const c of cached) pushUnique(c);
    }
  }

  // 4. Live Facebook Videos & Reels across ALL connected Facebook Pages owned by this user
  const fbAccounts = connectedAccounts.filter((acc) => acc.platform === "facebook");
  for (const fbDoc of fbAccounts) {
    const chMongoId = fbDoc._id.toString();
    const pageId = fbDoc.channelId || "";
    const pageToken = decryptSecret(fbDoc.accessToken || "");
    if (!pageId || !pageToken) continue;

    try {
      const fbRes = await fetchFacebookPageVideos(pageId, pageToken, fbDoc.accountName, 100);
      for (const v of fbRes.videos) {
        const status: DriveVideoStatus =
          v.status === "published"
            ? "published"
            : v.status === "scheduled"
              ? "scheduled"
              : "unpublished";
        pushUnique({
          id: v.id,
          title: v.title,
          platform: "facebook",
          channel: fbDoc.accountName || fbDoc.handle,
          channelId: chMongoId,
          status,
          source: "facebook",
          uploadedAt: v.publishedAt || null,
          createdAt: v.publishedAt || new Date().toISOString(),
          externalUrl: v.permalinkUrl || "",
        });
      }
    } catch {
      const cached = (previousState?.videos || []).filter(
        (v) => v.source === "facebook" && (v.channelId === chMongoId || v.channel === fbDoc.accountName),
      );
      for (const c of cached) pushUnique(c);
    }
  }

  // Sort newest first
  videos.sort(
    (a, b) =>
      new Date(b.uploadedAt || b.createdAt).getTime() -
      new Date(a.uploadedAt || a.createdAt).getTime(),
  );

  // Accurate multi-platform & status summary counts
  const vidbrixPublished = videos.filter(
    (v) => v.platform === "vidbrix" && v.status === "published",
  ).length;
  const youtubePublished = videos.filter(
    (v) => v.platform === "youtube" && v.status === "published",
  ).length;
  const facebookPublished = videos.filter(
    (v) => v.platform === "facebook" && v.status === "published",
  ).length;
  const pendingTotal = videos.filter((v) => v.status === "pending").length;
  const draftTotal = videos.filter((v) => v.status === "draft").length;
  const unpublishedTotal = videos.filter((v) => v.status === "unpublished").length;

  return {
    lastSyncedAt: new Date().toISOString(),
    summary: {
      mediaTotal: videos.length,
      pendingTotal,
      draftTotal,
      unpublishedTotal,
      vidbrixPublished,
      youtubePublished,
      facebookPublished,
    },
    channels,
    videos,
  };
}

// ---------------------------------------------------------------------------
// Webhook Registration (`changes.watch`), Lazy Renewal & Stop
// ---------------------------------------------------------------------------

export async function registerDriveWebhook(
  accessToken: string,
  conn: IGoogleDriveConnection,
  origin?: string,
): Promise<{ active: boolean; note?: string }> {
  const baseUrl = (origin || getAppUrl()).replace(/\/+$/, "");
  if (!/^https:\/\//i.test(baseUrl) || /localhost|127\.0\.0\.1/i.test(baseUrl)) {
    return {
      active: false,
      note: "Google Drive webhooks require a public HTTPS URL (use Sync Now locally).",
    };
  }

  // Stop previous webhook channel cleanly before registering a new one
  if (conn.webhookChannelId && conn.webhookResourceId) {
    await stopDriveWebhook(accessToken, conn.webhookChannelId, conn.webhookResourceId).catch(
      () => undefined,
    );
  }

  const tokenRes = await fetch(`${DRIVE_API_BASE}/changes/startPageToken`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!tokenRes.ok) {
    return { active: false, note: `Could not fetch Drive startPageToken (HTTP ${tokenRes.status}).` };
  }
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as { startPageToken?: string };
  const startPageToken = tokenJson.startPageToken || "1";

  const webhookChannelId = `vidbrix-drive-${crypto.randomUUID()}`;
  const webhookToken = crypto.randomBytes(24).toString("hex");
  const expirationMs = Date.now() + WEBHOOK_TTL_MS;
  const webhookAddress = `${baseUrl}/api/webhooks/google-drive`;

  const watchRes = await fetch(
    `${DRIVE_API_BASE}/changes/watch?pageToken=${encodeURIComponent(startPageToken)}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        id: webhookChannelId,
        type: "web_hook",
        address: webhookAddress,
        token: webhookToken,
        expiration: String(expirationMs),
      }),
      cache: "no-store",
    },
  );

  const watchJson = (await watchRes.json().catch(() => ({}))) as {
    id?: string;
    resourceId?: string;
    expiration?: string;
    error?: { message?: string };
  };

  if (!watchRes.ok || !watchJson.resourceId) {
    return {
      active: false,
      note: watchJson.error?.message || `Webhook watch registration failed (HTTP ${watchRes.status}).`,
    };
  }

  conn.webhookChannelId = watchJson.id || webhookChannelId;
  conn.webhookResourceId = watchJson.resourceId;
  conn.webhookToken = webhookToken;
  conn.webhookExpiration = new Date(Number(watchJson.expiration || expirationMs));
  conn.startPageToken = startPageToken;
  return { active: true };
}

export async function stopDriveWebhook(
  accessToken: string,
  channelId: string,
  resourceId: string,
): Promise<void> {
  if (!channelId || !resourceId) return;
  await fetch(`${DRIVE_API_BASE}/channels/stop`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ id: channelId, resourceId }),
    cache: "no-store",
  }).catch(() => undefined);
}

export async function maybeRenewDriveWebhook(
  conn: IGoogleDriveConnection,
  origin?: string,
): Promise<void> {
  if (!conn.connected) return;
  const expMs = conn.webhookExpiration ? new Date(conn.webhookExpiration).getTime() : 0;
  if (expMs > Date.now() + WEBHOOK_RENEW_THRESHOLD_MS) return;

  try {
    const accessToken = await ensureFreshDriveToken(conn, origin);
    const res = await registerDriveWebhook(accessToken, conn, origin);
    if (res.active) {
      await conn.save();
    }
  } catch {
    // Non-fatal lazy renewal
  }
}

// ---------------------------------------------------------------------------
// Workspace Initialization & AI Template Refresh
// ---------------------------------------------------------------------------

export async function initializeUserDriveWorkspace(
  userId: string,
  origin?: string,
): Promise<IGoogleDriveConnection> {
  await connectDB();
  const conn = await GoogleDriveConnection.findOne({ userId }).select(
    "+accessToken +refreshToken +webhookToken",
  );
  if (!conn || !conn.connected) {
    throw new Error("Google Drive is not connected for this user.");
  }

  const accessToken = await ensureFreshDriveToken(conn, origin);

  // 1. Ensure folder hierarchy: AgentApp -> ai, automation, channels
  conn.rootFolderId = await findOrCreateDriveFolder(accessToken, "AgentApp");
  conn.aiFolderId = await findOrCreateDriveFolder(accessToken, "ai", conn.rootFolderId);
  conn.automationFolderId = await findOrCreateDriveFolder(
    accessToken,
    "automation",
    conn.rootFolderId,
  );
  conn.channelsFolderId = await findOrCreateDriveFolder(
    accessToken,
    "channels",
    conn.rootFolderId,
  );
  conn.publicVideosFolderId = await findOrCreateDriveFolder(
    accessToken,
    "public_videos",
    conn.rootFolderId,
  );
  conn.publicVideosPublishedFolderId = await findOrCreateDriveFolder(
    accessToken,
    "published",
    conn.publicVideosFolderId,
  );

  // 2. Write centralized AI instruction & template files inside AgentApp/ai/
  conn.geminiPromptFileId = await createOrUpdateDriveTextFile(accessToken, {
    fileId: conn.geminiPromptFileId || undefined,
    name: "gemini_prompt.txt",
    parentId: conn.aiFolderId,
    content: GEMINI_PROMPT_TXT,
    mimeType: "text/plain",
  });

  conn.antigravityPromptFileId = await createOrUpdateDriveTextFile(accessToken, {
    fileId: conn.antigravityPromptFileId || undefined,
    name: "antigravity_prompt.txt",
    parentId: conn.aiFolderId,
    content: ANTIGRAVITY_PROMPT_TXT,
    mimeType: "text/plain",
  });

  conn.defaultTemplatesFileId = await createOrUpdateDriveTextFile(accessToken, {
    fileId: conn.defaultTemplatesFileId || undefined,
    name: "default_templates.json",
    parentId: conn.aiFolderId,
    content: JSON.stringify(DEFAULT_TEMPLATES_JSON, null, 2),
    mimeType: "application/json",
  });

  conn.publicVideoTemplateFileId = await createOrUpdateDriveTextFile(accessToken, {
    fileId: conn.publicVideoTemplateFileId || undefined,
    name: "public_video_template.json",
    parentId: conn.aiFolderId,
    content: JSON.stringify(PUBLIC_VIDEO_TEMPLATE_JSON, null, 2),
    mimeType: "application/json",
  });

  // 3. Create automation/commands.json & logs.json ONLY if missing (never wipe existing history)
  const existingCommandsId =
    conn.commandsFileId || (await findDriveFileInFolder(accessToken, "commands.json", conn.automationFolderId));
  if (existingCommandsId) {
    conn.commandsFileId = existingCommandsId;
  } else {
    conn.commandsFileId = await createOrUpdateDriveTextFile(accessToken, {
      name: "commands.json",
      parentId: conn.automationFolderId,
      content: JSON.stringify(buildInitialCommandsFile(), null, 2),
      mimeType: "application/json",
    });
  }

  // 3b. Ensure live Google Sheet command queue (`AgentApp/automation/AgentApp_Commands`)
  try {
    await ensureCommandsSpreadsheet(accessToken, conn);
  } catch (sheetErr) {
    console.error("[google-sheets] Non-fatal init error:", sheetErr);
  }

  const existingLogsId =
    conn.logsFileId || (await findDriveFileInFolder(accessToken, "logs.json", conn.automationFolderId));
  if (existingLogsId) {
    conn.logsFileId = existingLogsId;
  } else {
    conn.logsFileId = await createOrUpdateDriveTextFile(accessToken, {
      name: "logs.json",
      parentId: conn.automationFolderId,
      content: JSON.stringify(buildInitialLogsFile(), null, 2),
      mimeType: "application/json",
    });
  }

  // 4. Sync dynamic channel folders (0 channels -> empty channels/; N channels -> pending/ & completed/)
  await syncUserChannelFolders(accessToken, conn, userId);

  // 5. Write fresh compact state.json
  const stateData = await buildCompactDriveState(userId);
  conn.stateFileId = await createOrUpdateDriveTextFile(accessToken, {
    fileId: conn.stateFileId || undefined,
    name: "state.json",
    parentId: conn.automationFolderId,
    content: JSON.stringify(stateData, null, 2),
    mimeType: "application/json",
  });

  // 6. Register webhook (when running on public HTTPS)
  const webhookRes = await registerDriveWebhook(accessToken, conn, origin);
  conn.lastError = webhookRes.active ? null : webhookRes.note || null;
  conn.lastSyncedAt = new Date();
  conn.lastAppWriteAt = new Date();
  await conn.save();

  return conn;
}

/**
 * Refreshes ONLY `AgentApp/ai/*` files from app defaults.
 * NEVER touches any user prompt files inside `AgentApp/channels/*`.
 */
export async function updateUserDriveAiTemplates(
  userId: string,
  origin?: string,
): Promise<{ updatedFiles: string[] }> {
  await connectDB();
  const conn = await GoogleDriveConnection.findOne({ userId, connected: true }).select(
    "+accessToken +refreshToken",
  );
  if (!conn) {
    throw new Error("Google Drive is not connected.");
  }

  const accessToken = await ensureFreshDriveToken(conn, origin);
  if (!conn.rootFolderId) {
    conn.rootFolderId = await findOrCreateDriveFolder(accessToken, "AgentApp");
  }
  if (!conn.aiFolderId) {
    conn.aiFolderId = await findOrCreateDriveFolder(accessToken, "ai", conn.rootFolderId);
  }

  conn.geminiPromptFileId = await createOrUpdateDriveTextFile(accessToken, {
    fileId: conn.geminiPromptFileId || undefined,
    name: "gemini_prompt.txt",
    parentId: conn.aiFolderId,
    content: GEMINI_PROMPT_TXT,
    mimeType: "text/plain",
  });

  conn.antigravityPromptFileId = await createOrUpdateDriveTextFile(accessToken, {
    fileId: conn.antigravityPromptFileId || undefined,
    name: "antigravity_prompt.txt",
    parentId: conn.aiFolderId,
    content: ANTIGRAVITY_PROMPT_TXT,
    mimeType: "text/plain",
  });

  conn.defaultTemplatesFileId = await createOrUpdateDriveTextFile(accessToken, {
    fileId: conn.defaultTemplatesFileId || undefined,
    name: "default_templates.json",
    parentId: conn.aiFolderId,
    content: JSON.stringify(DEFAULT_TEMPLATES_JSON, null, 2),
    mimeType: "application/json",
  });

  conn.publicVideoTemplateFileId = await createOrUpdateDriveTextFile(accessToken, {
    fileId: conn.publicVideoTemplateFileId || undefined,
    name: "public_video_template.json",
    parentId: conn.aiFolderId,
    content: JSON.stringify(PUBLIC_VIDEO_TEMPLATE_JSON, null, 2),
    mimeType: "application/json",
  });

  // Ensure AgentApp/public_videos/ & published/ exist without touching existing files
  if (!conn.publicVideosFolderId) {
    conn.publicVideosFolderId = await findOrCreateDriveFolder(
      accessToken,
      "public_videos",
      conn.rootFolderId,
    );
  }
  if (!conn.publicVideosPublishedFolderId && conn.publicVideosFolderId) {
    conn.publicVideosPublishedFolderId = await findOrCreateDriveFolder(
      accessToken,
      "published",
      conn.publicVideosFolderId,
    );
  }

  // Also ensure AgentApp_Commands sheet exists inside automation/ without touching existing rows
  if (!conn.automationFolderId) {
    conn.automationFolderId = await findOrCreateDriveFolder(
      accessToken,
      "automation",
      conn.rootFolderId,
    );
  }
  try {
    await ensureCommandsSpreadsheet(accessToken, conn);
  } catch (sheetErr) {
    console.error("[google-sheets] Non-fatal template sync error:", sheetErr);
  }

  conn.lastAppWriteAt = new Date();
  await conn.save();

  return {
    updatedFiles: [
      "AgentApp/ai/gemini_prompt.txt",
      "AgentApp/ai/antigravity_prompt.txt",
      "AgentApp/ai/default_templates.json",
      "AgentApp/ai/public_video_template.json",
    ],
  };
}

// ---------------------------------------------------------------------------
// Google Sheets Live Command Queue (`AgentApp/automation/AgentApp_Commands`)
// ---------------------------------------------------------------------------

export interface SheetCommandRow {
  rowNumber: number; // 1-based row index in Google Sheet (data rows start at 2)
  id: string;
  action: string;
  videoId: string;
  platform: string;
  channel: string;
  payload: string;
  status: string;
  createdAt: string;
  executedAt: string;
  result: string;
  error: string;
}

async function findSpreadsheetInFolder(
  accessToken: string,
  name: string,
  parentId: string,
): Promise<string | null> {
  const safeName = name.replace(/'/g, "\\'");
  const q = `name = '${safeName}' and mimeType = '${SPREADSHEET_MIME_TYPE}' and '${parentId}' in parents and trashed = false`;
  const params = new URLSearchParams({ q, fields: "files(id,name)", pageSize: "5" });
  const res = await fetch(`${DRIVE_API_BASE}/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { files?: Array<{ id: string }> };
  return json.files?.[0]?.id || null;
}

/**
 * Ensures `AgentApp/automation/AgentApp_Commands` exists with a `commands` tab
 * and the exact Row 1 header columns. Never deletes or overwrites existing rows.
 */
export async function ensureCommandsSpreadsheet(
  accessToken: string,
  conn: IGoogleDriveConnection,
): Promise<string> {
  if (!conn.automationFolderId) {
    throw new Error("automation/ folder is not initialized.");
  }

  let sheetId = (conn.commandsSheetId || "").trim();

  // Verify existing sheetId is still alive and not trashed
  if (sheetId) {
    const check = await fetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(sheetId)}?fields=id,trashed`,
      { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" },
    );
    if (!check.ok) {
      sheetId = "";
    } else {
      const meta = (await check.json().catch(() => ({}))) as { trashed?: boolean };
      if (meta.trashed) sheetId = "";
    }
  }

  // Search automation/ folder for an existing AgentApp_Commands sheet
  if (!sheetId) {
    const found = await findSpreadsheetInFolder(
      accessToken,
      COMMANDS_SHEET_NAME,
      conn.automationFolderId,
    );
    if (found) sheetId = found;
  }

  // Create spreadsheet directly inside AgentApp/automation/ if missing
  let newlyCreated = false;
  if (!sheetId) {
    const createRes = await fetch(`${DRIVE_API_BASE}/files?fields=id`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: COMMANDS_SHEET_NAME,
        mimeType: SPREADSHEET_MIME_TYPE,
        parents: [conn.automationFolderId],
      }),
      cache: "no-store",
    });
    const createJson = (await createRes.json().catch(() => ({}))) as {
      id?: string;
      error?: { message?: string };
    };
    if (!createRes.ok || !createJson.id) {
      throw new Error(
        createJson.error?.message ||
          `Failed to create ${COMMANDS_SHEET_NAME} Google Sheet (HTTP ${createRes.status}).`,
      );
    }
    sheetId = createJson.id;
    newlyCreated = true;
  }

  // Inspect tabs via Google Sheets API
  const metaRes = await fetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(sheetId)}?fields=sheets(properties(sheetId,title))`,
    { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" },
  );
  const metaJson = (await metaRes.json().catch(() => ({}))) as {
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
    error?: { message?: string };
  };
  if (!metaRes.ok) {
    throw new Error(
      metaJson.error?.message ||
        `Google Sheets API error (HTTP ${metaRes.status}). Ensure Google Sheets API is enabled in Google Cloud Console.`,
    );
  }

  const tabs = metaJson.sheets || [];
  const hasCommandsTab = tabs.some(
    (s) => (s.properties?.title || "").toLowerCase() === COMMANDS_TAB_NAME,
  );

  if (!hasCommandsTab) {
    const firstSheetId = tabs[0]?.properties?.sheetId;
    const requests =
      newlyCreated && typeof firstSheetId === "number"
        ? [
            {
              updateSheetProperties: {
                properties: { sheetId: firstSheetId, title: COMMANDS_TAB_NAME },
                fields: "title",
              },
            },
          ]
        : [
            {
              addSheet: {
                properties: { title: COMMANDS_TAB_NAME },
              },
            },
          ];

    const batchRes = await fetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(sheetId)}:batchUpdate`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ requests }),
        cache: "no-store",
      },
    );
    if (!batchRes.ok) {
      const errJson = (await batchRes.json().catch(() => ({}))) as {
        error?: { message?: string };
      };
      throw new Error(
        errJson.error?.message || `Failed to create "${COMMANDS_TAB_NAME}" tab in ${COMMANDS_SHEET_NAME}.`,
      );
    }
  }

  // Ensure Row 1 header columns exist (ONLY write if Row 1 is empty — never overwrite existing rows)
  const headerRange = encodeURIComponent(`${COMMANDS_TAB_NAME}!A1:K1`);
  const headerRes = await fetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(sheetId)}/values/${headerRange}`,
    { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" },
  );
  const headerJson = (await headerRes.json().catch(() => ({}))) as {
    values?: string[][];
  };
  const existingHeader = headerJson.values?.[0] || [];
  const hasAnyHeaderCell = existingHeader.some((c) => String(c || "").trim().length > 0);

  if (!hasAnyHeaderCell) {
    await fetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(sheetId)}/values/${headerRange}?valueInputOption=RAW`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          range: `${COMMANDS_TAB_NAME}!A1:K1`,
          majorDimension: "ROWS",
          values: [[...COMMANDS_SHEET_HEADERS]],
        }),
        cache: "no-store",
      },
    );
  }

  conn.commandsSheetId = sheetId;
  return sheetId;
}

async function readCommandsSheetRows(
  accessToken: string,
  spreadsheetId: string,
): Promise<SheetCommandRow[]> {
  const range = encodeURIComponent(`${COMMANDS_TAB_NAME}!A2:K1000`);
  const res = await fetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${range}`,
    { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" },
  );
  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(
      errJson.error?.message || `Failed to read ${COMMANDS_SHEET_NAME} rows (HTTP ${res.status}).`,
    );
  }
  const json = (await res.json()) as { values?: string[][] };
  const rows = Array.isArray(json.values) ? json.values : [];

  return rows.map((cols, idx) => ({
    rowNumber: idx + 2,
    id: String(cols[0] ?? "").trim(),
    action: String(cols[1] ?? "").trim().toLowerCase(),
    videoId: String(cols[2] ?? "").trim(),
    platform: String(cols[3] ?? "").trim().toLowerCase(),
    channel: String(cols[4] ?? "").trim(),
    payload: String(cols[5] ?? "").trim(),
    status: String(cols[6] ?? "").trim().toLowerCase(),
    createdAt: String(cols[7] ?? "").trim(),
    executedAt: String(cols[8] ?? "").trim(),
    result: String(cols[9] ?? "").trim(),
    error: String(cols[10] ?? "").trim(),
  }));
}

/**
 * Surgically updates ONLY columns G (`status`) and optionally I:K (`executedAt`, `result`, `error`)
 * on the exact target row — never touches columns A:F, H, or any other row in the sheet.
 */
async function updateCommandSheetRowCells(
  accessToken: string,
  spreadsheetId: string,
  rowNumber: number,
  fields: {
    status: "processing" | "done" | "failed";
    executedAt?: string;
    result?: string;
    error?: string;
  },
): Promise<void> {
  const data: Array<{ range: string; values: string[][] }> = [
    {
      range: `${COMMANDS_TAB_NAME}!G${rowNumber}:G${rowNumber}`,
      values: [[fields.status]],
    },
  ];

  if (
    fields.executedAt !== undefined ||
    fields.result !== undefined ||
    fields.error !== undefined
  ) {
    // Google Sheets single cell limit is 50,000 chars; cap safely at 45,000 chars
    const safeResult = (fields.result ?? "").slice(0, 45_000);
    const safeError = (fields.error ?? "").slice(0, 5_000);
    data.push({
      range: `${COMMANDS_TAB_NAME}!I${rowNumber}:K${rowNumber}`,
      values: [[fields.executedAt ?? "", safeResult, safeError]],
    });
  }

  const res = await fetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        valueInputOption: "RAW",
        data,
      }),
      cache: "no-store",
    },
  );
  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(
      errJson.error?.message || `Failed to update row ${rowNumber} in ${COMMANDS_SHEET_NAME}.`,
    );
  }
}

export function parseSheetRowToCommand(
  row: SheetCommandRow,
): { ok: true; cmd: DriveCommandItem } | { ok: false; error: string } {
  const action = row.action as DriveCommandAction;
  const rawPlatform = row.platform || (action === "search_video" ? "all" : "vidbrix");
  const platform: DriveCommandItem["platform"] =
    rawPlatform === "youtube" || rawPlatform === "facebook" || rawPlatform === "all"
      ? rawPlatform
      : "vidbrix";

  const splitIds = row.videoId
    ? row.videoId
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const cmd: DriveCommandItem = {
    id: row.id || `row_${row.rowNumber}`,
    action,
    videoId: splitIds.length === 1 ? splitIds[0] : "",
    videoIds: splitIds.length > 1 ? splitIds : undefined,
    platform,
    channel: row.channel,
    status: "pending",
    createdAt: row.createdAt || new Date().toISOString(),
    executedAt: null,
    result: null,
    error: null,
  };

  if (action === "search_video") {
    cmd.query = row.payload;
  } else if (action === "update_title") {
    cmd.title = row.payload;
  } else if (action === "update_metadata") {
    if (!row.payload) {
      return {
        ok: false,
        error: 'Missing JSON payload for update_metadata (e.g. {"title":"...","description":"...","tags":[...]}).',
      };
    }
    try {
      const parsed = JSON.parse(row.payload) as {
        title?: string;
        description?: string;
        tags?: string[];
      };
      if (typeof parsed.title === "string") cmd.title = parsed.title;
      if (typeof parsed.description === "string") cmd.description = parsed.description;
      if (Array.isArray(parsed.tags)) cmd.tags = parsed.tags.map((t) => String(t));
    } catch {
      return { ok: false, error: "Invalid JSON in payload column for update_metadata." };
    }
  } else if (row.payload) {
    // Detect `public_videos/<videoId>.json` or `<videoId>.json` file reference
    const lowerPayload = row.payload.toLowerCase();
    if (
      lowerPayload.startsWith("public_videos/") ||
      lowerPayload.endsWith(".json")
    ) {
      cmd.payloadPath = row.payload;
    } else if (row.payload.startsWith("{")) {
      // Optional inline JSON payload for publish / push / unpublish / private
      try {
        const parsed = JSON.parse(row.payload) as {
          title?: string;
          description?: string;
          tags?: string[];
        };
        if (typeof parsed.title === "string") cmd.title = parsed.title;
        if (typeof parsed.description === "string") cmd.description = parsed.description;
        if (Array.isArray(parsed.tags)) cmd.tags = parsed.tags.map((t) => String(t));
      } catch {
        // Ignore non-JSON note payload for publish/private
      }
    }
  }

  return { ok: true, cmd };
}

// ---------------------------------------------------------------------------
// Dedicated `AgentApp/public_videos/<videoId>.json` SEO Publisher & Archiver
// ---------------------------------------------------------------------------

async function moveDriveFileToFolder(
  accessToken: string,
  fileId: string,
  fromParentId: string,
  toParentId: string,
): Promise<boolean> {
  if (!fileId || !fromParentId || !toParentId || fromParentId === toParentId) return false;
  const params = new URLSearchParams({
    addParents: toParentId,
    removeParents: fromParentId,
    fields: "id,parents",
  });
  const res = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?${params.toString()}`,
    {
      method: "PATCH",
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    },
  );
  return res.ok;
}

async function readDriveFileOrGoogleDocText(
  accessToken: string,
  fileId: string,
): Promise<string | null> {
  const meta = await fetchDriveFileMeta(accessToken, fileId);
  if (!meta || meta.trashed) return null;
  if (meta.mimeType === "application/vnd.google-apps.document") {
    const res = await fetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/export?mimeType=text%2Fplain`,
      { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" },
    );
    return res.ok ? await res.text() : null;
  }
  return readDriveTextFile(accessToken, fileId);
}

/**
 * Validates and publishes a Vidbrix public video page using a structured JSON SEO package
 * from `AgentApp/public_videos/<videoId>.json`. Strictly scoped to `userId`.
 */
export async function publishPublicVideoFromJsonPayload(
  userId: string,
  rawPayload: Partial<PublicVideoJsonPayload>,
  fallbackVideoId?: string,
  fallbackChannel?: string,
): Promise<
  | { ok: true; id: string; slug: string; title: string; liveUrl: string; note: string }
  | { ok: false; error: string }
> {
  const videoId = String(rawPayload.videoId || fallbackVideoId || "").trim();
  const title = String(rawPayload.title || "").trim();
  const metaTitle = String(rawPayload.metaTitle || "").trim();
  const metaDescription = String(rawPayload.metaDescription || "").trim();
  const rawSlug = String(rawPayload.slug || "").trim();
  const language = String(rawPayload.language || "en").trim() || "en";
  const category = String(rawPayload.category || "").trim();
  const thumbnailAlt = String(rawPayload.thumbnailAlt || "").trim();
  const rawArticleHtml = String(rawPayload.articleHtml || "").trim();
  const channelHint = String(rawPayload.channel || fallbackChannel || "").trim();

  // 1. Validate required fields
  const missing: string[] = [];
  if (!videoId) missing.push("videoId");
  if (!title) missing.push("title");
  if (!rawSlug) missing.push("slug");
  if (!metaDescription) missing.push("metaDescription");
  if (!rawArticleHtml) missing.push("articleHtml");
  if (missing.length > 0) {
    return {
      ok: false,
      error: `Missing required field(s) in public_videos JSON: ${missing.join(", ")}.`,
    };
  }

  const sanitizedArticle = sanitizeArticleHtml(rawArticleHtml);
  if (!hasMeaningfulArticleContent(sanitizedArticle)) {
    return {
      ok: false,
      error: "articleHtml does not contain meaningful readable content after sanitization.",
    };
  }

  const normalizedSlug = slugify(rawSlug);
  if (!normalizedSlug) {
    return { ok: false, error: `Invalid slug "${rawSlug}".` };
  }

  const cleanTags = Array.isArray(rawPayload.tags)
    ? rawPayload.tags.map((t) => String(t || "").trim()).filter(Boolean).slice(0, 30)
    : [];

  const cleanFaq = Array.isArray(rawPayload.faq)
    ? rawPayload.faq
        .map((f) => ({
          question: String(f?.question || "").trim(),
          answer: String(f?.answer || "").trim(),
        }))
        .filter((f) => f.question && f.answer)
        .slice(0, 20)
    : [];

  // 2. Check for slug collision with another user's video
  const existingBySlug = await PublicVideo.findOne({ slug: normalizedSlug });
  if (existingBySlug && existingBySlug.userId.toString() !== userId) {
    return {
      ok: false,
      error: `Slug "${normalizedSlug}" is already in use by another video. Choose a unique slug.`,
    };
  }

  // 3. Match video in user's own DB (PublicVideo OR Media Library VideoAsset, including YouTube IDs like yR2Q7EQzT2g)
  const dbUser = await User.findById(userId).select("role").lean();
  const isAdmin = dbUser?.role === "admin";
  const assetOwnerFilter = isAdmin
    ? { $or: [{ userId }, { userId: null }, { userId: { $exists: false } }] }
    : { userId };

  const isMongoId = /^[a-f\d]{24}$/i.test(videoId);

  let targetPublicVideo =
    existingBySlug ||
    (isMongoId ? await PublicVideo.findOne({ _id: videoId, userId }) : null) ||
    (await PublicVideo.findOne({ userId, sourceVideoId: videoId }));

  const escapedId = videoId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const matchedAsset = await VideoAsset.findOne({
    $and: [
      assetOwnerFilter,
      {
        $or: [
          ...(isMongoId ? [{ _id: videoId }] : []),
          { "platformStatus.youtube.externalId": videoId },
          { "platformStatus.youtube.url": { $regex: escapedId, $options: "i" } },
          { "platformStatus.facebook.externalId": videoId },
          { slug: videoId.toLowerCase() },
        ],
      },
    ],
  }).lean();

  if (!targetPublicVideo && !matchedAsset) {
    return {
      ok: false,
      error: `No matching video found in your Media Library or Vidbrix database for videoId "${videoId}". Ensure the video exists in your Media Library (or is linked to YouTube ID "${videoId}").`,
    };
  }

  // 4. Resolve owned CreatorProfile for this user
  const userProfiles = await CreatorProfile.find({ userId }).sort({ createdAt: 1 }).lean();
  if (userProfiles.length === 0) {
    return {
      ok: false,
      error: "No Vidbrix Creator Channel found for your account. Create a channel in Dashboard -> Public Video first.",
    };
  }

  const lowerChannel = channelHint.toLowerCase();
  const chosenProfile =
    (lowerChannel &&
      userProfiles.find(
        (p) =>
          (p.displayName || "").toLowerCase() === lowerChannel ||
          (p.handle || "").toLowerCase() === lowerChannel ||
          (p.displayName || "").toLowerCase().includes(lowerChannel),
      )) ||
    userProfiles[0];

  // 5. Create or update the PublicVideo record cleanly
  if (targetPublicVideo) {
    targetPublicVideo.title = title;
    targetPublicVideo.metaTitle = metaTitle || title;
    targetPublicVideo.metaDescription = metaDescription;
    targetPublicVideo.slug = normalizedSlug;
    targetPublicVideo.language = language;
    targetPublicVideo.category = category;
    targetPublicVideo.tags = cleanTags;
    targetPublicVideo.thumbnailAlt = thumbnailAlt || title;
    targetPublicVideo.faq = cleanFaq;
    targetPublicVideo.sourceVideoId = videoId;
    targetPublicVideo.articleContent = sanitizedArticle;
    targetPublicVideo.profileId = chosenProfile._id;
    if (!targetPublicVideo.videoUrl && matchedAsset?.cloudinaryUrl) {
      targetPublicVideo.videoUrl = matchedAsset.cloudinaryUrl;
      targetPublicVideo.r2VideoKey = matchedAsset.cloudinaryPublicId || "";
    }
    if (!targetPublicVideo.thumbnailUrl && matchedAsset?.thumbnailUrl) {
      targetPublicVideo.thumbnailUrl = matchedAsset.thumbnailUrl;
    }
    targetPublicVideo.status = "published";
    targetPublicVideo.isPublic = true;
    await targetPublicVideo.save();
  } else {
    const isShort = matchedAsset!.aspectRatio === "9:16";
    targetPublicVideo = await PublicVideo.create({
      userId,
      profileId: chosenProfile._id,
      slug: normalizedSlug,
      title,
      metaTitle: metaTitle || title,
      metaDescription,
      language,
      category,
      tags: cleanTags,
      thumbnailAlt: thumbnailAlt || title,
      faq: cleanFaq,
      sourceVideoId: videoId,
      articleContent: sanitizedArticle,
      videoType: isShort ? "short" : "video",
      aspectRatio: isShort ? "9:16" : "16:9",
      r2VideoKey: matchedAsset!.cloudinaryPublicId || "",
      videoUrl: matchedAsset!.cloudinaryUrl || "",
      thumbnailUrl: matchedAsset!.thumbnailUrl || "",
      durationSec: Number(matchedAsset!.durationSec || 0),
      status: "published",
      isPublic: true,
      sitemapStatus: "pending_approval",
      inSitemap: false,
      sitemapRequestedAt: new Date(),
    });
  }

  const watchPath = targetPublicVideo.videoType === "short" ? "shorts" : "watch";
  const liveUrl = `${SITE_CONFIG.siteUrl}/${watchPath}/${targetPublicVideo.slug}`;

  return {
    ok: true,
    id: targetPublicVideo._id.toString(),
    slug: targetPublicVideo.slug,
    title: targetPublicVideo.title,
    liveUrl,
    note: `Published Vidbrix SEO video "${targetPublicVideo.title}" -> ${liveUrl}`,
  };
}

// ---------------------------------------------------------------------------
// Safe Command Queue Executor (With Lock, Idempotency, Batch & Search Support)
// ---------------------------------------------------------------------------

async function executeExternalYouTubeMutation(
  userId: string,
  videoId: string,
  cmd: DriveCommandItem,
): Promise<{ ok: boolean; videoId: string; title?: string; source: "youtube"; note: string }> {
  const ytAccounts = await PlatformAccount.find({
    userId,
    platform: "youtube",
    connected: true,
  })
    .select("+accessToken +refreshToken")
    .sort({ isDefault: -1, updatedAt: -1 });

  if (ytAccounts.length === 0) {
    return {
      ok: false,
      videoId,
      source: "youtube",
      note: "No connected YouTube channel found for your account.",
    };
  }

  // Prioritize channel matching `cmd.channel` (by name, handle, or channelId) if specified
  const channelHint = (cmd.channel || "").trim().toLowerCase();
  const ordered = channelHint
    ? [
        ...ytAccounts.filter(
          (a) =>
            (a.accountName || "").toLowerCase() === channelHint ||
            (a.handle || "").toLowerCase() === channelHint ||
            (a.channelId || "").toLowerCase() === channelHint ||
            (a.accountName || "").toLowerCase().includes(channelHint),
        ),
        ...ytAccounts.filter(
          (a) =>
            (a.accountName || "").toLowerCase() !== channelHint &&
            (a.handle || "").toLowerCase() !== channelHint &&
            (a.channelId || "").toLowerCase() !== channelHint &&
            !(a.accountName || "").toLowerCase().includes(channelHint),
        ),
      ]
    : ytAccounts;

  const patch: {
    privacyStatus?: "public" | "private" | "unlisted";
    title?: string;
    description?: string;
    tags?: string[];
  } = {};

  if (cmd.action === "private" || cmd.action === "unpublish") {
    patch.privacyStatus = "private";
  } else if (cmd.action === "publish" || cmd.action === "push") {
    patch.privacyStatus = "public";
    if (cmd.title?.trim()) patch.title = cmd.title.trim();
    if (cmd.description?.trim()) patch.description = cmd.description.trim();
    if (Array.isArray(cmd.tags) && cmd.tags.length > 0) patch.tags = cmd.tags;
  } else if (cmd.action === "update_title") {
    if (!cmd.title?.trim()) {
      return { ok: false, videoId, source: "youtube", note: "Missing new title for update_title." };
    }
    patch.title = cmd.title.trim();
  } else if (cmd.action === "update_metadata") {
    if (cmd.title?.trim()) patch.title = cmd.title.trim();
    if (cmd.description?.trim()) patch.description = cmd.description.trim();
    if (Array.isArray(cmd.tags) && cmd.tags.length > 0) patch.tags = cmd.tags;
  }

  let lastError = `YouTube video "${videoId}" not found on your connected channels.`;
  for (const acc of ordered) {
    const tokenRes = await ensureFreshChannelToken(acc);
    if (!tokenRes.ok) {
      lastError = tokenRes.error || lastError;
      continue;
    }
    const res = await updateYouTubeVideoSurgical(tokenRes.accessToken, videoId, patch);
    if (res.ok) {
      return {
        ok: true,
        videoId: res.id,
        title: res.title,
        source: "youtube",
        note: `Updated YouTube video "${res.title}" (${res.id}) on ${acc.accountName || acc.handle} -> privacyStatus=${res.privacyStatus}.`,
      };
    }
    lastError = res.error;
  }

  return { ok: false, videoId, source: "youtube", note: lastError };
}

async function executeExternalFacebookMutation(
  userId: string,
  videoId: string,
  cmd: DriveCommandItem,
): Promise<{ ok: boolean; videoId: string; title?: string; source: "facebook"; note: string }> {
  const fbAccounts = await PlatformAccount.find({
    userId,
    platform: "facebook",
    connected: true,
  })
    .select("+accessToken")
    .sort({ isDefault: -1, updatedAt: -1 });

  if (fbAccounts.length === 0) {
    return {
      ok: false,
      videoId,
      source: "facebook",
      note: "No connected Facebook Page found for your account.",
    };
  }

  const channelHint = (cmd.channel || "").trim().toLowerCase();
  const ordered = channelHint
    ? [
        ...fbAccounts.filter(
          (a) =>
            (a.accountName || "").toLowerCase().includes(channelHint) ||
            (a.channelId || "").toLowerCase() === channelHint,
        ),
        ...fbAccounts.filter(
          (a) =>
            !(a.accountName || "").toLowerCase().includes(channelHint) &&
            (a.channelId || "").toLowerCase() !== channelHint,
        ),
      ]
    : fbAccounts;

  const params = new URLSearchParams();
  if (cmd.action === "private" || cmd.action === "unpublish") {
    params.set("published", "false");
  } else if (cmd.action === "publish" || cmd.action === "push") {
    params.set("published", "true");
  }
  if (cmd.title?.trim()) params.set("title", cmd.title.trim());
  if (cmd.description?.trim()) params.set("description", cmd.description.trim());

  let lastError = `Failed to update Facebook video "${videoId}".`;
  for (const acc of ordered) {
    const pageToken = decryptSecret(acc.accessToken || "");
    if (!pageToken) continue;
    const bodyParams = new URLSearchParams(params);
    bodyParams.set("access_token", pageToken);

    const res = await fetch(`https://graph.facebook.com/v22.0/${encodeURIComponent(videoId)}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: bodyParams.toString(),
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      error?: { message?: string };
    };
    if (res.ok && json.success !== false) {
      return {
        ok: true,
        videoId,
        source: "facebook",
        note: `Updated Facebook video "${videoId}" on ${acc.accountName || acc.channelId} (${cmd.action}).`,
      };
    }
    lastError = json.error?.message || lastError;
  }

  return { ok: false, videoId, source: "facebook", note: lastError };
}

async function executeSingleVideoMutation(
  userId: string,
  isAdmin: boolean,
  videoId: string,
  cmd: DriveCommandItem,
): Promise<{ ok: boolean; videoId: string; title?: string; source?: string; note: string }> {
  const cleanId = String(videoId || "").trim();
  if (!cleanId) {
    return { ok: false, videoId: cleanId, note: `Invalid or missing videoId "${cleanId}".` };
  }

  const isMongoObjectId = /^[a-f\d]{24}$/i.test(cleanId);

  // External YouTube / Facebook video IDs (non-Mongo IDs such as YouTube "p8t7auq-gdI")
  if (!isMongoObjectId) {
    if (cmd.platform === "facebook") {
      return executeExternalFacebookMutation(userId, cleanId, cmd);
    }
    if (cmd.platform === "youtube" || cmd.platform === "all") {
      return executeExternalYouTubeMutation(userId, cleanId, cmd);
    }
    return {
      ok: false,
      videoId: cleanId,
      note: `Video ID "${cleanId}" is not a Vidbrix ID. Set platform to "youtube" or "facebook" for external video IDs.`,
    };
  }

  // 1. Try owned PublicVideo first (strictly scoped to userId)
  const pubVideo = await PublicVideo.findOne({ _id: cleanId, userId });
  if (pubVideo) {
    if (cmd.action === "publish" || cmd.action === "push") {
      if (typeof cmd.title === "string" && cmd.title.trim()) {
        pubVideo.title = cmd.title.trim();
      }
      if (typeof cmd.description === "string" && cmd.description.trim()) {
        pubVideo.articleContent = sanitizeArticleHtml(cmd.description);
      }
      if (!hasMeaningfulArticleContent(pubVideo.articleContent || "")) {
        return {
          ok: false,
          videoId: cleanId,
          title: pubVideo.title,
          source: "public_video",
          note: "Cannot publish Vidbrix public video without a companion HTML article.",
        };
      }
      pubVideo.status = "published";
      pubVideo.isPublic = true;
      await pubVideo.save();
      return {
        ok: true,
        videoId: cleanId,
        title: pubVideo.title,
        source: "public_video",
        note: `Published Vidbrix video "${pubVideo.title}" (/${pubVideo.slug}).`,
      };
    }

    if (cmd.action === "unpublish" || cmd.action === "private") {
      pubVideo.status = "draft";
      pubVideo.isPublic = false;
      await pubVideo.save();
      return {
        ok: true,
        videoId: cleanId,
        title: pubVideo.title,
        source: "public_video",
        note: `Set Vidbrix video "${pubVideo.title}" to private/draft.`,
      };
    }

    if (cmd.action === "update_title") {
      if (typeof cmd.title !== "string" || !cmd.title.trim()) {
        return {
          ok: false,
          videoId,
          title: pubVideo.title,
          source: "public_video",
          note: "Missing new title for update_title.",
        };
      }
      pubVideo.title = cmd.title.trim();
      await pubVideo.save();
      return {
        ok: true,
        videoId,
        title: pubVideo.title,
        source: "public_video",
        note: `Updated Vidbrix video title to "${pubVideo.title}".`,
      };
    }

    if (cmd.action === "update_metadata") {
      let changed = false;
      if (typeof cmd.title === "string" && cmd.title.trim()) {
        pubVideo.title = cmd.title.trim();
        changed = true;
      }
      if (typeof cmd.description === "string" && cmd.description.trim()) {
        pubVideo.articleContent = sanitizeArticleHtml(cmd.description);
        changed = true;
      }
      if (!changed) {
        return {
          ok: false,
          videoId,
          title: pubVideo.title,
          source: "public_video",
          note: "No non-empty metadata fields provided for update_metadata.",
        };
      }
      await pubVideo.save();
      return {
        ok: true,
        videoId,
        title: pubVideo.title,
        source: "public_video",
        note: `Updated metadata/article for Vidbrix video "${pubVideo.title}".`,
      };
    }
  }

  // 2. Try owned VideoAsset (admin can also access legacy unassigned VideoAsset docs)
  const assetFilter = isAdmin
    ? { _id: videoId, $or: [{ userId }, { userId: null }, { userId: { $exists: false } }] }
    : { _id: videoId, userId };
  const asset = await VideoAsset.findOne(assetFilter);
  if (asset) {
    if (cmd.action === "update_title") {
      if (typeof cmd.title !== "string" || !cmd.title.trim()) {
        return {
          ok: false,
          videoId,
          title: asset.title,
          source: "media_library",
          note: "Missing new title for update_title.",
        };
      }
      asset.title = cmd.title.trim();
      await asset.save();
      return {
        ok: true,
        videoId,
        title: asset.title,
        source: "media_library",
        note: `Updated Media Library title to "${asset.title}".`,
      };
    }

    if (cmd.action === "update_metadata") {
      let changed = false;
      if (typeof cmd.title === "string" && cmd.title.trim()) {
        asset.title = cmd.title.trim();
        changed = true;
      }
      if (typeof cmd.description === "string" && cmd.description.trim()) {
        asset.description = cmd.description.trim();
        changed = true;
      }
      if (Array.isArray(cmd.tags) && cmd.tags.length > 0) {
        asset.tags = cmd.tags.map((t) => String(t).trim()).filter(Boolean);
        changed = true;
      }
      if (!changed) {
        return {
          ok: false,
          videoId,
          title: asset.title,
          source: "media_library",
          note: "No non-empty metadata fields provided for update_metadata.",
        };
      }
      await asset.save();
      return {
        ok: true,
        videoId,
        title: asset.title,
        source: "media_library",
        note: `Updated Media Library metadata for "${asset.title}".`,
      };
    }

    if (cmd.action === "unpublish" || cmd.action === "private") {
      asset.status = "draft";
      await asset.save();
      return {
        ok: true,
        videoId,
        title: asset.title,
        source: "media_library",
        note: `Marked Media Library asset "${asset.title}" as private/draft.`,
      };
    }

    if (cmd.action === "publish" || cmd.action === "push") {
      if (typeof cmd.title === "string" && cmd.title.trim()) {
        asset.title = cmd.title.trim();
      }
      if (typeof cmd.description === "string" && cmd.description.trim()) {
        asset.description = cmd.description.trim();
      }
      if (Array.isArray(cmd.tags) && cmd.tags.length > 0) {
        asset.tags = cmd.tags.map((t) => String(t).trim()).filter(Boolean);
      }
      asset.status = "published";
      await asset.save();
      return {
        ok: true,
        videoId,
        title: asset.title,
        source: "media_library",
        note: `Queued/marked "${asset.title}" ready for ${cmd.platform || "platform"} publishing.`,
      };
    }
  }

  return {
    ok: false,
    videoId,
    note: `Video "${videoId}" was not found or does not belong to your account.`,
  };
}

export async function executeDriveCommandForUser(
  userId: string,
  cmd: DriveCommandItem,
  stateSnapshot?: DriveStateFile | null,
): Promise<{ ok: boolean; note: string; result: unknown }> {
  if (!SAFE_COMMAND_ACTIONS.has(cmd.action)) {
    return {
      ok: false,
      result: null,
      note: `Rejected unsupported or unsafe action "${String(cmd.action)}". Allowed: publish, unpublish, update_title, update_metadata, push, search_video.`,
    };
  }

  const dbUser = await User.findById(userId).select("role").lean();
  const isAdmin = dbUser?.role === "admin";
  const assetOwnerFilter = isAdmin
    ? { $or: [{ userId }, { userId: null }, { userId: { $exists: false } }] }
    : { userId };

  // Read-only full-database + multi-platform video search
  if (cmd.action === "search_video") {
    const rawQuery = String(cmd.query || cmd.title || "").trim();
    const q = rawQuery.toLowerCase();
    const platformFilter = String(cmd.platform || "all").trim().toLowerCase();
    const channelFilter = String(cmd.channel || "").trim().toLowerCase();

    const snapshot = stateSnapshot || (await buildCompactDriveState(userId));

    // Enrich with searchable text (description, articleContent, tags, slug) strictly for this user
    const [pubExtras, assetExtras] = await Promise.all([
      PublicVideo.find({ userId }).select("_id slug articleContent").lean(),
      VideoAsset.find(assetOwnerFilter).select("_id description tags").lean(),
    ]);

    const extraTextById = new Map<string, string>();
    for (const pv of pubExtras) {
      extraTextById.set(
        pv._id.toString(),
        `${pv.slug || ""} ${String(pv.articleContent || "").replace(/<[^>]+>/g, " ")}`.toLowerCase(),
      );
    }
    for (const a of assetExtras) {
      const tagsStr = Array.isArray(a.tags) ? a.tags.join(" ") : "";
      extraTextById.set(
        a._id.toString(),
        `${a.description || ""} ${tagsStr}`.toLowerCase(),
      );
    }

    const matches = snapshot.videos
      .filter((v) => {
        if (platformFilter && platformFilter !== "all" && v.platform.toLowerCase() !== platformFilter) {
          return false;
        }
        if (
          channelFilter &&
          !v.channel.toLowerCase().includes(channelFilter) &&
          !v.channelId.toLowerCase().includes(channelFilter)
        ) {
          return false;
        }
        if (!q) return true;
        const haystack = [
          v.id,
          v.title,
          v.channel,
          v.platform,
          v.status,
          v.source,
          v.externalUrl,
          extraTextById.get(v.id) || "",
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(q);
      })
      .slice(0, 100)
      .map((v) => ({
        id: v.id,
        title: v.title,
        platform: v.platform,
        channel: v.channel,
        channelId: v.channelId,
        status: v.status,
        source: v.source,
        uploadedAt: v.uploadedAt,
        createdAt: v.createdAt,
        externalUrl: v.externalUrl,
      }));

    return {
      ok: true,
      result: matches,
      note: `Found ${matches.length} matching video(s) for "${rawQuery}" (platform: ${platformFilter || "all"}).`,
    };
  }

  // Resolve target IDs: supports single `videoId`, comma-separated `videoId`, and batch `videoIds: []`
  const targetIds = Array.from(
    new Set(
      [
        ...(Array.isArray(cmd.videoIds) ? cmd.videoIds : []),
        ...(cmd.videoId ? String(cmd.videoId).split(",") : []),
      ]
        .map((id) => String(id || "").trim())
        .filter(Boolean),
    ),
  );

  if (targetIds.length === 0) {
    return {
      ok: false,
      result: null,
      note: `Missing videoId or videoIds for action "${cmd.action}".`,
    };
  }

  // Single-video mutation
  if (targetIds.length === 1) {
    const res = await executeSingleVideoMutation(userId, isAdmin, targetIds[0], cmd);
    return {
      ok: res.ok,
      result: res,
      note: res.note,
    };
  }

  // Batch mutation (publish / unpublish / push across multiple videoIds)
  if (cmd.action === "update_title" || cmd.action === "update_metadata") {
    return {
      ok: false,
      result: null,
      note: `Action "${cmd.action}" only supports a single videoId to prevent accidental bulk overwrites.`,
    };
  }

  const itemResults: Array<{ ok: boolean; videoId: string; title?: string; source?: string; note: string }> = [];
  let succeeded = 0;
  let failed = 0;

  for (const vid of targetIds) {
    const res = await executeSingleVideoMutation(userId, isAdmin, vid, cmd);
    itemResults.push(res);
    if (res.ok) succeeded += 1;
    else failed += 1;
  }

  return {
    ok: failed === 0 && succeeded > 0,
    result: {
      total: targetIds.length,
      succeeded,
      failed,
      items: itemResults,
    },
    note: `Batch ${cmd.action}: ${succeeded}/${targetIds.length} succeeded${failed > 0 ? `, ${failed} failed` : ""}.`,
  };
}

export async function runUserDriveSyncAndCommands(
  userId: string,
  triggerSource: "manual" | "webhook" = "manual",
  origin?: string,
): Promise<{
  skipped?: boolean;
  reason?: string;
  executedCount: number;
  succeededCount: number;
  failedCount: number;
  channelsSynced: number;
}> {
  if (!isDatabaseConfigured()) {
    throw new Error("Database is not configured.");
  }
  await connectDB();

  const now = new Date();
  // Atomic per-user lock to prevent duplicate concurrent executions
  const conn = await GoogleDriveConnection.findOneAndUpdate(
    {
      userId,
      connected: true,
      $or: [{ processingLockUntil: null }, { processingLockUntil: { $lt: now } }],
    },
    {
      $set: { processingLockUntil: new Date(now.getTime() + PROCESSING_LOCK_MS) },
    },
    { new: true },
  ).select("+accessToken +refreshToken +webhookToken");

  if (!conn) {
    return {
      skipped: true,
      reason: "Connection not found or sync already in progress.",
      executedCount: 0,
      succeededCount: 0,
      failedCount: 0,
      channelsSynced: 0,
    };
  }

  try {
    const accessToken = await ensureFreshDriveToken(conn, origin);
    const processedSet = new Set(conn.lastProcessedCommandIds || []);

    // 1A. Ensure `public_videos/` folder + live Google Sheet command queue (`AgentApp/automation/AgentApp_Commands`)
    if (conn.rootFolderId && !conn.publicVideosFolderId) {
      conn.publicVideosFolderId = await findOrCreateDriveFolder(
        accessToken,
        "public_videos",
        conn.rootFolderId,
      );
    }
    if (conn.publicVideosFolderId && !conn.publicVideosPublishedFolderId) {
      conn.publicVideosPublishedFolderId = await findOrCreateDriveFolder(
        accessToken,
        "published",
        conn.publicVideosFolderId,
      );
    }

    let sheetId = "";
    let pendingSheetRows: SheetCommandRow[] = [];
    let sheetErrorNote: string | null = null;

    if (conn.automationFolderId) {
      try {
        sheetId = await ensureCommandsSpreadsheet(accessToken, conn);
        const allSheetRows = await readCommandsSheetRows(accessToken, sheetId);
        pendingSheetRows = allSheetRows.filter(
          (r) =>
            r.status === "pending" &&
            r.action.length > 0 &&
            !(r.id && processedSet.has(r.id)),
        );
      } catch (sheetErr) {
        sheetErrorNote =
          sheetErr instanceof Error ? sheetErr.message : "Google Sheets queue unavailable.";
        console.error("[google-sheets] Sync read error:", sheetErrorNote);
      }
    }

    // 1B. Legacy fallback: read commands.json (preserving all existing entries and templates)
    const rawCommandsText = conn.commandsFileId
      ? await readDriveTextFile(accessToken, conn.commandsFileId)
      : null;

    const defaultCommandsFile = buildInitialCommandsFile();
    let commandsFile: DriveCommandsFile = defaultCommandsFile;
    if (rawCommandsText) {
      try {
        const parsed = JSON.parse(rawCommandsText) as Partial<DriveCommandsFile>;
        commandsFile = {
          lastUpdated: parsed.lastUpdated || new Date().toISOString(),
          commandTemplate: parsed.commandTemplate || defaultCommandsFile.commandTemplate,
          searchCommandTemplate:
            parsed.searchCommandTemplate || defaultCommandsFile.searchCommandTemplate,
          commands: Array.isArray(parsed.commands) ? parsed.commands : [],
        };
      } catch {
        // Keep default structure if file was temporarily malformed
      }
    }

    const pendingJsonCommands = commandsFile.commands.filter(
      (c) => c && c.status === "pending" && c.id && !processedSet.has(c.id),
    );

    const totalPending = pendingSheetRows.length + pendingJsonCommands.length;

    // Infinite Loop Protection: if triggered by a webhook shortly after our own write AND no pending commands exist, exit cleanly without writing to Drive!
    const lastWriteMs = conn.lastAppWriteAt ? new Date(conn.lastAppWriteAt).getTime() : 0;
    if (
      triggerSource === "webhook" &&
      totalPending === 0 &&
      Date.now() - lastWriteMs < LOOP_GUARD_WINDOW_MS
    ) {
      return {
        skipped: true,
        reason: "Ignored self-triggered webhook event (loop guard).",
        executedCount: 0,
        succeededCount: 0,
        failedCount: 0,
        channelsSynced: conn.channelFolders.length,
      };
    }

    // Read previous state.json once so cached external YouTube/Facebook videos are preserved if an external API temporarily fails
    let previousState: DriveStateFile | null = null;
    if (conn.stateFileId) {
      const rawStateText = await readDriveTextFile(accessToken, conn.stateFileId);
      if (rawStateText) {
        try {
          previousState = JSON.parse(rawStateText) as DriveStateFile;
        } catch {
          previousState = null;
        }
      }
    }

    // Build a pre-execution snapshot only if any pending command needs search_video
    let searchSnapshot: DriveStateFile | null = null;
    const needsSearchSnapshot =
      pendingSheetRows.some((r) => r.action === "search_video") ||
      pendingJsonCommands.some((c) => c.action === "search_video");
    if (needsSearchSnapshot) {
      searchSnapshot = await buildCompactDriveState(userId, previousState);
    }

    // 2A. Execute pending rows from `AgentApp_Commands` Google Sheet (surgical per-row write-back)
    const newLogs: DriveLogEntry[] = [];
    let succeededCount = 0;
    let failedCount = 0;

    for (const row of pendingSheetRows) {
      const rowKey = row.id || `sheet_row_${row.rowNumber}`;
      // Immediately mark row as `processing` so concurrent syncs never double-run it
      if (sheetId) {
        await updateCommandSheetRowCells(accessToken, sheetId, row.rowNumber, {
          status: "processing",
        });
      }

      const parsed = parseSheetRowToCommand(row);
      const executedAt = new Date().toISOString();

      if (!parsed.ok) {
        failedCount += 1;
        processedSet.add(rowKey);
        if (sheetId) {
          await updateCommandSheetRowCells(accessToken, sheetId, row.rowNumber, {
            status: "failed",
            executedAt,
            result: "",
            error: parsed.error,
          });
        }
        newLogs.push({
          id: `log_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`,
          timestamp: executedAt,
          commandId: rowKey,
          action: row.action,
          channel: row.channel,
          platform: row.platform || "vidbrix",
          videoId: row.videoId,
          title: row.payload,
          status: "failed",
          note: parsed.error,
        });
        continue;
      }

      let execResult: { ok: boolean; note: string; result: unknown } = {
        ok: false,
        note: "",
        result: null,
      };

      // Check if this command references `AgentApp/public_videos/<videoId>.json` (explicit payloadPath OR auto-discovery for vidbrix publish)
      const wantsPublicVideoJson =
        parsed.cmd.action === "publish_public_video" ||
        Boolean(parsed.cmd.payloadPath) ||
        ((parsed.cmd.action === "publish" || parsed.cmd.action === "push") &&
          parsed.cmd.platform === "vidbrix" &&
          Boolean(parsed.cmd.videoId));

      let handledByPublicVideoJson = false;
      if (wantsPublicVideoJson && conn.publicVideosFolderId) {
        const rawPath = (parsed.cmd.payloadPath || "").trim();
        const fileName = rawPath
          ? rawPath.replace(/^\/?AgentApp\//i, "").replace(/^public_videos\//i, "")
          : parsed.cmd.videoId
            ? `${parsed.cmd.videoId}.json`
            : "";

        if (fileName) {
          const jsonFileId = await findDriveFileInFolder(
            accessToken,
            fileName,
            conn.publicVideosFolderId,
          );

          if (jsonFileId) {
            handledByPublicVideoJson = true;
            const rawJsonText = await readDriveFileOrGoogleDocText(accessToken, jsonFileId);
            if (!rawJsonText) {
              execResult = {
                ok: false,
                result: null,
                note: `Could not read "public_videos/${fileName}" from Google Drive.`,
              };
            } else {
              try {
                const jsonPayload = JSON.parse(rawJsonText) as Partial<PublicVideoJsonPayload>;
                const pubRes = await publishPublicVideoFromJsonPayload(
                  userId,
                  jsonPayload,
                  parsed.cmd.videoId || "",
                  parsed.cmd.channel || "",
                );
                if (pubRes.ok) {
                  // Archive processed JSON file into `AgentApp/public_videos/published/`
                  if (conn.publicVideosPublishedFolderId) {
                    await moveDriveFileToFolder(
                      accessToken,
                      jsonFileId,
                      conn.publicVideosFolderId,
                      conn.publicVideosPublishedFolderId,
                    ).catch(() => false);
                  }
                  execResult = {
                    ok: true,
                    result: pubRes.liveUrl,
                    note: pubRes.note,
                  };
                } else {
                  // Keep JSON file in `public_videos/` on failure
                  execResult = {
                    ok: false,
                    result: null,
                    note: pubRes.error,
                  };
                }
              } catch {
                execResult = {
                  ok: false,
                  result: null,
                  note: `Invalid JSON syntax inside "public_videos/${fileName}".`,
                };
              }
            }
          } else if (parsed.cmd.action === "publish_public_video" || Boolean(parsed.cmd.payloadPath)) {
            handledByPublicVideoJson = true;
            execResult = {
              ok: false,
              result: null,
              note: `File "public_videos/${fileName}" was not found inside AgentApp/public_videos/.${
                !hasFullDriveAccessScope(conn.scope)
                  ? " Note: Reconnect Google Drive with full Drive scope so files created outside Vidbrix are visible."
                  : ""
              }`,
            };
          }
        }
      }

      if (!handledByPublicVideoJson) {
        execResult = await executeDriveCommandForUser(userId, parsed.cmd, searchSnapshot);
      }

      processedSet.add(rowKey);

      if (execResult.ok) succeededCount += 1;
      else failedCount += 1;

      const formattedResult =
        execResult.result !== null && execResult.result !== undefined
          ? typeof execResult.result === "string"
            ? execResult.result
            : JSON.stringify(execResult.result)
          : execResult.note;

      if (sheetId) {
        await updateCommandSheetRowCells(accessToken, sheetId, row.rowNumber, {
          status: execResult.ok ? "done" : "failed",
          executedAt,
          result: execResult.ok ? formattedResult : "",
          error: execResult.ok ? "" : execResult.note,
        });
      }

      newLogs.push({
        id: `log_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`,
        timestamp: executedAt,
        commandId: rowKey,
        action: parsed.cmd.action,
        channel: parsed.cmd.channel || "",
        platform: parsed.cmd.platform || "vidbrix",
        videoId:
          parsed.cmd.action === "search_video"
            ? `query:${parsed.cmd.query || ""}`
            : row.videoId || "",
        title: parsed.cmd.title || parsed.cmd.query || "",
        status: execResult.ok ? "success" : "failed",
        note: execResult.note,
      });
    }

    // 2B. Execute legacy commands.json pending entries (read-only fallback compatibility)
    for (const cmd of pendingJsonCommands) {
      const execResult = await executeDriveCommandForUser(userId, cmd, searchSnapshot);
      const executedAt = new Date().toISOString();
      cmd.status = execResult.ok ? "done" : "failed";
      cmd.executedAt = executedAt;
      cmd.result = execResult.result ?? null;
      cmd.error = execResult.ok ? null : execResult.note;
      processedSet.add(cmd.id);

      if (execResult.ok) succeededCount += 1;
      else failedCount += 1;

      const loggedVideoId =
        cmd.action === "search_video"
          ? `query:${cmd.query || ""}`
          : Array.isArray(cmd.videoIds) && cmd.videoIds.length > 0
            ? cmd.videoIds.join(",")
            : cmd.videoId || "";

      newLogs.push({
        id: `log_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`,
        timestamp: executedAt,
        commandId: cmd.id,
        action: cmd.action,
        channel: cmd.channel || "",
        platform: cmd.platform || "vidbrix",
        videoId: loggedVideoId,
        title: cmd.title || cmd.query || "",
        status: execResult.ok ? "success" : "failed",
        note: execResult.note,
      });
    }

    // 3. Write updated commands.json ONLY if legacy JSON commands were executed
    if (pendingJsonCommands.length > 0 && conn.automationFolderId) {
      commandsFile.lastUpdated = new Date().toISOString();
      conn.commandsFileId = await createOrUpdateDriveTextFile(accessToken, {
        fileId: conn.commandsFileId || undefined,
        name: "commands.json",
        parentId: conn.automationFolderId,
        content: JSON.stringify(commandsFile, null, 2),
        mimeType: "application/json",
      });
    }

    // 4. Sync dynamic channel folders (never touches files inside pending/ or completed/)
    const syncedChannels = await syncUserChannelFolders(accessToken, conn, userId);

    // 5. Refresh full multi-platform state.json (preserving cached external records on transient API failures)
    const stateData = await buildCompactDriveState(userId, previousState);
    conn.stateFileId = await createOrUpdateDriveTextFile(accessToken, {
      fileId: conn.stateFileId || undefined,
      name: "state.json",
      parentId: conn.automationFolderId,
      content: JSON.stringify(stateData, null, 2),
      mimeType: "application/json",
    });

    // 6. Append execution logs to logs.json (trimmed to last 200 entries)
    if (newLogs.length > 0 || triggerSource === "manual") {
      const rawLogsText = conn.logsFileId
        ? await readDriveTextFile(accessToken, conn.logsFileId)
        : null;
      let logsFile: DriveLogsFile = buildInitialLogsFile();
      if (rawLogsText) {
        try {
          const parsed = JSON.parse(rawLogsText) as Partial<DriveLogsFile>;
          logsFile = {
            lastUpdated: parsed.lastUpdated || new Date().toISOString(),
            logs: Array.isArray(parsed.logs) ? parsed.logs : [],
          };
        } catch {
          // fallback to empty
        }
      }

      if (newLogs.length > 0) {
        logsFile.logs.push(...newLogs);
      } else {
        logsFile.logs.push({
          id: `log_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`,
          timestamp: new Date().toISOString(),
          commandId: "",
          action: "sync",
          channel: "",
          platform: "system",
          videoId: "",
          title: "",
          status: "success",
          note: `Manual sync complete: ${syncedChannels.length} channel folder(s) verified, ${stateData.summary.mediaTotal} total videos indexed (Vidbrix: ${stateData.summary.vidbrixPublished}, YouTube: ${stateData.summary.youtubePublished}, Facebook: ${stateData.summary.facebookPublished}).`,
        });
      }

      if (logsFile.logs.length > MAX_LOGS_ENTRIES) {
        logsFile.logs = logsFile.logs.slice(-MAX_LOGS_ENTRIES);
      }
      logsFile.lastUpdated = new Date().toISOString();

      conn.logsFileId = await createOrUpdateDriveTextFile(accessToken, {
        fileId: conn.logsFileId || undefined,
        name: "logs.json",
        parentId: conn.automationFolderId,
        content: JSON.stringify(logsFile, null, 2),
        mimeType: "application/json",
      });
    }

    // 7. Lazily renew webhook if < 24h remain
    await maybeRenewDriveWebhook(conn, origin);

    conn.lastProcessedCommandIds = Array.from(processedSet).slice(-MAX_PROCESSED_IDS);
    conn.lastSyncedAt = new Date();
    conn.lastAppWriteAt = new Date();
    conn.lastError = sheetErrorNote;
    await conn.save();

    if (totalPending > 0) {
      await ActivityLog.create({
        source: "dashboard",
        userId,
        action: "publish",
        platform: "system",
        status: failedCount > 0 && succeededCount === 0 ? "failed" : "success",
        reason: `Google Drive (${triggerSource}) executed ${totalPending} command(s): ${succeededCount} succeeded, ${failedCount} failed.`,
      }).catch(() => undefined);
    }

    return {
      executedCount: totalPending,
      succeededCount,
      failedCount,
      channelsSynced: syncedChannels.length,
    };
  } finally {
    await GoogleDriveConnection.updateOne(
      { _id: conn._id },
      { $set: { processingLockUntil: null } },
    ).catch(() => undefined);
  }
}

/**
 * Non-blocking helper called whenever a user creates or connects a new channel.
 * Automatically creates `AgentApp/channels/<slug>/pending/` & `completed/` and updates `state.json`.
 */
export async function syncUserDriveChannelsIfConnected(userId: string): Promise<void> {
  if (!isDatabaseConfigured()) return;
  try {
    await connectDB();
    const conn = await GoogleDriveConnection.findOne({ userId, connected: true }).select(
      "+accessToken +refreshToken",
    );
    if (!conn || !conn.channelsFolderId) return;
    const accessToken = await ensureFreshDriveToken(conn);

    let previousState: DriveStateFile | null = null;
    if (conn.stateFileId) {
      const rawStateText = await readDriveTextFile(accessToken, conn.stateFileId);
      if (rawStateText) {
        try {
          previousState = JSON.parse(rawStateText) as DriveStateFile;
        } catch {
          previousState = null;
        }
      }
    }

    await syncUserChannelFolders(accessToken, conn, userId);
    const stateData = await buildCompactDriveState(userId, previousState);
    if (conn.automationFolderId) {
      conn.stateFileId = await createOrUpdateDriveTextFile(accessToken, {
        fileId: conn.stateFileId || undefined,
        name: "state.json",
        parentId: conn.automationFolderId,
        content: JSON.stringify(stateData, null, 2),
        mimeType: "application/json",
      });
    }
    conn.lastSyncedAt = new Date();
    conn.lastAppWriteAt = new Date();
    await conn.save();
  } catch (err) {
    console.error("[google-drive] Non-blocking channel sync error:", err);
  }
}

// ---------------------------------------------------------------------------
// Interactive Folder Explorer (Browse, View, Copy & Protected Deletion Rules)
// ---------------------------------------------------------------------------

const FOLDER_MIME_TYPE = "application/vnd.google-apps.folder";
const MAX_PREVIEW_BYTES = 2 * 1024 * 1024; // 2 MB text preview cap

const PROTECTED_ROOT_FOLDER_NAMES = new Set([
  "ai",
  "automation",
  "channels",
  "public_videos",
  "reports",
]);
const PROTECTED_CORE_FILE_NAMES = new Set([
  "state.json",
  "commands.json",
  "command.json",
  "agentapp_commands",
  "logs.json",
  "gemini_prompt.txt",
  "antigravity_prompt.txt",
  "default_templates.json",
  "public_video_template.json",
]);

export interface DriveExplorerItem {
  id: string;
  name: string;
  mimeType: string;
  isFolder: boolean;
  size: number | null;
  modifiedTime: string | null;
  webViewLink: string;
  protected: boolean;
  protectedReason: string | null;
}

export interface DriveBreadcrumb {
  id: string;
  name: string;
}

export class DriveExplorerError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  parents?: string[];
  trashed?: boolean;
}

async function fetchDriveFileMeta(
  accessToken: string,
  fileId: string,
): Promise<DriveFileMeta | null> {
  const url = `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size,modifiedTime,webViewLink,parents,trashed`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new DriveExplorerError(`Google Drive API error (HTTP ${res.status}).`, 502);
  }
  return (await res.json()) as DriveFileMeta;
}

/**
 * Verifies that `targetId` sits inside the user's own `AgentApp/` root folder
 * and returns the ordered breadcrumb trail from `AgentApp` down to `targetId`.
 */
async function verifyAndBuildBreadcrumbs(
  accessToken: string,
  targetId: string,
  rootFolderId: string,
): Promise<{ meta: DriveFileMeta; breadcrumbs: DriveBreadcrumb[] }> {
  const visited = new Set<string>();
  const chain: DriveBreadcrumb[] = [];
  let currentId = targetId;
  let targetMeta: DriveFileMeta | null = null;

  for (let depth = 0; depth < 12; depth += 1) {
    if (!currentId || visited.has(currentId)) break;
    visited.add(currentId);

    const meta = await fetchDriveFileMeta(accessToken, currentId);
    if (!meta || meta.trashed) {
      throw new DriveExplorerError("Folder or file not found in Google Drive.", 404);
    }
    if (depth === 0) targetMeta = meta;

    chain.unshift({ id: meta.id, name: meta.name });

    if (meta.id === rootFolderId) {
      return { meta: targetMeta!, breadcrumbs: chain };
    }

    const parentId = meta.parents?.[0];
    if (!parentId) break;
    currentId = parentId;
  }

  throw new DriveExplorerError("Access denied: item is outside your AgentApp/ workspace.", 403);
}

/**
 * Determines whether a Google Drive item is protected from deletion.
 * - Protected: `AgentApp/` root, top-level system folders (`ai`, `automation`, `channels`, `reports`),
 *   and core system/automation files (`state.json`, `commands.json`, `logs.json`, `gemini_prompt.txt`,
 *   `antigravity_prompt.txt`, `default_templates.json`).
 * - Deletable: individual channel subfolders inside `channels/<slug>/`, saved prompt `.txt` files
 *   inside `pending/` or `completed/`, and any other non-core files/folders.
 */
export function evaluateDriveItemProtection(
  conn: Pick<
    IGoogleDriveConnection,
    | "rootFolderId"
    | "aiFolderId"
    | "automationFolderId"
    | "channelsFolderId"
    | "publicVideosFolderId"
    | "publicVideosPublishedFolderId"
    | "stateFileId"
    | "commandsFileId"
    | "commandsSheetId"
    | "logsFileId"
    | "geminiPromptFileId"
    | "antigravityPromptFileId"
    | "defaultTemplatesFileId"
    | "publicVideoTemplateFileId"
  >,
  item: { id: string; name: string; mimeType: string },
  parentId: string,
): { protected: boolean; protectedReason: string | null } {
  const isFolder = item.mimeType === FOLDER_MIME_TYPE;
  const lowerName = item.name.trim().toLowerCase();

  // 1. Exact ID match against tracked system folders
  const protectedFolderIds = new Set(
    [
      conn.rootFolderId,
      conn.aiFolderId,
      conn.automationFolderId,
      conn.channelsFolderId,
      conn.publicVideosFolderId,
      conn.publicVideosPublishedFolderId,
    ].filter(Boolean),
  );
  if (protectedFolderIds.has(item.id)) {
    return { protected: true, protectedReason: "Core system folder" };
  }

  // 2. Exact ID match against tracked core files
  const protectedFileIds = new Set(
    [
      conn.stateFileId,
      conn.commandsFileId,
      conn.commandsSheetId,
      conn.logsFileId,
      conn.geminiPromptFileId,
      conn.antigravityPromptFileId,
      conn.defaultTemplatesFileId,
      conn.publicVideoTemplateFileId,
    ].filter(Boolean),
  );
  if (protectedFileIds.has(item.id)) {
    return { protected: true, protectedReason: "Core system file" };
  }

  // 3. Top-level protected folders directly inside AgentApp/ (e.g., reports/, channels/, ai/, automation/)
  if (isFolder && parentId === conn.rootFolderId && PROTECTED_ROOT_FOLDER_NAMES.has(lowerName)) {
    return { protected: true, protectedReason: "Protected workspace folder" };
  }

  // 4. Core automation/AI filenames
  if (!isFolder && PROTECTED_CORE_FILE_NAMES.has(lowerName)) {
    return { protected: true, protectedReason: "Core automation file" };
  }

  return { protected: false, protectedReason: null };
}

function buildFallbackDriveLink(id: string, isFolder: boolean): string {
  return isFolder
    ? `https://drive.google.com/drive/folders/${encodeURIComponent(id)}`
    : `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
}

export async function listUserDriveFolder(
  userId: string,
  requestedFolderId?: string | null,
): Promise<{
  currentFolder: { id: string; name: string; webViewLink: string };
  rootFolderId: string;
  breadcrumbs: DriveBreadcrumb[];
  items: DriveExplorerItem[];
  hasFullDriveScope: boolean;
}> {
  if (!isDatabaseConfigured()) {
    throw new DriveExplorerError("Database is not configured.", 500);
  }
  await connectDB();

  const conn = await GoogleDriveConnection.findOne({ userId, connected: true }).select(
    "+accessToken +refreshToken",
  );
  if (!conn || !conn.rootFolderId) {
    throw new DriveExplorerError("Google Drive is not connected for your account.", 404);
  }

  const accessToken = await ensureFreshDriveToken(conn);
  const folderId = (requestedFolderId || "").trim() || conn.rootFolderId;

  const { meta, breadcrumbs } = await verifyAndBuildBreadcrumbs(
    accessToken,
    folderId,
    conn.rootFolderId,
  );
  if (meta.mimeType !== FOLDER_MIME_TYPE) {
    throw new DriveExplorerError("Requested item is not a folder.", 400);
  }

  const q = `'${folderId.replace(/'/g, "\\'")}' in parents and trashed = false`;
  const params = new URLSearchParams({
    q,
    fields: "files(id,name,mimeType,size,modifiedTime,webViewLink)",
    orderBy: "folder,name",
    pageSize: "200",
  });

  const res = await fetch(`${DRIVE_API_BASE}/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new DriveExplorerError(`Failed to list Google Drive folder (HTTP ${res.status}).`, 502);
  }

  const json = (await res.json()) as { files?: DriveFileMeta[] };
  const rawFiles = Array.isArray(json.files) ? json.files : [];

  const items: DriveExplorerItem[] = rawFiles.map((f) => {
    const isFolder = f.mimeType === FOLDER_MIME_TYPE;
    const protection = evaluateDriveItemProtection(conn, f, folderId);
    const parsedSize = typeof f.size === "string" && /^\d+$/.test(f.size) ? Number(f.size) : null;

    return {
      id: f.id,
      name: f.name,
      mimeType: f.mimeType,
      isFolder,
      size: isFolder ? null : parsedSize,
      modifiedTime: f.modifiedTime || null,
      webViewLink: f.webViewLink || buildFallbackDriveLink(f.id, isFolder),
      protected: protection.protected,
      protectedReason: protection.protectedReason,
    };
  });

  // Sort folders first, then alphabetically by name
  items.sort((a, b) => {
    if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });

  return {
    currentFolder: {
      id: meta.id,
      name: meta.name,
      webViewLink: meta.webViewLink || buildFallbackDriveLink(meta.id, true),
    },
    rootFolderId: conn.rootFolderId,
    breadcrumbs,
    items,
    hasFullDriveScope: hasFullDriveAccessScope(conn.scope),
  };
}

function isPreviewableTextFile(name: string, mimeType: string): boolean {
  if (
    mimeType.startsWith("text/") ||
    mimeType === "application/json" ||
    mimeType === "application/javascript" ||
    mimeType === "application/xml" ||
    mimeType === "application/x-yaml"
  ) {
    return true;
  }
  const lower = name.toLowerCase();
  return (
    lower.endsWith(".txt") ||
    lower.endsWith(".json") ||
    lower.endsWith(".md") ||
    lower.endsWith(".csv") ||
    lower.endsWith(".yaml") ||
    lower.endsWith(".yml") ||
    lower.endsWith(".html") ||
    lower.endsWith(".xml") ||
    lower.endsWith(".log")
  );
}

export async function readUserDriveFileContent(
  userId: string,
  fileId: string,
): Promise<{
  id: string;
  name: string;
  mimeType: string;
  size: number | null;
  modifiedTime: string | null;
  webViewLink: string;
  protected: boolean;
  protectedReason: string | null;
  isBinary: boolean;
  content: string | null;
}> {
  if (!isDatabaseConfigured()) {
    throw new DriveExplorerError("Database is not configured.", 500);
  }
  await connectDB();

  const conn = await GoogleDriveConnection.findOne({ userId, connected: true }).select(
    "+accessToken +refreshToken",
  );
  if (!conn || !conn.rootFolderId) {
    throw new DriveExplorerError("Google Drive is not connected for your account.", 404);
  }

  const accessToken = await ensureFreshDriveToken(conn);
  const { meta } = await verifyAndBuildBreadcrumbs(accessToken, fileId, conn.rootFolderId);

  if (meta.mimeType === FOLDER_MIME_TYPE) {
    throw new DriveExplorerError("Cannot read text content of a folder.", 400);
  }

  const parentId = meta.parents?.[0] || "";
  const protection = evaluateDriveItemProtection(conn, meta, parentId);
  const parsedSize =
    typeof meta.size === "string" && /^\d+$/.test(meta.size) ? Number(meta.size) : null;
  const webViewLink = meta.webViewLink || buildFallbackDriveLink(meta.id, false);

  // Support Google Docs saved by Gemini by exporting as plain text
  if (meta.mimeType === "application/vnd.google-apps.document") {
    const exportRes = await fetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(meta.id)}/export?mimeType=text%2Fplain`,
      { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" },
    );
    const exportedText = exportRes.ok ? await exportRes.text() : "";
    return {
      id: meta.id,
      name: meta.name,
      mimeType: meta.mimeType,
      size: parsedSize,
      modifiedTime: meta.modifiedTime || null,
      webViewLink,
      protected: protection.protected,
      protectedReason: protection.protectedReason,
      isBinary: false,
      content: exportedText,
    };
  }

  if (!isPreviewableTextFile(meta.name, meta.mimeType) || (parsedSize && parsedSize > MAX_PREVIEW_BYTES)) {
    return {
      id: meta.id,
      name: meta.name,
      mimeType: meta.mimeType,
      size: parsedSize,
      modifiedTime: meta.modifiedTime || null,
      webViewLink,
      protected: protection.protected,
      protectedReason: protection.protectedReason,
      isBinary: true,
      content: null,
    };
  }

  const content = await readDriveTextFile(accessToken, meta.id);
  return {
    id: meta.id,
    name: meta.name,
    mimeType: meta.mimeType,
    size: parsedSize,
    modifiedTime: meta.modifiedTime || null,
    webViewLink,
    protected: protection.protected,
    protectedReason: protection.protectedReason,
    isBinary: false,
    content: content ?? "",
  };
}

export async function deleteUserDriveItem(
  userId: string,
  fileId: string,
): Promise<{ deletedId: string; name: string; isFolder: boolean }> {
  if (!isDatabaseConfigured()) {
    throw new DriveExplorerError("Database is not configured.", 500);
  }
  await connectDB();

  const conn = await GoogleDriveConnection.findOne({ userId, connected: true }).select(
    "+accessToken +refreshToken",
  );
  if (!conn || !conn.rootFolderId) {
    throw new DriveExplorerError("Google Drive is not connected for your account.", 404);
  }

  const accessToken = await ensureFreshDriveToken(conn);
  const { meta } = await verifyAndBuildBreadcrumbs(accessToken, fileId, conn.rootFolderId);
  const parentId = meta.parents?.[0] || "";
  const protection = evaluateDriveItemProtection(conn, meta, parentId);

  if (protection.protected) {
    throw new DriveExplorerError(
      `Cannot delete "${meta.name}": ${protection.protectedReason || "Protected item"}.`,
      403,
    );
  }

  // Move to Google Drive Trash (safely removes folders + nested items and hides from trashed=false)
  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(meta.id)}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ trashed: true }),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new DriveExplorerError(`Failed to delete "${meta.name}" from Google Drive (HTTP ${res.status}).`, 502);
  }

  // If the deleted folder was a tracked channel folder, clean up its mapping on the connection
  const isFolder = meta.mimeType === FOLDER_MIME_TYPE;
  if (isFolder && Array.isArray(conn.channelFolders) && conn.channelFolders.length > 0) {
    const before = conn.channelFolders.length;
    conn.channelFolders = conn.channelFolders.filter(
      (cf) =>
        cf.folderId !== meta.id &&
        cf.pendingFolderId !== meta.id &&
        cf.completedFolderId !== meta.id,
    );
    if (conn.channelFolders.length !== before) {
      await conn.save();
    }
  }

  return {
    deletedId: meta.id,
    name: meta.name,
    isFolder,
  };
}
