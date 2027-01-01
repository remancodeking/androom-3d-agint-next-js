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
  const cfg = getFacebookConfig(getAppUrl(request));

  const docs = await PlatformAccount.find({ platform: "facebook", connected: true })
    .select("+accessToken")
    .sort({ isDefault: -1, updatedAt: -1 });

  const matched =
    docs.find(
      (d) =>
        (pageIdParam && (d.channelId === pageIdParam || d._id.toString() === pageIdParam)),
    ) || docs[0];

  const pageToken =
    (matched ? decryptSecret(matched.accessToken || "") : "") ||
    (cfg.hasDirectPageToken ? cfg.pageAccessToken : "");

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
