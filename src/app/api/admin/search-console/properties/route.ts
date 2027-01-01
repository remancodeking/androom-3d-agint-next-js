import { NextResponse, type NextRequest } from "next/server";
import { SITE_CONFIG } from "@/config/siteConfig";
import { requireAdminApi } from "@/lib/admin-guard";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { getDefaultSitemapUrl, getGscConfigStatusAsync } from "@/lib/google-search-console";
import { GscProperty } from "@/models";

export async function GET(request: NextRequest) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;

  const config = await getGscConfigStatusAsync();
  if (!isDatabaseConfigured()) {
    return NextResponse.json({
      ok: true,
      config,
      properties: [
        {
          id: "default",
          siteUrl: config.siteUrl,
          label: `${SITE_CONFIG.name} Primary`,
          defaultSitemapUrl: config.defaultSitemapUrl,
          isPrimary: true,
        },
      ],
    });
  }

  await connectDB();

  let docs = await GscProperty.find({}).sort({ isPrimary: -1, createdAt: 1 }).lean();
  if (docs.length === 0) {
    try {
      await GscProperty.create({
        siteUrl: config.siteUrl,
        label: `${SITE_CONFIG.name} Primary`,
        defaultSitemapUrl: config.defaultSitemapUrl,
        isPrimary: true,
        addedByUserId: guard.session.sub,
      });
    } catch {
      // Ignore concurrent seed
    }
    docs = await GscProperty.find({}).sort({ isPrimary: -1, createdAt: 1 }).lean();
  }

  return NextResponse.json({
    ok: true,
    config,
    properties: docs.map((p) => ({
      id: p._id.toString(),
      siteUrl: p.siteUrl,
      label: p.label || p.siteUrl,
      defaultSitemapUrl: p.defaultSitemapUrl || getDefaultSitemapUrl(),
      isPrimary: Boolean(p.isPrimary),
    })),
  });
}

export async function POST(request: NextRequest) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  const body = (await request.json().catch(() => null)) as {
    siteUrl?: string;
    label?: string;
    defaultSitemapUrl?: string;
    isPrimary?: boolean;
  } | null;

  const siteUrl = (body?.siteUrl || "").trim();
  if (!siteUrl || (!siteUrl.startsWith("sc-domain:") && !/^https?:\/\//i.test(siteUrl))) {
    return NextResponse.json(
      { error: "Property must start with 'sc-domain:' (e.g. sc-domain:vidbrix.com) or https://." },
      { status: 400 },
    );
  }

  await connectDB();
  const existing = await GscProperty.findOne({ siteUrl });
  if (existing) {
    return NextResponse.json({ error: "This Search Console property is already added." }, { status: 409 });
  }

  if (body?.isPrimary) {
    await GscProperty.updateMany({}, { $set: { isPrimary: false } });
  }

  const derivedSitemap =
    (body?.defaultSitemapUrl || "").trim() ||
    (siteUrl.startsWith("sc-domain:")
      ? `https://${siteUrl.replace(/^sc-domain:/, "")}/sitemap.xml`
      : `${siteUrl.replace(/\/+$/, "")}/sitemap.xml`);

  const created = await GscProperty.create({
    siteUrl,
    label: (body?.label || siteUrl).trim(),
    defaultSitemapUrl: derivedSitemap,
    isPrimary: Boolean(body?.isPrimary),
    addedByUserId: guard.session.sub,
  });

  return NextResponse.json(
    {
      ok: true,
      property: {
        id: created._id.toString(),
        siteUrl: created.siteUrl,
        label: created.label,
        defaultSitemapUrl: created.defaultSitemapUrl,
        isPrimary: created.isPrimary,
      },
    },
    { status: 201 },
  );
}

export async function DELETE(request: NextRequest) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;

  const id = (request.nextUrl.searchParams.get("id") || "").trim();
  if (!id || !/^[a-f\d]{24}$/i.test(id)) {
    return NextResponse.json({ error: "Valid property id is required." }, { status: 400 });
  }

  await connectDB();
  await GscProperty.deleteOne({ _id: id });
  return NextResponse.json({ ok: true, deletedId: id });
}
