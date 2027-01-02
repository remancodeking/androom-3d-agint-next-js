import { NextResponse, type NextRequest } from "next/server";
import { getAppUrl } from "@/lib/app-url";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  collectUserChannelsForDrive,
  getDriveOAuthConfig,
  hasFullDriveAccessScope,
  maybeRenewDriveWebhook,
} from "@/lib/google-drive";
import { GoogleDriveConnection } from "@/models";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const origin = getAppUrl(request);
  const cfg = getDriveOAuthConfig(origin);

  if (!isDatabaseConfigured()) {
    return NextResponse.json({
      configured: cfg.configured,
      connected: false,
      connection: null,
      channels: [],
    });
  }

  await connectDB();

  // Strictly scoped to THIS authenticated user
  const [conn, detectedChannels] = await Promise.all([
    GoogleDriveConnection.findOne({ userId: session.sub }).select(
      "+accessToken +refreshToken +webhookToken",
    ),
    collectUserChannelsForDrive(session.sub),
  ]);

  if (!conn || !conn.connected) {
    return NextResponse.json({
      configured: cfg.configured,
      connected: false,
      connection: null,
      detectedChannels,
    });
  }

  // Lazy webhook renewal when < 24 hours remain
  void maybeRenewDriveWebhook(conn, origin).catch(() => undefined);

  const syncedBySlug = new Map(conn.channelFolders.map((f) => [f.slug, f]));
  const webhookActive = Boolean(
    conn.webhookChannelId &&
      conn.webhookResourceId &&
      conn.webhookExpiration &&
      new Date(conn.webhookExpiration).getTime() > Date.now(),
  );

  return NextResponse.json({
    configured: cfg.configured,
    connected: true,
    connection: {
      googleEmail: conn.googleEmail || "",
      rootFolderId: conn.rootFolderId || "",
      rootFolderUrl: conn.rootFolderId
        ? `https://drive.google.com/drive/folders/${conn.rootFolderId}`
        : "",
      aiFolderUrl: conn.aiFolderId
        ? `https://drive.google.com/drive/folders/${conn.aiFolderId}`
        : "",
      automationFolderUrl: conn.automationFolderId
        ? `https://drive.google.com/drive/folders/${conn.automationFolderId}`
        : "",
      channelsFolderUrl: conn.channelsFolderId
        ? `https://drive.google.com/drive/folders/${conn.channelsFolderId}`
        : "",
      publicVideosFolderUrl: conn.publicVideosFolderId
        ? `https://drive.google.com/drive/folders/${conn.publicVideosFolderId}`
        : "",
      commandsSheetId: conn.commandsSheetId || "",
      commandsSheetUrl: conn.commandsSheetId
        ? `https://docs.google.com/spreadsheets/d/${conn.commandsSheetId}/edit`
        : "",
      hasFullDriveScope: hasFullDriveAccessScope(conn.scope),
      lastSyncedAt: conn.lastSyncedAt ? new Date(conn.lastSyncedAt).toISOString() : null,
      webhookActive,
      webhookExpiration: conn.webhookExpiration
        ? new Date(conn.webhookExpiration).toISOString()
        : null,
      lastError: conn.lastError || null,
    },
    channels: detectedChannels.map((ch) => {
      const mapping = syncedBySlug.get(ch.slug);
      return {
        ...ch,
        synced: Boolean(mapping?.pendingFolderId && mapping?.completedFolderId),
        folderUrl: mapping?.folderId
          ? `https://drive.google.com/drive/folders/${mapping.folderId}`
          : "",
        pendingFolderUrl: mapping?.pendingFolderId
          ? `https://drive.google.com/drive/folders/${mapping.pendingFolderId}`
          : "",
        completedFolderUrl: mapping?.completedFolderId
          ? `https://drive.google.com/drive/folders/${mapping.completedFolderId}`
          : "",
      };
    }),
  });
}
