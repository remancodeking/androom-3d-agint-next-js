import { NextResponse, type NextRequest } from "next/server";
import { buildAppUrl } from "@/lib/app-url";
import {
  clearAuthCookies,
  getRefreshExpiresIn,
  parseDurationToSeconds,
  REFRESH_COOKIE_NAME,
  setAuthCookies,
  sha256Hex,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { RefreshToken, User } from "@/models";

async function rotateTokens(request: NextRequest) {
  const rawRefresh = request.cookies.get(REFRESH_COOKIE_NAME)?.value;
  if (!rawRefresh) {
    return { ok: false as const, status: 401, error: "Missing refresh token." };
  }

  const payload = await verifyRefreshToken(rawRefresh);
  if (!payload) {
    return { ok: false as const, status: 401, error: "Invalid or expired refresh token." };
  }

  if (!isDatabaseConfigured()) {
    return { ok: false as const, status: 503, error: "Database not configured." };
  }

  await connectDB();

  const tokenHash = await sha256Hex(rawRefresh);
  const stored = await RefreshToken.findOne({ tokenHash });

  if (!stored || stored.revoked || stored.expiresAt.getTime() <= Date.now()) {
    if (stored && stored.revoked) {
      // Reuse of a revoked token: revoke all active sessions for this user for safety
      await RefreshToken.updateMany({ userId: stored.userId }, { $set: { revoked: true } });
    }
    return { ok: false as const, status: 401, error: "Refresh session revoked or expired." };
  }

  const user = await User.findById(stored.userId);
  if (!user) {
    return { ok: false as const, status: 401, error: "User account not found." };
  }
  if (user.accountStatus === "suspended") {
    return { ok: false as const, status: 403, error: "Account suspended." };
  }
  user.lastActiveAt = new Date();
  await user.save().catch(() => undefined);

  // Rotate: revoke current token and issue a fresh pair
  stored.revoked = true;
  await stored.save();

  const userPayload = {
    id: user._id.toString(),
    email: user.email,
    name: user.name,
    role: user.role,
  };

  const jti = crypto.randomUUID();
  const nextAccess = await signAccessToken(userPayload);
  const nextRefresh = await signRefreshToken(userPayload, jti);
  const nextHash = await sha256Hex(nextRefresh);

  const refreshSeconds = parseDurationToSeconds(getRefreshExpiresIn(), 7 * 86400);
  await RefreshToken.create({
    userId: user._id,
    tokenHash: nextHash,
    expiresAt: new Date(Date.now() + refreshSeconds * 1000),
    revoked: false,
    userAgent: request.headers.get("user-agent") ?? "",
  });

  return {
    ok: true as const,
    accessToken: nextAccess,
    refreshToken: nextRefresh,
    user: {
      id: userPayload.id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatarUrl: user.avatarUrl || "",
    },
  };
}

export async function POST(request: NextRequest) {
  try {
    const result = await rotateTokens(request);
    if (!result.ok) {
      const res = NextResponse.json({ error: result.error }, { status: result.status });
      clearAuthCookies(res);
      return res;
    }

    const res = NextResponse.json({ user: result.user });
    setAuthCookies(res, result.accessToken, result.refreshToken);
    return res;
  } catch (error) {
    console.error("[auth/refresh] POST error:", error);
    const res = NextResponse.json({ error: "Token refresh failed." }, { status: 500 });
    clearAuthCookies(res);
    return res;
  }
}

/**
 * Supports automatic middleware-triggered session refresh via redirect:
 * `/api/auth/refresh?next=/dashboard`
 */
export async function GET(request: NextRequest) {
  const rawNext = request.nextUrl.searchParams.get("next") || "/dashboard";
  const safeNext = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/dashboard";

  try {
    const result = await rotateTokens(request);
    if (!result.ok) {
      const loginUrl = buildAppUrl("/", request);
      const res = NextResponse.redirect(loginUrl);
      clearAuthCookies(res);
      return res;
    }

    const targetUrl = buildAppUrl(safeNext, request);
    const res = NextResponse.redirect(targetUrl);
    setAuthCookies(res, result.accessToken, result.refreshToken);
    return res;
  } catch (error) {
    console.error("[auth/refresh] GET error:", error);
    const loginUrl = buildAppUrl("/", request);
    const res = NextResponse.redirect(loginUrl);
    clearAuthCookies(res);
    return res;
  }
}
