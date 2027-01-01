import { SignJWT, jwtVerify, type JWTPayload } from "jose";
import type { NextResponse } from "next/server";
import { isSecureOrigin } from "@/lib/app-url";

export const ACCESS_COOKIE_NAME = "agent_access_token";
export const REFRESH_COOKIE_NAME = "agent_refresh_token";

export interface AuthTokenPayload extends JWTPayload {
  sub: string;
  email: string;
  name: string;
  role: "admin" | "user";
  type: "access" | "refresh";
  jti?: string;
}

const DEV_FALLBACK_ACCESS = "dev-insecure-access-secret-set-JWT_ACCESS_SECRET-in-env";
const DEV_FALLBACK_REFRESH = "dev-insecure-refresh-secret-set-JWT_REFRESH_SECRET-in-env";

function getAccessSecret(): Uint8Array {
  const secret = process.env.JWT_ACCESS_SECRET?.trim() || DEV_FALLBACK_ACCESS;
  return new TextEncoder().encode(secret);
}

function getRefreshSecret(): Uint8Array {
  const secret = process.env.JWT_REFRESH_SECRET?.trim() || DEV_FALLBACK_REFRESH;
  return new TextEncoder().encode(secret);
}

export function getAccessExpiresIn(): string {
  return process.env.JWT_ACCESS_EXPIRES_IN?.trim() || "15m";
}

export function getRefreshExpiresIn(): string {
  return process.env.JWT_REFRESH_EXPIRES_IN?.trim() || "7d";
}

export function parseDurationToSeconds(expr: string, fallbackSec: number): number {
  const match = expr.trim().match(/^(\d+)\s*([smhd])$/i);
  if (!match) return fallbackSec;
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (unit === "s") return amount;
  if (unit === "m") return amount * 60;
  if (unit === "h") return amount * 3600;
  if (unit === "d") return amount * 86400;
  return fallbackSec;
}

export async function signAccessToken(user: {
  id: string;
  email: string;
  name: string;
  role: "admin" | "user";
}): Promise<string> {
  return new SignJWT({
    email: user.email,
    name: user.name,
    role: user.role,
    type: "access",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(getAccessExpiresIn())
    .sign(getAccessSecret());
}

export async function signRefreshToken(
  user: {
    id: string;
    email: string;
    name: string;
    role: "admin" | "user";
  },
  jti: string,
): Promise<string> {
  return new SignJWT({
    email: user.email,
    name: user.name,
    role: user.role,
    type: "refresh",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setJti(jti)
    .setIssuedAt()
    .setExpirationTime(getRefreshExpiresIn())
    .sign(getRefreshSecret());
}

export async function verifyAccessToken(token: string): Promise<AuthTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getAccessSecret());
    if (payload.type !== "access" || typeof payload.sub !== "string") return null;
    return payload as AuthTokenPayload;
  } catch {
    return null;
  }
}

export async function verifyRefreshToken(token: string): Promise<AuthTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getRefreshSecret());
    if (payload.type !== "refresh" || typeof payload.sub !== "string") return null;
    return payload as AuthTokenPayload;
  } catch {
    return null;
  }
}

export async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function setAuthCookies(
  response: NextResponse,
  accessToken: string,
  refreshToken: string,
): void {
  const secure = isSecureOrigin();
  const accessMaxAge = parseDurationToSeconds(getAccessExpiresIn(), 15 * 60);
  const refreshMaxAge = parseDurationToSeconds(getRefreshExpiresIn(), 7 * 86400);

  response.cookies.set(ACCESS_COOKIE_NAME, accessToken, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: accessMaxAge,
  });

  response.cookies.set(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: refreshMaxAge,
  });
}

export function clearAuthCookies(response: NextResponse): void {
  const secure = isSecureOrigin();
  response.cookies.set(ACCESS_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 0,
  });
  response.cookies.set(REFRESH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 0,
  });
}
