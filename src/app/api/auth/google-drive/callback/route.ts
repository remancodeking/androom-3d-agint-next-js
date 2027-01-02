import { NextResponse, type NextRequest } from "next/server";
import { buildAppUrl, getAppUrl, isSecureOrigin } from "@/lib/app-url";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  exchangeDriveCode,
  fetchGoogleDriveEmail,
  getDriveOAuthConfig,
  GOOGLE_DRIVE_OAUTH_STATE_COOKIE,
  initializeUserDriveWorkspace,
} from "@/lib/google-drive";
import { ActivityLog, GoogleDriveConnection } from "@/models";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const origin = getAppUrl(request);
  const url = request.nextUrl;
  const oauthError = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const storedState = request.cookies.get(GOOGLE_DRIVE_OAUTH_STATE_COOKIE)?.value;

  const redirectWith = (params: Record<string, string>) => {
    const dest = buildAppUrl("/dashboard/google-drive", request);
    for (const [k, v] of Object.entries(params)) {
      dest.searchParams.set(k, v);
    }
    const res = NextResponse.redirect(dest);
    res.cookies.set(GOOGLE_DRIVE_OAUTH_STATE_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: isSecureOrigin(request),
      path: "/",
      maxAge: 0,
    });
    return res;
  };

  if (oauthError) {
    return redirectWith({ error: `Google Drive authorization denied: ${oauthError}` });
  }

  if (!code || !state || !storedState || state !== storedState) {
    return redirectWith({ error: "Invalid or expired Google Drive OAuth state. Please try again." });
  }

  const accessToken = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = accessToken ? await verifyAccessToken(accessToken) : null;
  if (!session?.sub) {
    return redirectWith({ error: "Your session expired. Please sign in and reconnect Google Drive." });
  }

  if (!getDriveOAuthConfig(origin).configured) {
    return redirectWith({ error: "Google OAuth client credentials are missing." });
  }

  if (!isDatabaseConfigured()) {
    return redirectWith({ error: "Database is not configured." });
  }

  try {
    const tokens = await exchangeDriveCode(code, origin);
    const googleEmail = await fetchGoogleDriveEmail(tokens.access_token);

    await connectDB();

    const updateDoc: Record<string, unknown> = {
      userId: session.sub,
      connected: true,
      googleEmail: googleEmail || session.email || "",
      accessToken: encryptSecret(tokens.access_token),
      tokenExpiresAt: new Date(Date.now() + (tokens.expires_in || 3600) * 1000),
      scope: tokens.scope || "https://www.googleapis.com/auth/drive.file",
      lastError: null,
    };
    if (tokens.refresh_token) {
      updateDoc.refreshToken = encryptSecret(tokens.refresh_token);
    }

    await GoogleDriveConnection.findOneAndUpdate(
      { userId: session.sub },
      { $set: updateDoc },
      { upsert: true, new: true },
    );

    // Auto-create AgentApp/ai, automation, channels (strictly dynamic) + state.json + webhook
    await initializeUserDriveWorkspace(session.sub, origin);

    await ActivityLog.create({
      source: "dashboard",
      userId: session.sub,
      action: "publish",
      platform: "system",
      status: "success",
      reason: `Connected Google Drive (${googleEmail || session.email}) and initialized AgentApp/ automation workspace.`,
    }).catch(() => undefined);

    return redirectWith({ connected: "1" });
  } catch (err) {
    console.error("[auth/google-drive/callback] error:", err);
    const msg = err instanceof Error ? err.message : "Failed to complete Google Drive connection.";
    return redirectWith({ error: msg.slice(0, 220) });
  }
}
