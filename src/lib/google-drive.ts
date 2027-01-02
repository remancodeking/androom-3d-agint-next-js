import crypto from "node:crypto";
import { getAppUrl } from "@/lib/app-url";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  ANTIGRAVITY_PROMPT_TXT,
  buildInitialCommandsFile,
  buildInitialLogsFile,
  DEFAULT_TEMPLATES_JSON,
  GEMINI_PROMPT_TXT,
  type DriveCommandAction,
  type DriveCommandItem,
  type DriveCommandsFile,
  type DriveLogEntry,
  type DriveLogsFile,
  type DriveStateChannel,
  type DriveStateFile,
  type DriveStateVideo,
} from "@/lib/google-drive-templates";
import { hasMeaningfulArticleContent, sanitizeArticleHtml } from "@/lib/html-sanitizer";
import { slugify } from "@/lib/public-platform";
import { getYouTubeOAuthConfig } from "@/lib/youtube";
import {
  ActivityLog,
  CreatorProfile,
  GoogleDriveConnection,
  PlatformAccount,
  PublicVideo,
  VideoAsset,
  type IDriveChannelFolderMapping,
  type IGoogleDriveConnection,
} from "@/models";

const GOOGLE_AUTH_URI = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URI = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URI = "https://www.googleapis.com/oauth2/v2/userinfo";
const DRIVE_API_BASE = "https://www.googleapis.com/drive/v3";
const DRIVE_UPLOAD_BASE = "https://www.googleapis.com/upload/drive/v3";

const DRIVE_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/userinfo.email",
];

