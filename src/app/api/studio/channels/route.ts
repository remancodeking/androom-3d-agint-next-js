import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { syncUserDriveChannelsIfConnected } from "@/lib/google-drive";
import {
  ensureMultiChannelIndexes,
  generateUniqueR2Folder,
  resolvePublicMediaUrl,
  resolveUserChannelsAndActive,
  sanitizeHandle,
} from "@/lib/public-platform";
import { CreatorProfile, PublicVideo, User } from "@/models";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  }

  await connectDB();
  const user = await User.findById(session.sub).select("_id name email avatarUrl").lean();
  if (!user) {
    return NextResponse.json({ error: "User not found." }, { status: 401 });
  }

  const { channels } = await resolveUserChannelsAndActive({
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
  });

  const videoCounts = await PublicVideo.aggregate<{ _id: string; count: number }>([
    { $match: { userId: user._id } },
    { $group: { _id: { $toString: "$profileId" }, count: { $sum: 1 } } },
  ]);
  const countMap = new Map(videoCounts.map((r) => [r._id, r.count]));

  return NextResponse.json({
    channels: channels.map((c) => ({
      id: c._id.toString(),
      handle: c.handle,
      r2Folder: c.r2Folder,
      displayName: c.displayName,
      bio: c.bio || "",
      category: c.category || "Education",
      avatarUrl: resolvePublicMediaUrl(c.avatarUrl || "", c.avatarR2Key || ""),
      avatarR2Key: c.avatarR2Key || "",
      bannerUrl: resolvePublicMediaUrl(c.bannerUrl || "", c.bannerR2Key || ""),
      bannerR2Key: c.bannerR2Key || "",
      isDefault: Boolean(c.isDefault),
      videoCount: countMap.get(c._id.toString()) || 0,
      createdAt: c.createdAt.toISOString(),
    })),
  });
}

export async function POST(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  }

  await connectDB();
  await ensureMultiChannelIndexes();

  const user = await User.findById(session.sub).select("_id name email avatarUrl").lean();
  if (!user) {
    return NextResponse.json({ error: "User not found." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    displayName?: string;
    handle?: string;
    bio?: string;
    category?: string;
  } | null;

  const displayName = (body?.displayName || "").trim();
  if (displayName.length < 2) {
    return NextResponse.json(
      { error: "Channel name must be at least 2 characters." },
      { status: 400 },
    );
  }

  const handle = sanitizeHandle(body?.handle || displayName, "");
  if (!handle || handle.length < 2) {
    return NextResponse.json(
      { error: "Handle must be at least 2 alphanumeric characters." },
      { status: 400 },
    );
  }

  const existingHandle = await CreatorProfile.findOne({ handle }).select("_id").lean();
  if (existingHandle) {
    return NextResponse.json(
      { error: `Handle @${handle} is already taken. Please choose another handle.` },
      { status: 409 },
    );
  }

  const r2Folder = await generateUniqueR2Folder(handle);
  const existingUserChannels = await CreatorProfile.countDocuments({ userId: user._id });

  const created = await CreatorProfile.create({
    userId: user._id,
    handle,
    r2Folder,
    displayName: displayName.slice(0, 64),
    bio: (body?.bio || "").trim().slice(0, 500),
    category: (body?.category || "Education").trim().slice(0, 48) || "Education",
    avatarUrl: "",
    avatarR2Key: "",
    bannerUrl: "",
    bannerR2Key: "",
    isDefault: existingUserChannels === 0,
  });

  // Auto-create AgentApp/channels/<slug>/pending & completed in Google Drive if connected
  void syncUserDriveChannelsIfConnected(user._id.toString());

  return NextResponse.json(
    {
      ok: true,
      channel: {
        id: created._id.toString(),
        handle: created.handle,
        r2Folder: created.r2Folder,
        displayName: created.displayName,
        bio: created.bio || "",
        category: created.category || "Education",
        avatarUrl: "",
        avatarR2Key: "",
        bannerUrl: "",
        bannerR2Key: "",
        isDefault: created.isDefault,
        videoCount: 0,
        createdAt: created.createdAt.toISOString(),
      },
    },
    { status: 201 },
  );
}
