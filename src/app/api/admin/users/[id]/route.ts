import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { resolvePublicMediaUrl } from "@/lib/public-platform";
import { CreatorProfile, PublicVideo, RefreshToken, User } from "@/models";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  }

  const { id } = await context.params;
  if (!/^[a-f\d]{24}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid user ID." }, { status: 400 });
  }

  await connectDB();

  const user = await User.findById(id)
    .select("_id name email role accountStatus avatarUrl lastActiveAt createdAt updatedAt")
    .lean();
  if (!user) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  const [channels, videos] = await Promise.all([
    CreatorProfile.find({ userId: user._id }).sort({ createdAt: -1 }).lean(),
    PublicVideo.find({ userId: user._id }).sort({ createdAt: -1 }).limit(100).lean(),
  ]);

  const chMap = new Map(channels.map((c) => [c._id.toString(), c]));

  return NextResponse.json({
    ok: true,
    user: {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role === "admin" ? "admin" : "user",
      accountStatus: user.accountStatus === "suspended" ? "suspended" : "active",
      avatarUrl: user.avatarUrl || "",
      createdAt: user.createdAt.toISOString(),
      lastActiveAt: user.lastActiveAt ? user.lastActiveAt.toISOString() : user.updatedAt.toISOString(),
    },
    channels: channels.map((c) => ({
      id: c._id.toString(),
      handle: c.handle,
      displayName: c.displayName,
      category: c.category || "Education",
      subscribersCount: Number(c.subscribersCount || 0),
      avatarUrl: resolvePublicMediaUrl(c.avatarUrl || "", c.avatarR2Key || ""),
      createdAt: c.createdAt.toISOString(),
    })),
    videos: videos.map((v) => {
      const ch = chMap.get(v.profileId.toString());
      return {
        id: v._id.toString(),
        slug: v.slug,
        title: v.title,
        videoType: v.videoType === "short" ? "short" : "video",
        status: v.status,
        sitemapStatus: v.sitemapStatus || "pending_approval",
        inSitemap: Boolean(v.inSitemap),
        thumbnailUrl: resolvePublicMediaUrl(v.thumbnailUrl || "", v.thumbnailR2Key || "", v.slug),
        videoUrl: resolvePublicMediaUrl(v.videoUrl || "", v.r2VideoKey || "", v.slug),
        viewsCount: Number(v.viewsCount || 0),
        channelName: ch?.displayName || "",
        channelHandle: ch?.handle || "",
        createdAt: v.createdAt.toISOString(),
      };
    }),
  });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  }

  const { id } = await context.params;
  if (!/^[a-f\d]{24}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid user ID." }, { status: 400 });
  }

  const body = (await request.json().catch(() => null)) as {
    role?: "admin" | "user";
    accountStatus?: "active" | "suspended";
  } | null;

  await connectDB();

  const target = await User.findById(id);
  if (!target) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  const activeAdminsCount = await User.countDocuments({
    role: "admin",
    accountStatus: { $ne: "suspended" },
  });

  const targetIsActiveAdmin = target.role === "admin" && target.accountStatus !== "suspended";

  if (body?.role && (body.role === "admin" || body.role === "user")) {
    if (target._id.toString() === guard.session.sub && body.role === "user") {
      return NextResponse.json(
        {
          error:
            "You cannot remove administrator access from your own currently signed-in account.",
        },
        { status: 400 },
      );
    }
    if (targetIsActiveAdmin && body.role === "user" && activeAdminsCount <= 1) {
      return NextResponse.json(
        {
          error:
            "Cannot remove admin role from the last active administrator. Assign another admin first.",
        },
        { status: 400 },
      );
    }
    target.role = body.role;
  }

  if (body?.accountStatus && (body.accountStatus === "active" || body.accountStatus === "suspended")) {
    if (targetIsActiveAdmin && body.accountStatus === "suspended" && activeAdminsCount <= 1) {
      return NextResponse.json(
        { error: "Cannot suspend the last active administrator account." },
        { status: 400 },
      );
    }
    if (target._id.toString() === guard.session.sub && body.accountStatus === "suspended") {
      return NextResponse.json(
        { error: "You cannot suspend your own currently active admin account." },
        { status: 400 },
      );
    }
    target.accountStatus = body.accountStatus;

    // Revoke refresh tokens immediately on suspension
    if (body.accountStatus === "suspended") {
      await RefreshToken.updateMany({ userId: target._id }, { $set: { revoked: true } });
    }
  }

  await target.save();

  return NextResponse.json({
    ok: true,
    user: {
      id: target._id.toString(),
      name: target.name,
      email: target.email,
      role: target.role,
      accountStatus: target.accountStatus,
    },
  });
}
