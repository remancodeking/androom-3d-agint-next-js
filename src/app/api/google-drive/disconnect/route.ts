import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { ensureFreshDriveToken, stopDriveWebhook } from "@/lib/google-drive";
import { ActivityLog, GoogleDriveConnection } from "@/models";

export async function POST(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ ok: true });
  }

  await connectDB();

  const conn = await GoogleDriveConnection.findOne({ userId: session.sub }).select(
    "+accessToken +refreshToken +webhookToken",
  );

  if (conn) {
    // Gracefully stop Google Drive push notification channel before wiping tokens
    if (conn.webhookChannelId && conn.webhookResourceId) {
      try {
        const accessToken = await ensureFreshDriveToken(conn);
        await stopDriveWebhook(accessToken, conn.webhookChannelId, conn.webhookResourceId);
      } catch {
        // Non-fatal if token already expired
      }
    }

    await GoogleDriveConnection.updateOne(
      { _id: conn._id },
      {
        $set: {
          connected: false,
          webhookChannelId: "",
          webhookResourceId: "",
          webhookToken: "",
          webhookExpiration: null,
          processingLockUntil: null,
          lastError: null,
        },
        $unset: {
          accessToken: "",
          refreshToken: "",
          tokenExpiresAt: "",
        },
      },
    );

    await ActivityLog.create({
      source: "dashboard",
      userId: session.sub,
      action: "channel_disconnect",
      platform: "system",
      status: "success",
      reason: "Disconnected Google Drive, stopped webhook watch channel, and cleared encrypted OAuth tokens.",
    }).catch(() => undefined);
  }

  return NextResponse.json({ ok: true });
}
