import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  resolvePublicMediaUrl,
  resolveUserChannelsAndActive,
  sanitizeHandle,
} from "@/lib/public-platform";
import { isKeyInChannelFolder, r2Storage } from "@/lib/r2Storage";
import { CreatorProfile, User } from "@/models";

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

  const requestedChannelId = request.nextUrl.searchParams.get("channelId") || "";
  const { activeChannel } = await resolveUserChannelsAndActive(
    {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
    },
    requestedChannelId,
  );

  return NextResponse.json({
    profile: {
      id: activeChannel._id.toString(),
      handle: activeChannel.handle,
      r2Folder: activeChannel.r2Folder,
      displayName: activeChannel.displayName,
      bio: activeChannel.bio || "",
      category: activeChannel.category || "Education",
      avatarUrl: resolvePublicMediaUrl(activeChannel.avatarUrl || "", activeChannel.avatarR2Key || ""),
      avatarR2Key: activeChannel.avatarR2Key || "",
      bannerUrl: resolvePublicMediaUrl(activeChannel.bannerUrl || "", activeChannel.bannerR2Key || ""),
      bannerR2Key: activeChannel.bannerR2Key || "",
      createdAt: activeChannel.createdAt.toISOString(),
    },
  });
}

export async function PATCH(request: NextRequest) {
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

  const body = (await request.json().catch(() => null)) as {
    channelId?: string;
    handle?: string;
    displayName?: string;
    bio?: string;
    category?: string;
    avatarUrl?: string;
    avatarR2Key?: string;
    bannerUrl?: string;
    bannerR2Key?: string;
  } | null;

  const requestedChannelId =
    (body?.channelId || "").trim() || request.nextUrl.searchParams.get("channelId") || "";

  const { channels, activeChannel } = await resolveUserChannelsAndActive(
    {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
    },
    requestedChannelId,
  );

  if (requestedChannelId && !channels.some((c) => c._id.toString() === requestedChannelId)) {
    return NextResponse.json(
      { error: "Channel not found or you do not have permission to edit it." },
      { status: 403 },
    );
  }

  const oldAvatarKey = activeChannel.avatarR2Key || "";
  const oldBannerKey = activeChannel.bannerR2Key || "";

  if (typeof body?.displayName === "string" && body.displayName.trim().length >= 2) {
    activeChannel.displayName = body.displayName.trim().slice(0, 64);
  }

  if (typeof body?.handle === "string" && body.handle.trim()) {
    const clean = sanitizeHandle(body.handle, "");
    if (!clean || clean.length < 2) {
      return NextResponse.json(
        { error: "Handle must be at least 2 alphanumeric characters." },
        { status: 400 },
      );
    }
    const conflict = await CreatorProfile.findOne({
      handle: clean,
      _id: { $ne: activeChannel._id },
    })
      .select("_id")
      .lean();
    if (conflict) {
      return NextResponse.json(
        { error: `Handle @${clean} is already taken. Choose another handle.` },
        { status: 409 },
      );
    }
    activeChannel.handle = clean;
  }

  if (typeof body?.bio === "string") {
    activeChannel.bio = body.bio.trim().slice(0, 500);
  }
  if (typeof body?.category === "string" && body.category.trim()) {
    activeChannel.category = body.category.trim().slice(0, 48);
  }
  if (typeof body?.avatarUrl === "string") {
    activeChannel.avatarUrl = body.avatarUrl.trim();
  }
  if (typeof body?.avatarR2Key === "string") {
    activeChannel.avatarR2Key = body.avatarR2Key.trim();
  }
  if (typeof body?.bannerUrl === "string") {
    activeChannel.bannerUrl = body.bannerUrl.trim();
  }
  if (typeof body?.bannerR2Key === "string") {
    activeChannel.bannerR2Key = body.bannerR2Key.trim();
  }

  await activeChannel.save();

  // Safely delete replaced old R2 branding objects strictly inside this channel's folder
  if (
    oldAvatarKey &&
    oldAvatarKey !== activeChannel.avatarR2Key &&
    isKeyInChannelFolder(oldAvatarKey, activeChannel.r2Folder)
  ) {
    await r2Storage.delete(oldAvatarKey).catch(() => undefined);
  }
  if (
    oldBannerKey &&
    oldBannerKey !== activeChannel.bannerR2Key &&
    isKeyInChannelFolder(oldBannerKey, activeChannel.r2Folder)
  ) {
    await r2Storage.delete(oldBannerKey).catch(() => undefined);
  }

  return NextResponse.json({
    ok: true,
    profile: {
      id: activeChannel._id.toString(),
      handle: activeChannel.handle,
      r2Folder: activeChannel.r2Folder,
      displayName: activeChannel.displayName,
      bio: activeChannel.bio || "",
      category: activeChannel.category || "Education",
      avatarUrl: resolvePublicMediaUrl(activeChannel.avatarUrl || "", activeChannel.avatarR2Key || ""),
      avatarR2Key: activeChannel.avatarR2Key || "",
      bannerUrl: resolvePublicMediaUrl(activeChannel.bannerUrl || "", activeChannel.bannerR2Key || ""),
      bannerR2Key: activeChannel.bannerR2Key || "",
    },
  });
}
