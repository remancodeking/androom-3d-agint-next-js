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
import { RefreshToken, User } from "@/models";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as {
      email?: string;
      password?: string;
    } | null;

    const email = body?.email?.trim().toLowerCase() ?? "";
    const password = body?.password ?? "";

    if (!email || !password) {
      return NextResponse.json(
        { error: "Please enter both your email address and password." },
        { status: 400 },
      );
    }

    if (!isDatabaseConfigured()) {
      return NextResponse.json(
        {
          error:
            "Database is not configured yet. Add MONGODB_URI to agent-app/.env.local and run `pnpm run seed:admin` to create your admin account.",
        },
        { status: 503 },
      );
    }

    await connectDB();

    const user = await User.findOne({ email });
    if (!user) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const passwordValid = await bcrypt.compare(password, user.passwordHash);
    if (!passwordValid) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    if (user.accountStatus === "suspended") {
      return NextResponse.json(
        { error: "This account has been suspended by an administrator." },
        { status: 403 },
      );
    }

    // Auto-elevate configured ADMIN_EMAIL if specified in environment
    const envAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase() || "";
    if (envAdminEmail && user.email === envAdminEmail && user.role !== "admin") {
      user.role = "admin";
    }
    user.lastActiveAt = new Date();
    await user.save();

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

    const response = NextResponse.json({
      user: {
        id: userPayload.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatarUrl: user.avatarUrl || "",
      },
    });

    setAuthCookies(response, accessToken, refreshToken);
    return response;
  } catch (error) {
    console.error("[auth/login] error:", error);
    return NextResponse.json(
      { error: "Unable to sign in right now. Verify your MongoDB connection and try again." },
      { status: 500 },
    );
  }
}
