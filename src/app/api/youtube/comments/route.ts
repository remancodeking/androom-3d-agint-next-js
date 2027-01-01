import { NextResponse, type NextRequest } from "next/server";
import {
  fetchYouTubeCommentReplies,
  fetchYouTubeVideoComments,
} from "@/lib/youtube";
import { requireYouTubeContext } from "@/lib/youtube-server";

export async function GET(request: NextRequest) {
  const ctx = await requireYouTubeContext(request);
  if (!ctx.ok) return ctx.response;

  const videoId = request.nextUrl.searchParams.get("videoId")?.trim() || "";
  const parentId = request.nextUrl.searchParams.get("parentId")?.trim() || "";
  const pageToken = request.nextUrl.searchParams.get("pageToken")?.trim() || "";

  // Mode A: Load all replies for a specific top-level comment thread
  if (parentId) {
    const res = await fetchYouTubeCommentReplies(
      ctx.accessToken,
      parentId,
      pageToken || undefined,
    );
    return NextResponse.json({
      ok: !res.error,
      platform: "youtube",
      parentId,
      replies: res.replies,
      nextPageToken: res.nextPageToken,
      error: res.error,
    });
  }

  // Mode B: Load comment threads for a video
  if (!videoId) {
    return NextResponse.json({ error: "videoId or parentId is required." }, { status: 400 });
  }

  const res = await fetchYouTubeVideoComments(
    ctx.accessToken,
    videoId,
    pageToken || undefined,
  );

  return NextResponse.json({
    ok: !res.error,
    platform: "youtube",
    videoId,
    comments: res.comments,
    nextPageToken: res.nextPageToken,
    commentsDisabled: res.commentsDisabled,
    scopeMissing: res.scopeMissing,
    hasForceSslScope: Boolean(ctx.account.scope?.includes("youtube.force-ssl")),
    error: res.error,
  });
}
