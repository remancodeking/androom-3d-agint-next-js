import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { GscConnection } from "@/models";

export async function POST(request: NextRequest) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;

  if (isDatabaseConfigured()) {
    await connectDB();
    await GscConnection.deleteMany({ provider: "google_search_console" });
  }

  return NextResponse.json({ ok: true });
}
