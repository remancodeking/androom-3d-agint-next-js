import { NextResponse, type NextRequest } from "next/server";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { verifyOtpChallenge } from "@/lib/otp";
import { User } from "@/models";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as {
      email?: string;
      code?: string;
    } | null;

    const email = (body?.email || "").trim().toLowerCase();
    const code = (body?.code || "").trim();

    if (!email || !/^\d{6}$/.test(code)) {
      return NextResponse.json(
        { error: "Enter your email and the 6-digit verification code." },
        { status: 400 },
      );
    }

    if (!isDatabaseConfigured()) {
      return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
    }

    await connectDB();
    const user = await User.findOne({ email }).select("_id").lean();
    if (!user) {
      return NextResponse.json({ error: "Invalid or expired verification code." }, { status: 400 });
    }

    const result = await verifyOtpChallenge({
      userId: user._id.toString(),
      action: "password_reset",
      targetId: "password_reset",
      code,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({
      ok: true,
      resetProof: result.otpProof,
    });
  } catch (err) {
    console.error("[forgot-password/verify] error:", err);
    return NextResponse.json({ error: "Failed to verify reset code." }, { status: 500 });
  }
}
