import { NextResponse, type NextRequest } from "next/server";
import { getAppUrl } from "@/lib/app-url";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { runUserDriveSyncAndCommands } from "@/lib/google-drive";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await runUserDriveSyncAndCommands(session.sub, "manual", getAppUrl(request));
    return NextResponse.json({
      ok: true,
      ...result,
      message:
        result.executedCount > 0
          ? `Sync complete: executed ${result.executedCount} command(s) (${result.succeededCount} succeeded, ${result.failedCount} failed) and synced ${result.channelsSynced} channel folder(s).`
          : `Sync complete: state.json refreshed and ${result.channelsSynced} channel folder(s) verified.`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to sync Google Drive.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
