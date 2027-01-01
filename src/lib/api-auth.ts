import { NextResponse, type NextRequest } from "next/server";
import { hashApiKey } from "@/lib/crypto";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  ApiKey,
  PlatformAccount,
  type ApiKeyScope,
  type IApiKey,
  type IPlatformAccount,
} from "@/models";

export interface ApiAuthSuccess {
  ok: true;
  apiKey: IApiKey;
  channel: IPlatformAccount;
}

export interface ApiAuthFailure {
  ok: false;
  response: NextResponse;
}

export function extractBearerApiKey(request: NextRequest): string {
  const auth = request.headers.get("authorization")?.trim() || "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return request.headers.get("x-api-key")?.trim() || "";
}

/**
 * Resolves an explicit destination target ID from request payload / form data / query params.
 * Supports explicit per-platform keys (`youtube_channel_id`, `facebook_page_id`, `tiktok_account_id`),
 * generic `target_id`, and backward-compatible `channel_id`.
 */
export function resolveExplicitTargetId(
  fields: {
    platform?: string | null;
    youtube_channel_id?: string | null;
    facebook_page_id?: string | null;
    tiktok_account_id?: string | null;
    target_id?: string | null;
    channel_id?: string | null;
  },
  fallbackHeaderOrQuery?: string | null,
): string {
  const platform = String(fields.platform || "").toLowerCase();
  if (platform === "youtube" && fields.youtube_channel_id?.trim()) {
    return fields.youtube_channel_id.trim();
  }
  if (platform === "facebook" && fields.facebook_page_id?.trim()) {
    return fields.facebook_page_id.trim();
  }
  if (platform === "tiktok" && fields.tiktok_account_id?.trim()) {
    return fields.tiktok_account_id.trim();
  }
  return (
    fields.youtube_channel_id?.trim() ||
    fields.facebook_page_id?.trim() ||
    fields.tiktok_account_id?.trim() ||
    fields.target_id?.trim() ||
    fields.channel_id?.trim() ||
    fallbackHeaderOrQuery?.trim() ||
    ""
  );
}

/**
 * Helper to explicitly reject API key requests on destructive dashboard routes
 * (delete video / disconnect channel). Destructive actions are dashboard-only + OTP.
 */
export function rejectIfApiKeyRequest(request: NextRequest): NextResponse | null {
  if (extractBearerApiKey(request)) {
    return NextResponse.json(
      {
        error:
          "Delete Protection: API keys are never allowed to delete videos or disconnect channels. Use the dashboard with Email OTP confirmation.",
      },
      { status: 403 },
    );
  }
  return null;
}

/**
 * Authenticates a `/api/v1/*` automation request via hashed API key,
 * enforces scoped permission, checks expiry/revocation, and strictly enforces channel binding
 * so an AI client can NEVER publish an Urdu video to an English channel or vice versa.
 */
export async function authenticateApiKey(
  request: NextRequest,
  requiredScope: ApiKeyScope,
  requestedChannelId?: string | null,
): Promise<ApiAuthSuccess | ApiAuthFailure> {
  const rawKey = extractBearerApiKey(request);
  if (!rawKey) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Missing API key. Pass Authorization: Bearer <API_KEY>." },
        { status: 401 },
      ),
    };
  }

  if (!isDatabaseConfigured()) {
    return {
      ok: false,
      response: NextResponse.json({ error: "MongoDB is not configured." }, { status: 503 }),
    };
  }

  await connectDB();

  const keyHash = hashApiKey(rawKey);
  const apiKey = await ApiKey.findOne({ keyHash }).select("+keyHash");

  if (!apiKey) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Invalid API key." }, { status: 401 }),
    };
  }

  if (apiKey.revokedAt) {
    return {
      ok: false,
      response: NextResponse.json({ error: "This API key has been revoked." }, { status: 401 }),
    };
  }

  if (apiKey.expiresAt.getTime() <= Date.now()) {
    return {
      ok: false,
      response: NextResponse.json({ error: "This API key has expired." }, { status: 401 }),
    };
  }

  const hasRequiredScope =
    apiKey.scopes.includes(requiredScope) ||
    (requiredScope === "r2:upload" && apiKey.scopes.includes("cloudinary:upload"));

  if (!hasRequiredScope) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: `Insufficient API key scope. Required scope: "${requiredScope}".`,
          grantedScopes: apiKey.scopes,
        },
        { status: 403 },
      ),
    };
  }

  const boundChannel = await PlatformAccount.findById(apiKey.channelId).select(
    "+accessToken +refreshToken",
  );
  if (!boundChannel) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Bound channel no longer exists. Create a new API key bound to an active channel." },
        { status: 404 },
      ),
    };
  }

  // Strict Channel Binding Check: if caller specifies channel_id, it MUST match either the bound channel's Mongo _id or platform channelId
  const reqChan = requestedChannelId?.trim();
  if (reqChan) {
    const matchesMongoId = boundChannel._id.toString() === reqChan;
    const matchesPlatformId = Boolean(boundChannel.channelId && boundChannel.channelId === reqChan);
    if (!matchesMongoId && !matchesPlatformId) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: `Channel binding mismatch: this API key is strictly bound to "${boundChannel.accountName}" (${boundChannel._id.toString()}), not "${reqChan}".`,
            boundChannelId: boundChannel._id.toString(),
            boundChannelName: boundChannel.accountName,
            boundLanguage: boundChannel.language,
          },
          { status: 403 },
        ),
      };
    }
  }

  // Record lastUsedAt non-blockingly
  apiKey.lastUsedAt = new Date();
  await apiKey.save().catch(() => undefined);

  return { ok: true, apiKey, channel: boundChannel };
}
