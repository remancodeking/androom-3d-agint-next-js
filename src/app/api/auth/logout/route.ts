import { NextResponse, type NextRequest } from "next/server";
import { clearAuthCookies, REFRESH_COOKIE_NAME, sha256Hex } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { RefreshToken } from "@/models";

export async function POST(request: NextRequest) {
  try {
    const refreshToken = request.cookies.get(REFRESH_COOKIE_NAME)?.value;

    if (refreshToken && isDatabaseConfigured()) {
      await connectDB();
      const tokenHash = await sha256Hex(refreshToken);
      await RefreshToken.updateOne({ tokenHash }, { $set: { revoked: true } });
    }
  } catch (error) {
    console.error("[auth/logout] revoke warning:", error);
  }

  const response = NextResponse.json({ ok: true });
  clearAuthCookies(response);
  return response;
}
