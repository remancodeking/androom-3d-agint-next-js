import { NextResponse, type NextRequest } from "next/server";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { getOptionalSession } from "@/lib/public-platform";
import { PublicVideo, PublicVideoComment, User } from "@/models";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ comments: [], total: 0 });
  }

  await connectDB();
  const { slug } = await context.params;
  const video = await PublicVideo.findOne({
    slug: decodeURIComponent(slug || "").trim().toLowerCase(),
    status: { $in: ["published", "unlisted"] },
  })
    .select("_id commentsCount")
    .lean();

  if (!video) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }

  const limit = Math.min(200, Math.max(1, Number(request.nextUrl.searchParams.get("limit") || 100)));
  const allDocs = await PublicVideoComment.find({ videoId: video._id })
    .sort({ createdAt: -1 })
    .limit(limit)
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

  // Sort replies oldest-first so threads read naturally
  for (const arr of repliesByParent.values()) {
    arr.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }

  return NextResponse.json({
    comments: topLevel.map((c) => {
      const id = c._id.toString();
      return {
        id,
        parentCommentId: null,
        isCreatorReply: Boolean(c.isCreatorReply),
        authorName: c.authorName,
        authorAvatar: c.authorAvatar || "",
        text: c.text,
        createdAt: c.createdAt.toISOString(),
        replies: repliesByParent.get(id) || [],
      };
    }),
    total: allDocs.length,
  });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const session = await getOptionalSession(request);
  if (!session?.sub) {
    return NextResponse.json(
      { error: "Please sign in to post a comment.", authRequired: true },
      { status: 401 },
    );
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  await connectDB();
  const { slug } = await context.params;
  const video = await PublicVideo.findOne({
    slug: decodeURIComponent(slug || "").trim().toLowerCase(),
    status: { $in: ["published", "unlisted"] },
  });

  if (!video) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }

  const body = (await request.json().catch(() => null)) as {
    text?: string;
    parentCommentId?: string | null;
  } | null;
  const text = (body?.text || "").trim();
  if (!text) {
    return NextResponse.json({ error: "Comment cannot be empty." }, { status: 400 });
  }
  if (text.length > 1500) {
    return NextResponse.json(
      { error: "Comment must be 1,500 characters or fewer." },
      { status: 400 },
    );
  }

  let verifiedParentId: string | null = null;
  if (body?.parentCommentId && /^[a-f\d]{24}$/i.test(body.parentCommentId)) {
    const parent = await PublicVideoComment.findOne({
      _id: body.parentCommentId,
      videoId: video._id,
    })
      .select("_id parentCommentId")
      .lean();
    if (!parent) {
      return NextResponse.json({ error: "Parent comment not found." }, { status: 404 });
    }
    // Flatten nested replies to top-level parent cleanly
    verifiedParentId = parent.parentCommentId
      ? parent.parentCommentId.toString()
      : parent._id.toString();
  }

  const user = await User.findById(session.sub).select("name avatarUrl").lean();
  const isCreatorReply = video.userId.toString() === session.sub;

  const comment = await PublicVideoComment.create({
    videoId: video._id,
    userId: session.sub,
    parentCommentId: verifiedParentId,
    isCreatorReply,
    authorName: user?.name || session.name || "Member",
    authorAvatar: user?.avatarUrl || "",
    text,
  });

  const totalCount = await PublicVideoComment.countDocuments({ videoId: video._id });
  video.commentsCount = totalCount;
  await video.save();

  return NextResponse.json(
    {
      ok: true,
      comment: {
        id: comment._id.toString(),
        parentCommentId: verifiedParentId,
        isCreatorReply,
        authorName: comment.authorName,
        authorAvatar: comment.authorAvatar || "",
        text: comment.text,
        createdAt: comment.createdAt.toISOString(),
        replies: [],
      },
      commentsCount: totalCount,
    },
    { status: 201 },
  );
}
