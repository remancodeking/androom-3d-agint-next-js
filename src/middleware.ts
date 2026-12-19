import { NextResponse, type NextRequest } from "next/server";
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

  // Protected dashboard routes
  if (pathname.startsWith("/dashboard")) {
    if (accessPayload) {
      return NextResponse.next();
    }

    if (refreshPayload) {
      const refreshUrl = new URL("/api/auth/refresh", request.url);
      refreshUrl.searchParams.set("next", `${pathname}${search}`);
      return NextResponse.redirect(refreshUrl);
    }

    const loginUrl = new URL("/", request.url);
    loginUrl.searchParams.set("from", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  // Public auth routes (`/` and `/signup`): redirect authenticated users straight to `/dashboard`
  if (pathname === "/" || pathname === "/signup") {
    if (accessPayload) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }

    if (refreshPayload) {
      const refreshUrl = new URL("/api/auth/refresh", request.url);
      refreshUrl.searchParams.set("next", "/dashboard");
      return NextResponse.redirect(refreshUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/signup", "/dashboard/:path*"],
};
