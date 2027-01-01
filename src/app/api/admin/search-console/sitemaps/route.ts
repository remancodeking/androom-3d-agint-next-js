import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";
import {
  getGscConfigStatusAsync,
  listGscSitemaps,
  submitGscSitemap,
} from "@/lib/google-search-console";

export async function GET(request: NextRequest) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;

  const config = await getGscConfigStatusAsync();
  if (!config.configured) {
    return NextResponse.json({
      ok: true,
      configured: false,
      config,
      sitemaps: [],
    });
  }

  const siteUrl = request.nextUrl.searchParams.get("siteUrl") || undefined;
  try {
    const data = await listGscSitemaps(siteUrl);
    return NextResponse.json({
      ok: true,
      configured: true,
      config,
      ...data,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to fetch sitemaps.";
    return NextResponse.json({ ok: false, configured: true, config, error: message }, { status: 502 });
  }
}

export async function POST(request: NextRequest) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;

  const config = await getGscConfigStatusAsync();
  if (!config.configured) {
    return NextResponse.json(
      { error: "Google Search Console service account credentials are not configured yet." },
      { status: 503 },
    );
  }

  const body = (await request.json().catch(() => null)) as {
    feedpath?: string;
    siteUrl?: string;
  } | null;
  const feedpath = (body?.feedpath || config.defaultSitemapUrl).trim();
  if (!/^https?:\/\//i.test(feedpath)) {
    return NextResponse.json({ error: "Sitemap URL must start with http:// or https://." }, { status: 400 });
  }

  try {
    const result = await submitGscSitemap(feedpath, body?.siteUrl);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to submit sitemap.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
