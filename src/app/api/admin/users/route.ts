import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { CreatorProfile, PublicVideo, User } from "@/models";

export async function GET(request: NextRequest) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  }

  await connectDB();

  const { searchParams } = request.nextUrl;
  const q = (searchParams.get("q") || "").trim().toLowerCase();
  const roleFilter = (searchParams.get("role") || "all").toLowerCase();
  const statusFilter = (searchParams.get("status") || "all").toLowerCase();

  const [users, channelAgg, videoAgg] = await Promise.all([
    User.find({})
      .select("_id name email role accountStatus avatarUrl lastActiveAt createdAt updatedAt")
      .sort({ createdAt: -1 })
      .lean(),
    CreatorProfile.aggregate<{ _id: string; count: number }>([
      { $group: { _id: { $toString: "$userId" }, count: { $sum: 1 } } },
    ]),
    PublicVideo.aggregate<{ _id: string; count: number; totalViews: number }>([
      {
        $group: {
          _id: { $toString: "$userId" },
          count: { $sum: 1 },
          totalViews: { $sum: { $ifNull: ["$viewsCount", 0] } },
        },
      },
    ]),
  ]);

  const channelsByUser = new Map(channelAgg.map((r) => [r._id, r.count]));
  const videosByUser = new Map(videoAgg.map((r) => [r._id, r]));

  const serialized = users
    .map((u) => {
      const id = u._id.toString();
      const vStats = videosByUser.get(id);
      const accountStatus = u.accountStatus === "suspended" ? "suspended" : "active";
      return {
        id,
        name: u.name,
        email: u.email,
        role: u.role === "admin" ? ("admin" as const) : ("user" as const),
        accountStatus: accountStatus as "active" | "suspended",
        avatarUrl: u.avatarUrl || "",
        channelsCount: channelsByUser.get(id) || 0,
        videosCount: vStats?.count || 0,
        totalViews: vStats?.totalViews || 0,
        createdAt: u.createdAt.toISOString(),
        lastActiveAt: u.lastActiveAt ? u.lastActiveAt.toISOString() : u.updatedAt.toISOString(),
        isSelf: id === guard.session.sub,
      };
    })
    .filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (statusFilter !== "all" && u.accountStatus !== statusFilter) return false;
      if (q) {
        const hay = `${u.name} ${u.email} ${u.role}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

  return NextResponse.json({
    ok: true,
    total: serialized.length,
    adminCount: users.filter((u) => u.role === "admin" && u.accountStatus !== "suspended").length,
    users: serialized,
  });
}
