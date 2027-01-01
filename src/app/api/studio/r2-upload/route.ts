import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { resolveUserChannelsAndActive } from "@/lib/public-platform";
import {
  getChannelR2Folder,
  isKeyInChannelFolder,
  r2Storage,
  type ChannelR2AssetKind,
} from "@/lib/r2Storage";
import { User } from "@/models";

export const runtime = "nodejs";
export const maxDuration = 300;

const VALID_KINDS = new Set<ChannelR2AssetKind>([
  "logo",
  "banner",
  "video",
  "short",
  "thumbnail",
  "article_image",
  "asset",
]);

/**
 * Strictly per-channel multi-tenant Cloudflare R2 upload route.
 * Enforces exact bucket hierarchy inside `androom-3d`:
 *   channels/{channel_folder}/branding/logo/{filename}
 *   channels/{channel_folder}/branding/banners/{filename}
 *   channels/{channel_folder}/videos/{filename}
 *   channels/{channel_folder}/shorts/{filename}
 *   channels/{channel_folder}/thumbnails/{filename}
 *   channels/{channel_folder}/assets/{filename}
 */
export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isDatabaseConfigured() || !r2Storage.isConfigured()) {
    return NextResponse.json({ files: [], prefix: "" });
  }

  await connectDB();
  const user = await User.findById(session.sub).select("_id name email avatarUrl").lean();
  if (!user) {
    return NextResponse.json({ error: "User not found." }, { status: 401 });
  }

  const requestedChannelId = request.nextUrl.searchParams.get("channelId") || "";
  const rawKind = (request.nextUrl.searchParams.get("kind") || "").trim().toLowerCase() as ChannelR2AssetKind;
  const kind = VALID_KINDS.has(rawKind) ? rawKind : undefined;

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
    return NextResponse.json({ error: "Channel not found." }, { status: 403 });
  }

  const prefix = kind
    ? `${getChannelR2Folder(activeChannel.r2Folder, kind)}/`
    : r2Storage.getChannelPrefix(activeChannel.r2Folder);
  const files = await r2Storage.listChannelObjects(activeChannel.r2Folder, kind, 200);

  return NextResponse.json({
    channelId: activeChannel._id.toString(),
    channelFolder: activeChannel.r2Folder,
    prefix,
    files: files.map((f) => ({
      key: f.key,
      size: f.size,
      lastModified: f.lastModified ? f.lastModified.toISOString() : null,
      publicUrl: `/api/public/media?key=${encodeURIComponent(f.key)}`,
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
  if (!r2Storage.isConfigured()) {
    return NextResponse.json(
      { error: "Cloudflare R2 storage is not configured on the server." },
      { status: 503 },
    );
  }

  try {
    await connectDB();
    const user = await User.findById(session.sub).select("_id name email avatarUrl").lean();
    if (!user) {
      return NextResponse.json({ error: "User not found." }, { status: 401 });
    }

    const fd = await request.formData();
    const file = fd.get("file");
    const requestedChannelId = String(fd.get("channelId") || "").trim();
    const rawKind = String(fd.get("kind") || "video").trim().toLowerCase() as ChannelR2AssetKind;
    const replaceOldKey = String(fd.get("replaceOldKey") || "").trim();

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: "Please attach a non-empty file." }, { status: 400 });
    }

    const kind: ChannelR2AssetKind = VALID_KINDS.has(rawKind) ? rawKind : "asset";

    // STRICT OWNERSHIP CHECK: Verify channel belongs to `session.sub`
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
        { error: "Channel not found or you do not have permission to upload to it." },
        { status: 403 },
      );
    }

    const folder = getChannelR2Folder(activeChannel.r2Folder, kind);
    const resourceType: "video" | "image" | "raw" =
      kind === "video" || kind === "short"
        ? "video"
        : kind === "logo" || kind === "banner" || kind === "thumbnail" || kind === "article_image"
          ? "image"
          : "raw";

    const buffer = await file.arrayBuffer();
    const uploaded = await r2Storage.upload({
      buffer,
      filename:
        file.name ||
        (resourceType === "image" ? `${kind}.jpg` : resourceType === "video" ? `${kind}.mp4` : "asset.bin"),
      mimeType:
        file.type ||
        (resourceType === "image" ? "image/jpeg" : resourceType === "video" ? "video/mp4" : "application/octet-stream"),
      folder,
      resourceType,
      context: {
        owner_user_id: session.sub,
        channel_id: activeChannel._id.toString(),
        channel_folder: activeChannel.r2Folder,
        asset_kind: kind,
      },
    });

    // If replacing an existing object INSIDE this exact channel's folder, safely remove the old object
    if (
      replaceOldKey &&
      replaceOldKey !== uploaded.key &&
      isKeyInChannelFolder(replaceOldKey, activeChannel.r2Folder)
    ) {
      await r2Storage.delete(replaceOldKey).catch(() => undefined);
    }

    const publicUrl = `/api/public/media?key=${encodeURIComponent(uploaded.key)}`;

    return NextResponse.json(
      {
        ok: true,
        channelId: activeChannel._id.toString(),
        channelFolder: activeChannel.r2Folder,
        folder,
        key: uploaded.key,
        public_id: uploaded.key,
        secure_url: publicUrl,
        public_url: publicUrl,
        bytes: uploaded.bytes,
        contentType: uploaded.contentType,
      },
      { status: 201 },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to upload file to Cloudflare R2.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
