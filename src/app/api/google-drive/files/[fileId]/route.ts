import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import {
  deleteUserDriveItem,
  DriveExplorerError,
  readUserDriveFileContent,
} from "@/lib/google-drive";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ fileId: string }> },
) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { fileId } = await context.params;
  if (!fileId?.trim()) {
    return NextResponse.json({ error: "Missing fileId." }, { status: 400 });
  }

  try {
    const file = await readUserDriveFileContent(session.sub, fileId.trim());
    return NextResponse.json({ ok: true, file });
  } catch (err) {
    if (err instanceof DriveExplorerError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const msg = err instanceof Error ? err.message : "Failed to read Google Drive file.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ fileId: string }> },
) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { fileId } = await context.params;
  if (!fileId?.trim()) {
    return NextResponse.json({ error: "Missing fileId." }, { status: 400 });
  }

  try {
    const deleted = await deleteUserDriveItem(session.sub, fileId.trim());
    return NextResponse.json({
      ok: true,
      ...deleted,
      message: `Moved "${deleted.name}" to Google Drive Trash.`,
    });
  } catch (err) {
    if (err instanceof DriveExplorerError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const msg = err instanceof Error ? err.message : "Failed to delete Google Drive item.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
