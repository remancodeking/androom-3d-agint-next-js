import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { issueOtpChallenge } from "@/lib/otp";
import type { OtpActionType } from "@/models";

const ALLOWED_ACTIONS = new Set<OtpActionType>([
  "account_verify",
  "delete_video",
  "disconnect_channel",
  "create_api_key",
]);

export async function POST(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      action?: string;
      targetId?: string;
    };

    const action = String(body.action || "") as OtpActionType;
    if (!ALLOWED_ACTIONS.has(action)) {
      return NextResponse.json({ error: "Invalid OTP action." }, { status: 400 });
    }

    const result = await issueOtpChallenge({
      userId: session.sub,
      email: session.email,
      action,
      targetId: String(body.targetId || ""),
    });

    return NextResponse.json({
      ok: true,
      email: session.email,
      ...result,
    });
  } catch (error) {
    console.error("[auth/otp/request] error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to issue verification code." },
      { status: 500 },
    );
  }
}
