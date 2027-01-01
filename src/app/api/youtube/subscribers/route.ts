import { NextResponse, type NextRequest } from "next/server";
import { fetchMyYouTubeSubscribers } from "@/lib/youtube";
import { requireYouTubeContext } from "@/lib/youtube-server";

export async function GET(request: NextRequest) {
  const ctx = await requireYouTubeContext(request);
  if (!ctx.ok) return ctx.response;

  const res = await fetchMyYouTubeSubscribers(ctx.accessToken, 1000);
  return NextResponse.json({
    ok: !res.error,
    channelId: ctx.account._id.toString(),
    channelName: ctx.account.accountName,
    totalSubscribersCount: ctx.account.subscriberCount ?? 0,
    publicSubscribersReturned: res.subscribers.length,
    totalResults: res.totalResults,
    subscribers: res.subscribers,
    note: "YouTube API only returns subscribers with Public subscriptions and does not include individual subscriber countries.",
    error: res.error,
  });
}
