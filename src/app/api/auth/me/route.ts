import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { User } from "@/models";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  if (!token) {
    return NextResponse.json({ authenticated: false, user: null }, { status: 401 });
  }

  const payload = await verifyAccessToken(token);
  if (!payload) {
    return NextResponse.json({ authenticated: false, user: null }, { status: 401 });
  }

  if (isDatabaseConfigured()) {
    try {
      await connectDB();
      const user = await User.findById(payload.sub)
        .select("name email role avatarUrl accountStatus")
        .lean();
      if (user) {
        if (user.accountStatus === "suspended") {
          return NextResponse.json(
            { authenticated: false, user: null, error: "Account suspended." },
            { status: 403 },
          );
        }
        return NextResponse.json({
          authenticated: true,
          user: {
            id: user._id.toString(),
            name: user.name,
            email: user.email,
            role: user.role,
            avatarUrl: user.avatarUrl || "",
          },
        });
      }
    } catch (error) {
      console.error("[auth/me] DB lookup warning:", error);
    }
  }

  return NextResponse.json({
    authenticated: true,
    user: {
      id: payload.sub,
      name: payload.name,
      email: payload.email,
      role: payload.role,
      avatarUrl: "",
    },
  });
}
