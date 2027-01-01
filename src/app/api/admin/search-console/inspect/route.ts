import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";
import { getGscConfigStatusAsync, inspectGscUrl } from "@/lib/google-search-console";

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
    url?: string;
    siteUrl?: string;
  } | null;
  const url = (body?.url || "").trim();
  if (!/^https?:\/\//i.test(url)) {
    return NextResponse.json(
      { error: "Please provide a valid full URL (e.g., https://vidbrix.com/...)." },
      { status: 400 },
    );
  }

  try {
    const result = await inspectGscUrl(url, body?.siteUrl);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "URL inspection failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
