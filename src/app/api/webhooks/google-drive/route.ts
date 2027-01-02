import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getAppUrl } from "@/lib/app-url";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { runUserDriveSyncAndCommands } from "@/lib/google-drive";
import { GoogleDriveConnection } from "@/models";

export const runtime = "nodejs";
export const maxDuration = 60;

function safeTokenEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * POST /api/webhooks/google-drive
 * Google Drive `changes.watch` push notification receiver.
 * Verifies `x-goog-channel-id` + `x-goog-channel-token` strictly against the user's DB record.
 */
export async function POST(request: NextRequest) {
  const channelId = request.headers.get("x-goog-channel-id")?.trim() || "";
  const channelToken = request.headers.get("x-goog-channel-token")?.trim() || "";
  const resourceState = (request.headers.get("x-goog-resource-state") || "").trim().toLowerCase();

  if (!channelId || !channelToken) {
    return NextResponse.json({ error: "Forbidden: missing webhook verification headers." }, { status: 403 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  await connectDB();

  const conn = await GoogleDriveConnection.findOne({
    webhookChannelId: channelId,
    connected: true,
  })
    .select("+webhookToken userId")
    .lean();

  if (!conn || !conn.webhookToken || !safeTokenEqual(channelToken, conn.webhookToken)) {
    return NextResponse.json({ error: "Forbidden: invalid webhook token." }, { status: 403 });
  }

  // Initial Google handshake ping (`x-goog-resource-state: sync`)
  if (resourceState === "sync") {
    return NextResponse.json({ ok: true, handshake: true });
  }

  try {
    const result = await runUserDriveSyncAndCommands(
      conn.userId.toString(),
      "webhook",
      getAppUrl(request),
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("[webhooks/google-drive] execution error:", err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Webhook processing failed." },
      { status: 500 },
    );
  }
}