const SAFE_COMMAND_ACTIONS = new Set<DriveCommandAction>([
  "publish",
  "unpublish",
  "update_title",
  "update_metadata",
  "push",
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
// Compact `state.json` Builder (Fast for 500–1,000+ videos, ZERO secrets)
// ---------------------------------------------------------------------------

export async function buildCompactDriveState(userId: string): Promise<DriveStateFile> {
  const [channels, mediaAssets, publicVideos] = await Promise.all([
    collectUserChannelsForDrive(userId),
    VideoAsset.find({ userId })
      .select("_id title folder status channelId platformStatus createdAt")
      .sort({ createdAt: -1 })
      .limit(1000)
      .lean(),
    PublicVideo.find({ userId })
      .select("_id title profileId status isPublic createdAt")
      .sort({ createdAt: -1 })
      .limit(1000)
      .lean(),
  ]);

  const channelNameById = new Map(channels.map((c) => [c.id, c.name]));

  let youtubePublished = 0;
  let facebookPublished = 0;
  let pendingTotal = 0;
  const videos: DriveStateVideo[] = [];

  for (const a of mediaAssets) {
    const ytStatus = a.platformStatus?.youtube?.status || "not_uploaded";
    const fbStatus = a.platformStatus?.facebook?.status || "not_uploaded";
    const ttStatus = a.platformStatus?.tiktok?.status || "not_uploaded";

    if (ytStatus === "uploaded") youtubePublished += 1;
    if (fbStatus === "uploaded") facebookPublished += 1;

    const isPublished = ytStatus === "uploaded" || fbStatus === "uploaded" || ttStatus === "uploaded";
    const isScheduled = ytStatus === "scheduled" || fbStatus === "scheduled";
    const compactStatus: DriveStateVideo["status"] = isPublished
      ? "published"
      : isScheduled
        ? "scheduled"
        : "pending";
    if (compactStatus === "pending") pendingTotal += 1;

    const platform: DriveStateVideo["platform"] =
      a.folder === "facebook"
        ? "facebook"
        : a.folder === "tiktok"
          ? "tiktok"
          : "youtube";

    videos.push({
      id: a._id.toString(),
      title: a.title,
      platform,
      channel: (a.channelId && channelNameById.get(a.channelId.toString())) || "",
      status: compactStatus,
      source: "media_library",
      createdAt: a.createdAt ? new Date(a.createdAt).toISOString() : new Date().toISOString(),
    });
  }

  for (const pv of publicVideos) {
    const compactStatus: DriveStateVideo["status"] =
      pv.status === "published" ? "published" : "pending";
    if (compactStatus === "pending") pendingTotal += 1;

    videos.push({
      id: pv._id.toString(),
      title: pv.title,
      platform: "vidbrix",
      channel: (pv.profileId && channelNameById.get(pv.profileId.toString())) || "",
      status: compactStatus,
      source: "public_video",
      createdAt: pv.createdAt ? new Date(pv.createdAt).toISOString() : new Date().toISOString(),
    });
  }

  return {
    lastSyncedAt: new Date().toISOString(),
    summary: {
      mediaTotal: mediaAssets.length + publicVideos.length,
      pendingTotal,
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

  // 2. Write centralized AI instruction files inside AgentApp/ai/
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

  conn.lastAppWriteAt = new Date();
  await conn.save();

  return {
    updatedFiles: [
      "AgentApp/ai/gemini_prompt.txt",
      "AgentApp/ai/antigravity_prompt.txt",
      "AgentApp/ai/default_templates.json",
    ],
  };
}

// ---------------------------------------------------------------------------
// Safe Command Queue Executor (With Lock, Idempotency & Infinite Loop Guard)
// ---------------------------------------------------------------------------

async function executeSingleSafeCommand(
  userId: string,
  cmd: DriveCommandItem,
): Promise<{ ok: boolean; note: string }> {
  if (!SAFE_COMMAND_ACTIONS.has(cmd.action)) {
    return {
      ok: false,
      note: `Rejected unsupported or unsafe action "${String(cmd.action)}". Allowed: publish, unpublish, update_title, update_metadata, push.`,
    };
  }

  const videoId = String(cmd.videoId || "").trim();
  if (!videoId || !/^[a-f\d]{24}$/i.test(videoId)) {
    return { ok: false, note: `Invalid or missing videoId "${videoId}".` };
  }

  // Try owned PublicVideo first, then owned VideoAsset (strictly scoped to userId)
  const pubVideo = await PublicVideo.findOne({ _id: videoId, userId });
  if (pubVideo) {
    if (cmd.action === "publish" || cmd.action === "push") {
      if (cmd.title?.trim()) pubVideo.title = cmd.title.trim();
      if (cmd.description?.trim()) {
        pubVideo.articleContent = sanitizeArticleHtml(cmd.description);
      }
      if (!hasMeaningfulArticleContent(pubVideo.articleContent || "")) {
        return {
          ok: false,
          note: "Cannot publish Vidbrix public video without a companion HTML article.",
        };
      }
      pubVideo.status = "published";
      pubVideo.isPublic = true;
      await pubVideo.save();
      return { ok: true, note: `Published Vidbrix video "${pubVideo.title}" (/${pubVideo.slug}).` };
    }

    if (cmd.action === "unpublish") {
      pubVideo.status = "draft";
      pubVideo.isPublic = false;
      await pubVideo.save();
      return { ok: true, note: `Unpublished Vidbrix video "${pubVideo.title}" back to draft.` };
    }

    if (cmd.action === "update_title") {
      if (!cmd.title?.trim()) return { ok: false, note: "Missing new title for update_title." };
      pubVideo.title = cmd.title.trim();
      await pubVideo.save();
      return { ok: true, note: `Updated Vidbrix video title to "${pubVideo.title}".` };
    }

    if (cmd.action === "update_metadata") {
      if (cmd.title?.trim()) pubVideo.title = cmd.title.trim();
      if (cmd.description?.trim()) {
        pubVideo.articleContent = sanitizeArticleHtml(cmd.description);
      }
      await pubVideo.save();
      return { ok: true, note: `Updated metadata/article for Vidbrix video "${pubVideo.title}".` };
    }
  }

  const asset = await VideoAsset.findOne({ _id: videoId, userId });
  if (asset) {
    if (cmd.action === "update_title") {
      if (!cmd.title?.trim()) return { ok: false, note: "Missing new title for update_title." };
      asset.title = cmd.title.trim();
      await asset.save();
      return { ok: true, note: `Updated Media Library title to "${asset.title}".` };
    }

    if (cmd.action === "update_metadata") {
      if (cmd.title?.trim()) asset.title = cmd.title.trim();
      if (typeof cmd.description === "string" && cmd.description.trim()) {
        asset.description = cmd.description.trim();
      }
      if (Array.isArray(cmd.tags) && cmd.tags.length > 0) {
        asset.tags = cmd.tags.map((t) => String(t).trim()).filter(Boolean);
      }
      await asset.save();
      return { ok: true, note: `Updated Media Library metadata for "${asset.title}".` };
    }

    if (cmd.action === "unpublish") {
      asset.status = "draft";
      await asset.save();
      return { ok: true, note: `Marked Media Library asset "${asset.title}" as draft.` };
    }

    if (cmd.action === "publish" || cmd.action === "push") {
      if (cmd.title?.trim()) asset.title = cmd.title.trim();
      if (cmd.description?.trim()) asset.description = cmd.description.trim();
      if (Array.isArray(cmd.tags) && cmd.tags.length > 0) {
        asset.tags = cmd.tags.map((t) => String(t).trim()).filter(Boolean);
      }
      asset.status = "published";
      await asset.save();
      return {
        ok: true,
        note: `Queued/marked "${asset.title}" ready for ${cmd.platform || "platform"} publishing.`,
      };
    }
  }

  return {
    ok: false,
    note: `Video "${videoId}" was not found or does not belong to your account.`,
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

    // 1. Read commands.json
    const rawCommandsText = conn.commandsFileId
      ? await readDriveTextFile(accessToken, conn.commandsFileId)
      : null;

    let commandsFile: DriveCommandsFile = buildInitialCommandsFile();
    if (rawCommandsText) {
      try {
        const parsed = JSON.parse(rawCommandsText) as Partial<DriveCommandsFile>;
        commandsFile = {
          lastUpdated: parsed.lastUpdated || new Date().toISOString(),
          commandTemplate: parsed.commandTemplate || buildInitialCommandsFile().commandTemplate,
          commands: Array.isArray(parsed.commands) ? parsed.commands : [],
        };
      } catch {
        // Keep default structure if file was temporarily malformed
      }
    }

    const processedSet = new Set(conn.lastProcessedCommandIds || []);
    const pendingCommands = commandsFile.commands.filter(
      (c) => c && c.status === "pending" && c.id && !processedSet.has(c.id),
    );

    // Infinite Loop Protection: if triggered by a webhook shortly after our own write AND no pending commands exist, exit cleanly without writing to Drive!
    const lastWriteMs = conn.lastAppWriteAt ? new Date(conn.lastAppWriteAt).getTime() : 0;
    if (
      triggerSource === "webhook" &&
      pendingCommands.length === 0 &&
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

    // 2. Execute each pending command once (idempotent by command.id)
    const newLogs: DriveLogEntry[] = [];
    let succeededCount = 0;
    let failedCount = 0;

    for (const cmd of pendingCommands) {
      const execResult = await executeSingleSafeCommand(userId, cmd);
      const executedAt = new Date().toISOString();
      cmd.status = execResult.ok ? "done" : "failed";
      cmd.executedAt = executedAt;
      cmd.error = execResult.ok ? null : execResult.note;
      processedSet.add(cmd.id);

      if (execResult.ok) succeededCount += 1;
      else failedCount += 1;

      newLogs.push({
        id: `log_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`,
        timestamp: executedAt,
        commandId: cmd.id,
        action: cmd.action,
        channel: cmd.channel || "",
        platform: cmd.platform || "vidbrix",
        videoId: cmd.videoId || "",
        title: cmd.title || "",
        status: execResult.ok ? "success" : "failed",
        note: execResult.note,
      });
    }

    // 3. Write updated commands.json ONLY if commands were executed
    if (pendingCommands.length > 0 && conn.automationFolderId) {
      commandsFile.lastUpdated = new Date().toISOString();
      conn.commandsFileId = await createOrUpdateDriveTextFile(accessToken, {
        fileId: conn.commandsFileId || undefined,
        name: "commands.json",
        parentId: conn.automationFolderId,
        content: JSON.stringify(commandsFile, null, 2),
        mimeType: "application/json",
      });
    }

    // 4. Sync dynamic channel folders
    const syncedChannels = await syncUserChannelFolders(accessToken, conn, userId);

    // 5. Refresh compact state.json
    const stateData = await buildCompactDriveState(userId);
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
          note: `Manual sync complete: ${syncedChannels.length} channel folder(s) verified, ${stateData.summary.mediaTotal} videos indexed.`,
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
    conn.lastError = null;
    await conn.save();

    if (pendingCommands.length > 0) {
      await ActivityLog.create({
        source: "dashboard",
        userId,
        action: "publish",
        platform: "system",
        status: failedCount > 0 && succeededCount === 0 ? "failed" : "success",
        reason: `Google Drive (${triggerSource}) executed ${pendingCommands.length} command(s): ${succeededCount} succeeded, ${failedCount} failed.`,
      }).catch(() => undefined);
    }

    return {
      executedCount: pendingCommands.length,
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
    await syncUserChannelFolders(accessToken, conn, userId);
    const stateData = await buildCompactDriveState(userId);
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
