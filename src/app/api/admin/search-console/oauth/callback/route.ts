import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";
import { buildAppUrl, getAppUrl, isSecureOrigin } from "@/lib/app-url";
import { encryptSecret } from "@/lib/crypto";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  exchangeGscOAuthCode,
  fetchGoogleUserEmail,
  GSC_OAUTH_STATE_COOKIE,
  listVerifiedGscSites,
} from "@/lib/google-search-console";
import { GscConnection, GscProperty } from "@/models";

export async function GET(request: NextRequest) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;

  const origin = getAppUrl(request);
  const url = request.nextUrl;
  const oauthError = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const storedState = request.cookies.get(GSC_OAUTH_STATE_COOKIE)?.value;

  const redirectTo = (params: Record<string, string>) => {
    const dest = buildAppUrl("/admin", request);
    for (const [k, v] of Object.entries(params)) {
      dest.searchParams.set(k, v);
    }
    const res = NextResponse.redirect(dest);
    res.cookies.set(GSC_OAUTH_STATE_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: isSecureOrigin(request),
      path: "/",
      maxAge: 0,
    });
    return res;
  };

  if (oauthError) {
    return redirectTo({ gsc_error: `Google OAuth denied: ${oauthError}` });
  }
  if (!code || !state || !storedState || state !== storedState) {
    return redirectTo({ gsc_error: "Invalid or expired OAuth state. Please try connecting again." });
  }
  if (!isDatabaseConfigured()) {
    return redirectTo({ gsc_error: "Database is not configured." });
  }

  try {
    const tokens = await exchangeGscOAuthCode(code, origin);
    const email = await fetchGoogleUserEmail(tokens.access_token);

    await connectDB();

    const updateDoc: Record<string, unknown> = {
      provider: "google_search_console",
      email,
      accessToken: encryptSecret(tokens.access_token),
      tokenExpiresAt: new Date(Date.now() + Number(tokens.expires_in || 3500) * 1000),
      scope: tokens.scope || "",
      connectedByUserId: guard.session.sub,
      connected: true,
    };
    if (tokens.refresh_token) {
      updateDoc.refreshToken = encryptSecret(tokens.refresh_token);
    }

    await GscConnection.findOneAndUpdate(
      { provider: "google_search_console" },
      { $set: updateDoc },
      { upsert: true, new: true },
    );

    // Auto-import verified properties from this Google Search Console account
    const verifiedSites = await listVerifiedGscSites(tokens.access_token);
    for (const site of verifiedSites) {
      const derivedSitemap = site.siteUrl.startsWith("sc-domain:")
        ? `https://${site.siteUrl.replace(/^sc-domain:/, "")}/sitemap.xml`
        : `${site.siteUrl.replace(/\/+$/, "")}/sitemap.xml`;
      await GscProperty.findOneAndUpdate(
        { siteUrl: site.siteUrl },
        {
          $setOnInsert: {
            siteUrl: site.siteUrl,
            label: site.siteUrl,
            defaultSitemapUrl: derivedSitemap,
            isPrimary: site.siteUrl.includes("vidbrix.com"),
            addedByUserId: guard.session.sub,
          },
        },
        { upsert: true },
      ).catch(() => undefined);
    }

    return redirectTo({ gsc_connected: "1" });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Failed to connect Google Search Console.";
    return redirectTo({ gsc_error: msg.slice(0, 180) });
  }
}
