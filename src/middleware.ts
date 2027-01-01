import { NextResponse, type NextRequest } from "next/server";
import { buildAppUrl } from "@/lib/app-url";
import {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  verifyAccessToken,
  verifyRefreshToken,
} from "@/lib/auth";

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const accessToken = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const refreshToken = request.cookies.get(REFRESH_COOKIE_NAME)?.value;

  const accessPayload = accessToken ? await verifyAccessToken(accessToken) : null;
  const refreshPayload = !accessPayload && refreshToken ? await verifyRefreshToken(refreshToken) : null;

  // Protected dashboard & admin routes
  if (pathname.startsWith("/dashboard") || pathname.startsWith("/admin")) {
    if (accessPayload) {
      return NextResponse.next();
    }

    if (refreshPayload) {
      const refreshUrl = buildAppUrl("/api/auth/refresh", request);
      refreshUrl.searchParams.set("next", `${pathname}${search}`);
      return NextResponse.redirect(refreshUrl);
    }

    const loginUrl = buildAppUrl("/login", request);
    loginUrl.searchParams.set("from", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  // Public auth routes (`/login` and `/signup`): redirect authenticated users straight to `/dashboard`
  if (pathname === "/login" || pathname === "/signup") {
    if (accessPayload) {
      return NextResponse.redirect(buildAppUrl("/dashboard", request));
    }

    if (refreshPayload) {
      const refreshUrl = buildAppUrl("/api/auth/refresh", request);
      refreshUrl.searchParams.set("next", "/dashboard");
      return NextResponse.redirect(refreshUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/login", "/signup", "/dashboard/:path*", "/admin/:path*"],
};
