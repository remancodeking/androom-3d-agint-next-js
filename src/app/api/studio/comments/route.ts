import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { resolveUserChannelsAndActive } from "@/lib/public-platform";
import { PublicVideo, PublicVideoComment, User } from "@/models";

async function requireSession(request: NextRequest) {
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
  return { ok: true as const, session, user };
}

export async function GET(request: NextRequest) {
  const auth = await requireSession(request);
  if (!auth.ok) return auth.response;

  const { session, user } = auth;
  const requestedChannelId = request.nextUrl.searchParams.get("channelId") || "";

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

  const ownedVideos = await PublicVideo.find({
    userId: session.sub,
    profileId: activeChannel._id,
  })
    .select("_id slug title videoType")
    .lean();

  if (ownedVideos.length === 0) {
    return NextResponse.json({ comments: [], total: 0 });
  }

  const videoMap = new Map(ownedVideos.map((v) => [v._id.toString(), v]));
  const videoIds = ownedVideos.map((v) => v._id);

  const allDocs = await PublicVideoComment.find({ videoId: { $in: videoIds } })
    .sort({ createdAt: -1 })
    .limit(250)
    .lean();

  const repliesByParent = new Map<
    string,
    Array<{
      id: string;
      parentCommentId: string;
      isCreatorReply: boolean;
      authorName: string;
      authorAvatar: string;
      text: string;
      createdAt: string;
    }>
  >();

  const topLevel = [];
  for (const c of allDocs) {
    if (c.parentCommentId) {
      const parentId = c.parentCommentId.toString();
      const arr = repliesByParent.get(parentId) || [];
      arr.push({
        id: c._id.toString(),
        parentCommentId: parentId,
        isCreatorReply: Boolean(c.isCreatorReply),
        authorName: c.authorName,
        authorAvatar: c.authorAvatar || "",
        text: c.text,
        createdAt: c.createdAt.toISOString(),
      });
      repliesByParent.set(parentId, arr);
    } else {
      topLevel.push(c);
    }
  }

  for (const arr of repliesByParent.values()) {
    arr.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }

  return NextResponse.json({
    comments: topLevel.map((c) => {
      const vid = videoMap.get(c.videoId.toString());
      return {
        id: c._id.toString(),
        videoId: c.videoId.toString(),
        videoSlug: vid?.slug || "",
        videoTitle: vid?.title || "Untitled",
        videoType: vid?.videoType === "short" ? "short" : "video",
        isCreatorReply: Boolean(c.isCreatorReply),
        authorName: c.authorName,
        authorAvatar: c.authorAvatar || "",
        text: c.text,
        createdAt: c.createdAt.toISOString(),
        replies: repliesByParent.get(c._id.toString()) || [],
      };
    }),
    total: allDocs.length,
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireSession(request);
  if (!auth.ok) return auth.response;

  const { session, user } = auth;
  const body = (await request.json().catch(() => null)) as {
    commentId?: string;
    text?: string;
  } | null;

  const commentId = (body?.commentId || "").trim();
  const text = (body?.text || "").trim();
  if (!commentId || !/^[a-f\d]{24}$/i.test(commentId)) {
    return NextResponse.json({ error: "Valid commentId is required." }, { status: 400 });
  }
  if (!text) {
    return NextResponse.json({ error: "Reply text cannot be empty." }, { status: 400 });
  }
  if (text.length > 1500) {
    return NextResponse.json({ error: "Reply must be 1,500 characters or fewer." }, { status: 400 });
  }

  const parentComment = await PublicVideoComment.findById(commentId);
  if (!parentComment) {
    return NextResponse.json({ error: "Comment not found." }, { status: 404 });
  }

  const video = await PublicVideo.findOne({
    _id: parentComment.videoId,
    userId: session.sub,
  });
  if (!video) {
    return NextResponse.json(
      { error: "You can only reply to comments on your own videos from Studio." },
      { status: 403 },
    );
  }

  const rootParentId = parentComment.parentCommentId || parentComment._id;
  const reply = await PublicVideoComment.create({
    videoId: video._id,
    userId: session.sub,
    parentCommentId: rootParentId,
    isCreatorReply: true,
    authorName: user.name || session.name || "Creator",
    authorAvatar: user.avatarUrl || "",
    text,
  });

  video.commentsCount = await PublicVideoComment.countDocuments({ videoId: video._id });
  await video.save();

  return NextResponse.json(
    {
      ok: true,
      reply: {
        id: reply._id.toString(),
        parentCommentId: rootParentId.toString(),
        isCreatorReply: true,
        authorName: reply.authorName,
        authorAvatar: reply.authorAvatar || "",
        text: reply.text,
        createdAt: reply.createdAt.toISOString(),
      },
    },
    { status: 201 },
  );
}

export async function DELETE(request: NextRequest) {
  const auth = await requireSession(request);
  if (!auth.ok) return auth.response;

  const { session } = auth;
  const commentId = (request.nextUrl.searchParams.get("commentId") || "").trim();
  if (!commentId || !/^[a-f\d]{24}$/i.test(commentId)) {
    return NextResponse.json({ error: "Valid commentId is required." }, { status: 400 });
  }

  const comment = await PublicVideoComment.findById(commentId);
  if (!comment) {
    return NextResponse.json({ error: "Comment not found." }, { status: 404 });
  }

  const video = await PublicVideo.findOne({
    _id: comment.videoId,
    userId: session.sub,
  });
  if (!video) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await PublicVideoComment.deleteMany({
    $or: [{ _id: comment._id }, { parentCommentId: comment._id }],
  });

  video.commentsCount = await PublicVideoComment.countDocuments({ videoId: video._id });
  await video.save();

  return NextResponse.json({ ok: true, deletedId: commentId, commentsCount: video.commentsCount });
}
