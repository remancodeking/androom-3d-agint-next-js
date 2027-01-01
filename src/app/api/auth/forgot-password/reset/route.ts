import bcrypt from "bcryptjs";
import { NextResponse, type NextRequest } from "next/server";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { verifyOtpProofToken } from "@/lib/otp";
import { ActivityLog, RefreshToken, User } from "@/models";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as {
      email?: string;
      resetProof?: string;
      newPassword?: string;
    } | null;

    const email = (body?.email || "").trim().toLowerCase();
    const resetProof = (body?.resetProof || "").trim();
    const newPassword = body?.newPassword || "";

    if (!email || !resetProof) {
      return NextResponse.json(
        { error: "Reset session expired. Please request a new verification code." },
        { status: 400 },
      );
    }

    if (newPassword.length < 8) {
      return NextResponse.json(
        { error: "New password must be at least 8 characters long." },
        { status: 400 },
      );
    }

    if (!isDatabaseConfigured()) {
      return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
    }

    await connectDB();
    const user = await User.findOne({ email }).select("_id email");
    if (!user) {
      return NextResponse.json(
        { error: "Invalid or expired reset session." },
        { status: 400 },
      );
    }

    const proofValid = await verifyOtpProofToken({
      proof: resetProof,
      userId: user._id.toString(),
      action: "password_reset",
      targetId: "password_reset",
    });

    if (!proofValid) {
      return NextResponse.json(
        { error: "Reset code proof has expired or is invalid. Please request a new code." },
        { status: 403 },
      );
    }

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    user.emailVerified = true;
    await user.save();

    // Invalidate all existing refresh tokens/sessions for security
    await RefreshToken.updateMany(
      { userId: user._id, revoked: false },
      { $set: { revoked: true } },
    );

    await ActivityLog.create({
      source: "dashboard",
      userId: user._id,
      action: "otp",
      platform: "system",
      status: "success",
      reason: "Password reset completed via 6-digit Email OTP; existing sessions revoked.",
    }).catch(() => undefined);

    return NextResponse.json({
      ok: true,
      message: "Your password has been reset. You can now sign in with your new password.",
    });
  } catch (err) {
    console.error("[forgot-password/reset] error:", err);
    return NextResponse.json({ error: "Failed to reset password." }, { status: 500 });
  }
}
