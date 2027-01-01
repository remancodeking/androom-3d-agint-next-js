import { NextResponse, type NextRequest } from "next/server";
import { isSecureOrigin } from "@/lib/app-url";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { ACTIVE_CHANNEL_COOKIE_NAME } from "@/lib/youtube-server";
import { PlatformAccount } from "@/models";

export async function POST(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as { channelId?: string };
  const channelId = String(body.channelId || "").trim();

  if (channelId && channelId !== "all" && isDatabaseConfigured()) {
    await connectDB();
    const owned = await PlatformAccount.exists({
      userId: session.sub,
      $or: [
        ...(channelId.match(/^[a-f\d]{24}$/i) ? [{ _id: channelId }] : []),
        { channelId },
      ],
    });
    if (!owned) {
      return NextResponse.json(
        { error: "Channel not found or does not belong to your account." },
        { status: 403 },
      );
    }
  }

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
