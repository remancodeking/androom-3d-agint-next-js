import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { DriveExplorerError, listUserDriveFolder } from "@/lib/google-drive";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const folderId = request.nextUrl.searchParams.get("folderId");

  try {
    const data = await listUserDriveFolder(session.sub, folderId);
    return NextResponse.json({ ok: true, ...data });
  } catch (err) {
    if (err instanceof DriveExplorerError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const msg = err instanceof Error ? err.message : "Failed to list Google Drive folder.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
