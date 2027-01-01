import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { getWeeklyDeleteOtpStatus } from "@/lib/otp";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const action = (request.nextUrl.searchParams.get("action") || "").trim();
  if (action === "delete_video") {
    const status = await getWeeklyDeleteOtpStatus(session.sub);
    return NextResponse.json({ ok: true, action, ...status });
  }

  return NextResponse.json({ ok: true, action, verified: false, verifiedUntil: null });
}
