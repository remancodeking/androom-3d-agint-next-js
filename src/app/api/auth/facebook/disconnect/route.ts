import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { PlatformAccount } from "@/models";

export async function POST(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (isDatabaseConfigured()) {
    await connectDB();
    await PlatformAccount.updateOne(
      { platform: "facebook" },
      {
        $set: { connected: false, avatarUrl: "" },
        $unset: { accessToken: "", refreshToken: "", tokenExpiresAt: "" },
      },
    );
  }

  return NextResponse.json({ ok: true });
}
