import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken, type AuthTokenPayload } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { User } from "@/models";

/**
 * Enforces strict ADMIN-ONLY access on backend routes (verifying JWT + DB role).
 * Regular users ALWAYS receive HTTP 403 Forbidden.
 */
export async function requireAdminApi(request: NextRequest): Promise<
  | { ok: true; session: AuthTokenPayload }
  | { ok: false; response: NextResponse }
> {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session?.sub) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  // Always check live MongoDB role first so DB role changes take effect immediately
  // without requiring the user to sign out and re-mint their JWT cookie.
  if (isDatabaseConfigured()) {
    await connectDB();
    const user = await User.findById(session.sub).select("role accountStatus").lean();
    if (!user || user.accountStatus === "suspended" || user.role !== "admin") {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Forbidden — administrator privileges required." },
          { status: 403 },
        ),
      };
    }
    return { ok: true, session: { ...session, role: "admin" } };
  }

  if (session.role !== "admin") {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Forbidden — administrator privileges required." },
        { status: 403 },
      ),
    };
  }

  return { ok: true, session };
}
