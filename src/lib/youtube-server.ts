import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken, type AuthTokenPayload } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { ensureFreshChannelToken } from "@/lib/token-queue";
import { PlatformAccount, type IPlatformAccount } from "@/models";

export const YT_API_BASE = "https://www.googleapis.com/youtube/v3";
export const YT_UPLOAD_BASE = "https://www.googleapis.com/upload/youtube/v3";
export const ACTIVE_CHANNEL_COOKIE_NAME = "agent_active_channel";

export interface YouTubeAuthContext {
  ok: true;
  session: AuthTokenPayload;
  accessToken: string;
  account: IPlatformAccount;
  channelId: string;
  channelMongoId: string;
}

export interface YouTubeAuthError {
  ok: false;
  response: NextResponse;
}

/**
 * Resolves the requested or active connected YouTube PlatformAccount strictly scoped to `userId`.
 * NEVER returns another user's connected channel or OAuth tokens.
 */
export async function resolveYouTubeAccount(
  userId: string,
  requestedChannelId?: string | null,
): Promise<IPlatformAccount | null> {
  if (!userId) return null;
  const id = requestedChannelId?.trim();
  if (id && id !== "all") {
    const byId = await PlatformAccount.findOne({
      userId,
      platform: "youtube",
      connected: true,
      $or: [
        ...(id.match(/^[a-f\d]{24}$/i) ? [{ _id: id }] : []),
        { channelId: id },
      ],
    }).select("+accessToken +refreshToken");
    return byId;
  }

  const defaultDoc = await PlatformAccount.findOne({
    userId,
    platform: "youtube",
    connected: true,
    isDefault: true,
  }).select("+accessToken +refreshToken");
  if (defaultDoc) return defaultDoc;

  return PlatformAccount.findOne({
    userId,
    platform: "youtube",
    connected: true,
  })
    .sort({ updatedAt: -1 })
    .select("+accessToken +refreshToken");
}

/**
 * Authenticates the dashboard user, loads the active/requested connected YouTube PlatformAccount,
 * decrypts tokens at rest, and proactively refreshes the Google OAuth access token.
 */
export async function requireYouTubeContext(
  request: NextRequest,
  channelIdOverride?: string | null,
): Promise<YouTubeAuthContext | YouTubeAuthError> {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized. Please sign in again." }, { status: 401 }),
    };
  }

  if (!isDatabaseConfigured()) {
    return {
      ok: false,
      response: NextResponse.json({ error: "MongoDB is not configured." }, { status: 503 }),
    };
  }

  await connectDB();

  const explicitChannelId =
    channelIdOverride ||
    request.nextUrl.searchParams.get("channelId") ||
    request.headers.get("x-channel-id") ||
    "";
  const requestedChannelId =
    explicitChannelId || request.cookies.get(ACTIVE_CHANNEL_COOKIE_NAME)?.value || "";

  let doc = await resolveYouTubeAccount(session.sub, requestedChannelId);

  // If user explicitly requested a channelId that does not belong to them, return 403/404 immediately
  if (explicitChannelId && explicitChannelId !== "all" && !doc) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Requested YouTube channel not found or does not belong to your account." },
        { status: 403 },
      ),
    };
  }

  // If cookie held a stale channelId from another account, fall back cleanly to THIS user's own default channel
  if (!doc && !explicitChannelId) {
    doc = await resolveYouTubeAccount(session.sub, "");
  }

  if (!doc || !doc.connected || (!doc.accessToken && !doc.refreshToken)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "YouTube channel is not connected. Connect Google OAuth first." },
        { status: 400 },
      ),
    };
  }

  const tokenRes = await ensureFreshChannelToken(doc);
  if (!tokenRes.ok) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: `${tokenRes.error} Please reconnect your YouTube channel.` },
        { status: 401 },
      ),
    };
  }

  return {
    ok: true,
    session,
    accessToken: tokenRes.accessToken,
    account: doc,
    channelId: doc.channelId || "",
    channelMongoId: doc._id.toString(),
  };
}

/**
 * Converts YouTube Data API v3 JSON error responses into clear human-readable messages.
 */
export async function parseYouTubeApiError(res: Response, fallback: string): Promise<string> {
  const raw = await res.text().catch(() => "");
  try {
    const parsed = JSON.parse(raw) as {
      error?: {
        message?: string;
        errors?: Array<{ reason?: string; message?: string }>;
      };
    };
    const reason = parsed.error?.errors?.[0]?.reason || "";
    const msg = parsed.error?.message || parsed.error?.errors?.[0]?.message || "";

    if (reason === "quotaExceeded" || reason === "dailyLimitExceeded") {
      return "YouTube Data API daily quota exceeded (10,000 units/day). Quota resets at midnight Pacific Time.";
    }
    if (reason === "uploadLimitExceeded") {
      return "Your YouTube channel has reached its daily upload limit. Try again later.";
    }
    if (reason === "forbidden" || res.status === 403) {
      if (/thumbnail/i.test(msg)) {
        return "Custom thumbnails require a phone-verified YouTube channel (YouTube Studio → Settings → Feature eligibility).";
      }
      if (/private/i.test(msg)) {
        return "Unverified Google API projects lock newly uploaded videos to Private until the project completes YouTube API audit.";
      }
      return msg || "Permission denied by YouTube API. Reconnect OAuth to ensure all YouTube scopes are granted.";
    }
    if (reason === "invalidVideoMetadata" || reason === "invalidDescription" || reason === "invalidTitle") {
      return `Invalid YouTube metadata: ${msg}`;
    }
    if (msg) return msg;
  } catch {
    // Non-JSON error body
  }
  return raw ? `${fallback} (HTTP ${res.status}): ${raw.slice(0, 220)}` : `${fallback} (HTTP ${res.status})`;
}

/**
 * Helper to upload a custom thumbnail image via thumbnails.set.
 */
export async function uploadYouTubeThumbnail(
  accessToken: string,
  videoId: string,
  imageBytes: ArrayBuffer,
  mimeType: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await fetch(
    `${YT_UPLOAD_BASE}/thumbnails/set?videoId=${encodeURIComponent(videoId)}&uploadType=media`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": mimeType || "image/jpeg",
        "Content-Length": String(imageBytes.byteLength),
      },
      body: imageBytes,
    },
  );

  if (!res.ok) {
    return {
      ok: false,
      error: await parseYouTubeApiError(res, "Failed to upload custom thumbnail"),
    };
  }
  return { ok: true };
}

/**
 * Helper to add a video into a playlist (used for channel default playlist preset).
 */
export async function addVideoToYouTubePlaylist(
  accessToken: string,
  playlistId: string,
  videoId: string,
): Promise<boolean> {
  if (!playlistId || !videoId) return false;
  const res = await fetch(`${YT_API_BASE}/playlistItems?part=snippet`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      snippet: {
        playlistId,
        resourceId: {
          kind: "youtube#video",
          videoId,
        },
      },
    }),
  });
  return res.ok;
}
