/**
 * Single source of truth for application public origin (`APP_URL`).
 * Edge-runtime compatible so `src/middleware.ts`, OAuth callbacks, and API routes
 * all derive URLs identically and NEVER bounce back to `localhost` or `0.0.0.0` in production.
 */

interface RequestLike {
  headers?: Headers;
  nextUrl?: { origin?: string };
}

function normalizeBaseUrl(raw?: string): string {
  const trimmed = raw?.trim() || "";
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.origin.replace(/\/$/, "");
  } catch {
    return "";
  }
}

/**
 * Resolves the canonical public origin:
 * 1. `process.env.APP_URL` (primary single source of truth)
 * 2. `x-forwarded-proto` + `x-forwarded-host` (reverse-proxy safe)
 * 3. `host` header (ignoring bind addresses like `0.0.0.0`)
 * 4. `request.nextUrl.origin` (last resort in local dev)
 */
export function getAppUrl(request?: RequestLike): string {
  const configured = normalizeBaseUrl(process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL);
  if (configured) {
    return configured;
  }

  if (request?.headers) {
    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const forwardedProto =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
    if (forwardedHost && !forwardedHost.startsWith("0.0.0.0")) {
      return `${forwardedProto}://${forwardedHost}`.replace(/\/$/, "");
    }

    const host = request.headers.get("host")?.trim();
    if (host && !host.startsWith("0.0.0.0")) {
      const isLocalHost = host.startsWith("localhost") || host.startsWith("127.0.0.1");
      return `${isLocalHost ? "http" : "https"}://${host}`.replace(/\/$/, "");
    }
  }

  const nextOrigin = normalizeBaseUrl(request?.nextUrl?.origin);
  if (nextOrigin && !nextOrigin.includes("0.0.0.0")) {
    return nextOrigin;
  }

  return "";
}

/**
 * Builds an absolute URL rooted at `APP_URL` (never raw internal `request.url`).
 */
export function buildAppUrl(pathname: string, request?: RequestLike): URL {
  const base = getAppUrl(request);
  const safePath = pathname.startsWith("/") ? pathname : `/${pathname}`;
  if (base) {
    return new URL(safePath, `${base}/`);
  }
  // Only reachable if neither APP_URL nor request headers exist at all (e.g. unit test)
  return new URL(safePath, "http://127.0.0.1:3001/");
}

/**
 * Returns whether cookies should set `Secure` based on `APP_URL` / environment.
 */
export function isSecureOrigin(request?: RequestLike): boolean {
  const base = getAppUrl(request);
  if (base) {
    return base.startsWith("https://");
  }
  return process.env.NODE_ENV === "production";
}
