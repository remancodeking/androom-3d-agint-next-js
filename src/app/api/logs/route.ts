import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { ActivityLog, User } from "@/models";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ ok: true, logs: [] });
  }

  await connectDB();

  const sp = request.nextUrl.searchParams;
  const channelId = sp.get("channelId")?.trim() || "";
  const status = sp.get("status")?.trim() || "";
  const source = sp.get("source")?.trim() || "";
  const limit = Math.min(200, Math.max(10, Number(sp.get("limit") || 60)));

  const dbUser = await User.findById(session.sub).select("role").lean();
  const isAdmin = dbUser?.role === "admin";

  const filter: Record<string, unknown> = isAdmin ? {} : { userId: session.sub };
  if (channelId && channelId !== "all" && /^[a-f\d]{24}$/i.test(channelId)) {
    filter.channelId = channelId;
  }
  if (status && status !== "all") {
    filter.status = status;
  }
  if (source && source !== "all") {
    filter.source = source;
  }

  const docs = await ActivityLog.find(filter).sort({ createdAt: -1 }).limit(limit).lean();

  const logs = docs.map((d) => ({
    id: d._id.toString(),
    source: d.source,
    apiKeyName: d.apiKeyName || "",
    action: d.action,
    platform: d.platform || "system",
    channelId: d.channelId ? d.channelId.toString() : "",
    channelName: d.channelName || "",
    videoTitle: d.videoTitle || "",
    jobId: d.jobId || "",
    status: d.status,
    reason: d.reason || "",
    createdAt: new Date(d.createdAt).toISOString(),
  }));

  return NextResponse.json({ ok: true, logs });
}
