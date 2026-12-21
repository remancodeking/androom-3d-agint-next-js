import { NextResponse, type NextRequest } from "next/server";
import { isSecureOrigin } from "@/lib/app-url";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { ACTIVE_CHANNEL_COOKIE_NAME } from "@/lib/youtube-server";

export async function POST(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as { channelId?: string };
  const channelId = String(body.channelId || "").trim();

  const res = NextResponse.json({ ok: true, activeChannelId: channelId || null });
  res.cookies.set(ACTIVE_CHANNEL_COOKIE_NAME, channelId, {
    httpOnly: false,
    sameSite: "lax",
    secure: isSecureOrigin(request),
    path: "/",
    maxAge: channelId ? 30 * 86400 : 0,
  });
  return res;
}
