import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";
import { runBackgroundMaintenance } from "@/lib/token-queue";

export async function POST(request: NextRequest) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;

  const result = await runBackgroundMaintenance(true);
  return NextResponse.json({ ok: true, ...result });
}
