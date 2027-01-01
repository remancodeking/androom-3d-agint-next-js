import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { generatePlaintextApiKey, hashApiKey } from "@/lib/crypto";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { ActivityLog, ApiKey, User } from "@/models";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "MongoDB is not configured." }, { status: 503 });
  }

  const { id } = await context.params;
  await connectDB();

  const dbUser = await User.findById(session.sub).select("role").lean();
  const isAdmin = dbUser?.role === "admin";
  const filter = isAdmin ? { _id: id } : { _id: id, createdBy: session.sub };

  const existing = await ApiKey.findOne(filter).populate(
    "channelId",
    "accountName handle platform language channelId",
  );
  if (!existing) {
    return NextResponse.json({ error: "API key not found." }, { status: 404 });
  }

  const { rawKey, keyPrefix } = generatePlaintextApiKey();
  existing.keyPrefix = keyPrefix;
  existing.keyHash = hashApiKey(rawKey);
  existing.revokedAt = null;
  // Extend expiry if it was already expired
  if (existing.expiresAt.getTime() <= Date.now()) {
    existing.expiresAt = new Date(Date.now() + 30 * 86400 * 1000);
  }
  await existing.save();

  const ch = existing.channelId as unknown as {
    _id?: { toString(): string };
    accountName?: string;
    platform?: string;
    language?: string;
    channelId?: string;
  } | null;

  await ActivityLog.create({
    source: "dashboard",
    userId: session.sub,
    apiKeyId: existing._id,
    apiKeyName: existing.name,
    action: "otp",
    platform: (ch?.platform as "youtube" | "tiktok" | "facebook") || "system",
    channelName: ch?.accountName || "",
    status: "success",
    reason: `Regenerated API key "${existing.name}" (old secret immediately invalidated).`,
  }).catch(() => undefined);

  return NextResponse.json({
    ok: true,
    plaintextKey: rawKey,
    key: {
      id: existing._id.toString(),
      name: existing.name,
      keyPrefix: existing.keyPrefix,
      scopes: existing.scopes,
      expiresAt: existing.expiresAt.toISOString(),
      channelName: ch?.accountName || "",
    },
  });
}
