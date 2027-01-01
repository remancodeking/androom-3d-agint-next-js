import { NextResponse, type NextRequest } from "next/server";
import { SITE_CONFIG } from "@/config/siteConfig";
import { getAppUrl } from "@/lib/app-url";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { generatePlaintextApiKey, hashApiKey } from "@/lib/crypto";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { requireOtpIfConfigured } from "@/lib/otp";
import { r2Storage } from "@/lib/r2Storage";
import {
  ActivityLog,
  API_KEY_SCOPES,
  ApiKey,
  PlatformAccount,
  User,
  type ApiKeyScope,
} from "@/models";

const VALID_SCOPES = new Set<string>(API_KEY_SCOPES);

function buildIntegrationBundle(options: {
  rawKey: string;
  appUrl: string;
  channelId: string;
  platformAccountId: string;
  channelName: string;
  platform: string;
  language: string;
  scopes: ApiKeyScope[];
}) {
  const base = options.appUrl || "https://your-production-domain.example";
  const explicitField =
    options.platform === "facebook"
      ? "facebook_page_id"
      : options.platform === "tiktok"
        ? "tiktok_account_id"
        : "youtube_channel_id";
  const targetVal = options.platformAccountId || options.channelId;

  const envSnippet = [
    `APP_URL=${base}`,
    `API_KEY=${options.rawKey}`,
    `DEFAULT_CHANNEL_ID=${options.channelId}`,
    `${explicitField.toUpperCase()}=${targetVal}`,
  ].join("\n");

  const routes = [
    `POST ${base}/api/v1/upload`,
    `POST ${base}/api/v1/public-videos`,
    `GET  ${base}/api/v1/public-videos`,
    `POST ${base}/api/v1/publish`,
    `GET  ${base}/api/v1/jobs/:job_id`,
    `GET  ${base}/api/v1/channels`,
    `GET  ${base}/api/v1/analytics?${explicitField}=${targetVal}`,
  ];

  const bucketName = r2Storage.getConfigSummary().bucketName;
  const hasVidbrixPublic = options.scopes.includes("vidbrix:publish");
  const aiPrompt = `Use ${SITE_CONFIG.name} Studio API (see upload.api.md and .api) bound strictly to ${options.platform} destination "${options.channelName}" (language: ${options.language}, ${explicitField}: "${targetVal}", studio_channel_id: "${options.channelId}").
Base URL: ${base}
API Key: ${options.rawKey}
Allowed Scopes: ${options.scopes.join(", ")}

Workflow:
1. Grab the latest rendered output MP4 from the matching ${options.language.toUpperCase()} Remotion engine.
2. Call POST ${base}/api/v1/upload with platform="${options.platform}", ${explicitField}="${targetVal}", and idempotency_key to upload once to Cloudflare R2 (bucket: ${bucketName}).${
    hasVidbrixPublic
      ? `\n3. To publish publicly on ${SITE_CONFIG.name} (${SITE_CONFIG.domain}) with a full HTML article, call POST ${base}/api/v1/public-videos (multipart with \`file\`, \`title\`, \`article_html\`, \`video_type\`, \`vidbrix_handle\` or \`vidbrix_channel_id\`, \`status="published"\` — or JSON with \`asset_id\` / \`r2_video_key\`).`
      : ""
  }
${hasVidbrixPublic ? "4" : "3"}. If asked to publish to ${options.platform}, call POST ${base}/api/v1/publish with platform="${options.platform}", ${explicitField}="${targetVal}", target_id="${targetVal}", asset_id="<ASSET_ID>", and schedule_mode="next_slot" (or "immediate") so channel presets, description footer, hashtags, and ai_generated_label apply automatically.
${hasVidbrixPublic ? "5" : "4"}. Poll GET ${base}/api/v1/jobs/<job_id> until completed and report the live URL.`;

  return { baseUrl: base, envSnippet, routes, aiPrompt };
}

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ ok: true, keys: [], appUrl: getAppUrl(request) });
  }

  await connectDB();

  const dbUser = await User.findById(session.sub).select("role").lean();
  const isAdmin = dbUser?.role === "admin";
  const keyFilter = isAdmin ? {} : { createdBy: session.sub };

  const keys = await ApiKey.find(keyFilter)
    .populate("channelId", "accountName handle platform language")
    .sort({ createdAt: -1 })
    .lean();

  const items = keys.map((k) => {
    const ch = k.channelId as unknown as {
      _id?: { toString(): string };
      accountName?: string;
      handle?: string;
      platform?: string;
      language?: string;
    } | null;

    const now = Date.now();
    const expired = new Date(k.expiresAt).getTime() <= now;
    const status = k.revokedAt ? "revoked" : expired ? "expired" : "active";

    return {
      id: k._id.toString(),
      name: k.name,
      keyPrefix: k.keyPrefix,
      scopes: k.scopes,
      status,
      channel: ch
        ? {
            id: ch._id?.toString() || "",
            accountName: ch.accountName || "Unknown Channel",
            handle: ch.handle || "",
            platform: ch.platform || "youtube",
            language: ch.language || "en",
          }
        : null,
      expiresAt: new Date(k.expiresAt).toISOString(),
      revokedAt: k.revokedAt ? new Date(k.revokedAt).toISOString() : null,
      lastUsedAt: k.lastUsedAt ? new Date(k.lastUsedAt).toISOString() : null,
      createdAt: new Date(k.createdAt).toISOString(),
    };
  });

  return NextResponse.json({
    ok: true,
    appUrl: getAppUrl(request),
    keys: items,
  });
}

export async function POST(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "MongoDB is not configured." }, { status: 503 });
  }

  const otpCheck = await requireOtpIfConfigured({
    proof: request.headers.get("x-otp-proof"),
    userId: session.sub,
    action: "create_api_key",
    targetId: "api_key",
  });
  if (!otpCheck.ok) {
    return NextResponse.json({ error: otpCheck.error, otpRequired: true }, { status: 403 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      name?: string;
      channelId?: string;
      scopes?: string[];
      expiryPreset?: "7d" | "30d" | "90d" | "custom";
      customExpiresAt?: string;
    };

    const name = String(body.name || "").trim();
    const channelId = String(body.channelId || "").trim();
    const scopes = (Array.isArray(body.scopes) ? body.scopes : []).filter((s): s is ApiKeyScope =>
      VALID_SCOPES.has(s),
    );

    if (!name) {
      return NextResponse.json({ error: "API key name is required." }, { status: 400 });
    }
    if (!channelId) {
      return NextResponse.json(
        { error: "Channel binding is required. Select a connected channel." },
        { status: 400 },
      );
    }
    if (scopes.length === 0) {
      return NextResponse.json(
        { error: "Select at least one permission scope." },
        { status: 400 },
      );
    }

    let expiresAt: Date;
    if (body.expiryPreset === "custom" && body.customExpiresAt) {
      expiresAt = new Date(body.customExpiresAt);
      if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now() + 60_000) {
        return NextResponse.json(
          { error: "Custom expiry date must be in the future." },
          { status: 400 },
        );
      }
    } else {
      const days =
        body.expiryPreset === "7d" ? 7 : body.expiryPreset === "90d" ? 90 : 30;
      expiresAt = new Date(Date.now() + days * 86400 * 1000);
    }

    await connectDB();

    const channel = await PlatformAccount.findOne({
      _id: channelId,
      userId: session.sub,
      connected: true,
    });
    if (!channel) {
      return NextResponse.json(
        { error: "Bound channel was not found or does not belong to your account." },
        { status: 404 },
      );
    }

    const { rawKey, keyPrefix } = generatePlaintextApiKey();
    const keyHash = hashApiKey(rawKey);

    const created = await ApiKey.create({
      name,
      keyPrefix,
      keyHash,
      scopes,
      channelId: channel._id,
      expiresAt,
      createdBy: session.sub,
    });

    await ActivityLog.create({
      source: "dashboard",
      userId: session.sub,
      apiKeyId: created._id,
      apiKeyName: created.name,
      action: "otp",
      platform: channel.platform,
      channelId: channel._id,
      channelName: channel.accountName,
      status: "success",
      reason: `Created scoped API key "${name}" (${scopes.join(", ")}) bound to ${channel.accountName}.`,
    }).catch(() => undefined);

    const integration = buildIntegrationBundle({
      rawKey,
      appUrl: getAppUrl(request),
      channelId: channel._id.toString(),
      platformAccountId: channel.channelId || "",
      channelName: channel.accountName,
      platform: channel.platform,
      language: channel.language || "en",
      scopes,
    });

    return NextResponse.json(
      {
        ok: true,
        plaintextKey: rawKey,
        key: {
          id: created._id.toString(),
          name: created.name,
          keyPrefix: created.keyPrefix,
          scopes: created.scopes,
          expiresAt: created.expiresAt.toISOString(),
          channelId: channel._id.toString(),
          channelName: channel.accountName,
        },
        integration,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("[settings/api-keys/POST] error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to create API key." },
      { status: 500 },
    );
  }
}
