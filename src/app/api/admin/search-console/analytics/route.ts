import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";
import { getGscConfigStatusAsync, queryGscSearchAnalytics } from "@/lib/google-search-console";

export async function GET(request: NextRequest) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;

  const config = await getGscConfigStatusAsync();
  if (!config.configured) {
    return NextResponse.json({
      ok: true,
      configured: false,
      config,
      summary: { clicks: 0, impressions: 0, ctr: 0, position: 0 },
      daily: [],
      topQueries: [],
      topPages: [],
    });
  }

  const days = Math.max(7, Math.min(90, Number(request.nextUrl.searchParams.get("days") || 28)));
  const siteUrl = request.nextUrl.searchParams.get("siteUrl") || undefined;
  try {
    const data = await queryGscSearchAnalytics(days, siteUrl);
    return NextResponse.json({
      ok: true,
      configured: true,
      config,
      ...data,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to query Search Analytics.";
    return NextResponse.json({ ok: false, configured: true, config, error: message }, { status: 502 });
  }
}
