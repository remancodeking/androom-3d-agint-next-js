import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { resolveUserChannelsAndActive } from "@/lib/public-platform";
import { PublicPlaylist, PublicVideo, User } from "@/models";

async function requireAuthChannel(request: NextRequest, bodyChannelId?: string) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session?.sub) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (!isDatabaseConfigured()) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: "Database is not configured." }, { status: 503 }),
    };
  }
  await connectDB();
  const user = await User.findById(session.sub).select("_id name email avatarUrl").lean();
  if (!user) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: "User not found." }, { status: 401 }),
    };
  }
  const reqId = (bodyChannelId || "").trim() || request.nextUrl.searchParams.get("channelId") || "";
  const { channels, activeChannel } = await resolveUserChannelsAndActive(
    {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
    },
    reqId,
  );
  if (reqId && !channels.some((c) => c._id.toString() === reqId)) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: "Channel not found." }, { status: 403 }),
    };
  }
  return { ok: true as const, session, profile: activeChannel };
}

export async function GET(request: NextRequest) {
  const auth = await requireAuthChannel(request);
  if (!auth.ok) return auth.response;

  const playlists = await PublicPlaylist.find({
    userId: auth.session.sub,
    profileId: auth.profile._id,
  })
    .sort({ createdAt: -1 })
    .lean();

  return NextResponse.json({
    playlists: playlists.map((p) => ({
      id: p._id.toString(),
      title: p.title,
      description: p.description || "",
      isPublic: Boolean(p.isPublic),
      createdAt: p.createdAt.toISOString(),
    })),
  });
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as {
    channelId?: string;
    title?: string;
    description?: string;
    isPublic?: boolean;
  } | null;

  const auth = await requireAuthChannel(request, body?.channelId);
  if (!auth.ok) return auth.response;

  const title = (body?.title || "").trim();
  if (!title) {
    return NextResponse.json({ error: "Playlist title is required." }, { status: 400 });
  }

  const created = await PublicPlaylist.create({
    userId: auth.session.sub,
    profileId: auth.profile._id,
    title,
    description: (body?.description || "").trim(),
    isPublic: body?.isPublic !== false,
  });

  return NextResponse.json(
    {
      ok: true,
      playlist: {
        id: created._id.toString(),
        title: created.title,
        description: created.description || "",
        isPublic: created.isPublic,
        createdAt: created.createdAt.toISOString(),
      },
    },
    { status: 201 },
  );
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAuthChannel(request);
  if (!auth.ok) return auth.response;

  const id = (request.nextUrl.searchParams.get("id") || "").trim();
  if (!id || !/^[a-f\d]{24}$/i.test(id)) {
    return NextResponse.json({ error: "Valid playlist id is required." }, { status: 400 });
  }

  const deleted = await PublicPlaylist.findOneAndDelete({
    _id: id,
    userId: auth.session.sub,
    profileId: auth.profile._id,
  });
  if (!deleted) {
    return NextResponse.json({ error: "Playlist not found." }, { status: 404 });
  }

  await PublicVideo.updateMany(
    { userId: auth.session.sub, playlistId: deleted._id },
    { $set: { playlistId: null } },
  );

  return NextResponse.json({ ok: true, id: deleted._id.toString() });
}
