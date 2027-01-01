import { NextResponse, type NextRequest } from "next/server";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { issueOtpChallenge } from "@/lib/otp";
import { User } from "@/models";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as { email?: string } | null;
    const email = (body?.email || "").trim().toLowerCase();

    if (!EMAIL_RE.test(email)) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }

    if (!isDatabaseConfigured()) {
      return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
    }

    await connectDB();
    const user = await User.findOne({ email }).select("_id email accountStatus").lean();

    // Always return a generic success response when email does not exist to prevent account enumeration
    if (!user || user.accountStatus === "suspended") {
      return NextResponse.json({
        ok: true,
        message: "If an account exists for that email, a 6-digit reset code has been sent.",
      });
    }

    const issued = await issueOtpChallenge({
      userId: user._id.toString(),
      email: user.email,
      action: "password_reset",
      targetId: "password_reset",
    });

    if (issued.emailError) {
      console.error("[forgot-password/request] Email delivery error:", issued.emailError);
      return NextResponse.json(
        {
          error: `Unable to deliver reset email right now: ${issued.emailError}`,
        },
        { status: 502 },
      );
    }

    return NextResponse.json({
      ok: true,
      message: "If an account exists for that email, a 6-digit reset code has been sent.",
      expiresAt: issued.expiresAt,
      resendConfigured: issued.resendConfigured,
      ...(issued.devPreviewCode ? { devPreviewCode: issued.devPreviewCode } : {}),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to send password reset code.";
    const status = /wait \d+s|Too many/i.test(msg) ? 429 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
