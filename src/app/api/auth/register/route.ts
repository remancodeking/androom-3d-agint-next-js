import bcrypt from "bcryptjs";
import { NextResponse, type NextRequest } from "next/server";
import {
  getRefreshExpiresIn,
  parseDurationToSeconds,
  setAuthCookies,
  sha256Hex,
  signAccessToken,
  signRefreshToken,
} from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { issueOtpChallenge } from "@/lib/otp";
import { ensureCreatorProfileForUser } from "@/lib/public-platform";
import { RefreshToken, User } from "@/models";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as {
      name?: string;
      email?: string;
      password?: string;
    } | null;

    const name = body?.name?.trim() ?? "";
    const email = body?.email?.trim().toLowerCase() ?? "";
    const password = body?.password ?? "";

    if (name.length < 2) {
      return NextResponse.json(
        { error: "Please enter your full name (at least 2 characters)." },
        { status: 400 },
      );
    }

    if (!EMAIL_RE.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 },
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters long." },
        { status: 400 },
      );
    }

    if (!isDatabaseConfigured()) {
      return NextResponse.json(
        {
          error:
            "Database is not configured yet. Add MONGODB_URI to agent-app/.env.local and restart the dev server.",
        },
        { status: 503 },
      );
    }

    await connectDB();

    const existing = await User.findOne({ email }).lean();
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists. Please sign in instead." },
        { status: 409 },
      );
    }

    const existingUsersCount = await User.countDocuments({});
    const configuredAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase() || "";
    const assignedRole: "admin" | "user" =
      existingUsersCount === 0 || (configuredAdminEmail && email === configuredAdminEmail)
        ? "admin"
        : "user";

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({
      name,
      email,
      passwordHash,
      role: assignedRole,
      avatarUrl: "",
    });

    // Automatically provision an isolated Creator Profile (@handle) for this new user
    await ensureCreatorProfileForUser({
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
    });

    const userPayload = {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
    };

    const jti = crypto.randomUUID();
    const accessToken = await signAccessToken(userPayload);
    const refreshToken = await signRefreshToken(userPayload, jti);
    const tokenHash = await sha256Hex(refreshToken);

    const refreshSeconds = parseDurationToSeconds(getRefreshExpiresIn(), 7 * 86400);
    await RefreshToken.create({
      userId: user._id,
      tokenHash,
      expiresAt: new Date(Date.now() + refreshSeconds * 1000),
      revoked: false,
      userAgent: request.headers.get("user-agent") ?? "",
    });

    // Issue 6-digit email verification OTP immediately upon signup
    let otpInfo: {
      emailSent: boolean;
      emailError: string | null;
      resendConfigured: boolean;
      expiresAt: string;
      devPreviewCode?: string;
    } = {
      emailSent: false,
      emailError: null,
      resendConfigured: false,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    };
    try {
      const issued = await issueOtpChallenge({
        userId: user._id.toString(),
        email: user.email,
        action: "account_verify",
        targetId: "signup",
      });
      otpInfo = {
        emailSent: issued.emailSent,
        emailError: issued.emailError,
        resendConfigured: issued.resendConfigured,
        expiresAt: issued.expiresAt,
        devPreviewCode: issued.devPreviewCode,
      };
    } catch (otpErr) {
      console.error("[auth/register] OTP send error:", otpErr);
      otpInfo.emailError =
        otpErr instanceof Error ? otpErr.message : "Failed to send verification code email.";
    }

    const response = NextResponse.json(
      {
        user: {
          id: userPayload.id,
          name: user.name,
          email: user.email,
          role: user.role,
          emailVerified: false,
          avatarUrl: user.avatarUrl || "",
        },
        otpRequired: true,
        otp: otpInfo,
      },
      { status: 201 },
    );

    setAuthCookies(response, accessToken, refreshToken);
    return response;
  } catch (error) {
    console.error("[auth/register] error:", error);
    return NextResponse.json(
      { error: "Unable to create your account right now. Verify your MongoDB connection and try again." },
      { status: 500 },
    );
  }
}
