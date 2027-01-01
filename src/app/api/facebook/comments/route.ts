import { NextResponse, type NextRequest } from "next/server";
import { getAppUrl } from "@/lib/app-url";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { fetchFacebookVideoComments, getFacebookConfig } from "@/lib/facebook";
import { PlatformAccount } from "@/models";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const videoId = request.nextUrl.searchParams.get("videoId")?.trim() || "";
  const pageIdParam = request.nextUrl.searchParams.get("pageId")?.trim() || "";
  const afterCursor = request.nextUrl.searchParams.get("after")?.trim() || "";

  if (!videoId) {
    return NextResponse.json({ error: "videoId is required." }, { status: 400 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "MongoDB is not configured." }, { status: 503 });
  }

  await connectDB();

  const docs = await PlatformAccount.find({
    userId: session.sub,
    platform: "facebook",
    connected: true,
  })
    .select("+accessToken")
    .sort({ isDefault: -1, updatedAt: -1 });

  const matched = pageIdParam
    ? docs.find((d) => d.channelId === pageIdParam || d._id.toString() === pageIdParam)
    : docs[0];

  if (pageIdParam && !matched) {
    return NextResponse.json(
      { error: "Requested Facebook Page does not belong to your account." },
      { status: 403 },
    );
  }

  const pageToken = matched ? decryptSecret(matched.accessToken || "") : "";

  if (!pageToken) {
    return NextResponse.json(
      { error: "No connected Facebook Page token available to read comments." },
      { status: 401 },
    );
  }

  const result = await fetchFacebookVideoComments(videoId, pageToken, afterCursor || undefined);
  if (result.error) {
    return NextResponse.json(
      {
        ok: false,
        comments: [],
        nextPageToken: null,
        error: result.error,
      },
      { status: 200 },
    );
  }

  return NextResponse.json({
    ok: true,
    platform: "facebook",
    videoId,
    comments: result.comments,
    nextPageToken: result.nextCursor,
    error: null,
  });
}
