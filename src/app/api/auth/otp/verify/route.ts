import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { verifyOtpChallenge } from "@/lib/otp";
import { User, type OtpActionType } from "@/models";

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
      code?: string;
    };

    const action = String(body.action || "") as OtpActionType;
    if (!ALLOWED_ACTIONS.has(action)) {
      return NextResponse.json({ error: "Invalid OTP action." }, { status: 400 });
    }

    const result = await verifyOtpChallenge({
      userId: session.sub,
      action,
      targetId: String(body.targetId || ""),
      code: String(body.code || ""),
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    // If verifying the user's account email, mark emailVerified = true in MongoDB
    if (action === "account_verify" && isDatabaseConfigured()) {
      await connectDB();
      await User.updateOne({ _id: session.sub }, { $set: { emailVerified: true } });
    }

    return NextResponse.json({
      ok: true,
      otpProof: result.otpProof,
      verifiedAction: action,
    });
  } catch (error) {
    console.error("[auth/otp/verify] error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "OTP verification failed." },
      { status: 500 },
    );
  }
}
