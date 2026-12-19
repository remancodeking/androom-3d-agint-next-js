import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { refreshYouTubeAccessToken } from "@/lib/youtube";
import { PlatformAccount, type IPlatformAccount } from "@/models";

export const YT_API_BASE = "https://www.googleapis.com/youtube/v3";
export const YT_UPLOAD_BASE = "https://www.googleapis.com/upload/youtube/v3";

export interface YouTubeAuthContext {
  ok: true;
  accessToken: string;
  account: IPlatformAccount;
  channelId: string;
}

export interface YouTubeAuthError {
  ok: false;
  response: NextResponse;
}

/**
 * Authenticates the dashboard user, loads the connected YouTube PlatformAccount,
 * and auto-refreshes the Google OAuth access token when expired or expiring within 60s.
 */
export async function requireYouTubeContext(
  request: NextRequest,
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

  const doc = await PlatformAccount.findOne({ platform: "youtube" }).select(
    "+accessToken +refreshToken",
  );

  if (!doc || !doc.connected || (!doc.accessToken && !doc.refreshToken)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "YouTube channel is not connected. Connect Google OAuth first." },
        { status: 400 },
      ),
    };
  }

  let accessToken = doc.accessToken || "";
  const isExpiringSoon =
    !doc.tokenExpiresAt || doc.tokenExpiresAt.getTime() <= Date.now() + 60_000;

  if ((!accessToken || isExpiringSoon) && doc.refreshToken) {
    try {
      const refreshed = await refreshYouTubeAccessToken(doc.refreshToken);
      accessToken = refreshed.access_token;
      doc.accessToken = refreshed.access_token;
      doc.tokenExpiresAt = new Date(Date.now() + (refreshed.expires_in || 3600) * 1000);
      await doc.save();
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "Unable to refresh Google OAuth token.";
      return {
        ok: false,
        response: NextResponse.json(
          { error: `${msg} Please reconnect your YouTube channel.` },
          { status: 401 },
        ),
      };
    }
  }

  if (!accessToken) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Missing valid YouTube access token. Please reconnect your channel." },
        { status: 401 },
      ),
    };
  }

  return {
    ok: true,
    accessToken,
    account: doc,
    channelId: doc.channelId || "",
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
