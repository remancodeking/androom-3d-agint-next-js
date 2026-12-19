import { NextResponse, type NextRequest } from "next/server";
import { parseYouTubeApiError, requireYouTubeContext, YT_API_BASE } from "@/lib/youtube-server";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ playlistId: string }> },
) {
  const ctx = await requireYouTubeContext(request);
  if (!ctx.ok) return ctx.response;

  const { playlistId } = await context.params;
  if (!playlistId) {
    return NextResponse.json({ error: "Missing playlistId." }, { status: 400 });
  }

  try {
    const res = await fetch(
      `${YT_API_BASE}/playlistItems?part=snippet,contentDetails&playlistId=${encodeURIComponent(
        playlistId,
      )}&maxResults=50`,
      {
        headers: { Authorization: `Bearer ${ctx.accessToken}` },
        cache: "no-store",
      },
    );

    if (!res.ok) {
      if (res.status === 404) {
        return NextResponse.json({ ok: true, items: [] });
      }
      const errMsg = await parseYouTubeApiError(res, "Failed to load playlist items");
      return NextResponse.json({ error: errMsg }, { status: res.status });
    }

    const json = (await res.json()) as {
      items?: Array<{
        id: string;
        snippet?: {
          title?: string;
          position?: number;
          resourceId?: { videoId?: string };
          thumbnails?: { medium?: { url?: string }; default?: { url?: string } };
        };
        contentDetails?: { videoId?: string };
      }>;
    };

    const items = (json.items || []).map((item) => ({
      playlistItemId: item.id,
      videoId: item.contentDetails?.videoId || item.snippet?.resourceId?.videoId || "",
      title: item.snippet?.title || "Untitled",
      position: item.snippet?.position ?? 0,
      thumbnailUrl:
        item.snippet?.thumbnails?.medium?.url || item.snippet?.thumbnails?.default?.url || "",
    }));

    return NextResponse.json({ ok: true, items });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Failed to load playlist items.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ playlistId: string }> },
) {
  const ctx = await requireYouTubeContext(request);
  if (!ctx.ok) return ctx.response;

  const { playlistId } = await context.params;
  if (!playlistId) {
    return NextResponse.json({ error: "Missing playlistId." }, { status: 400 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as { videoId?: string };
    const videoId = String(body.videoId || "").trim();
    if (!videoId) {
      return NextResponse.json({ error: "videoId is required." }, { status: 400 });
    }

    const res = await fetch(`${YT_API_BASE}/playlistItems?part=snippet`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ctx.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        snippet: {
          playlistId,
          resourceId: {
            kind: "youtube#video",
            videoId,
          },
        },
      }),
    });

    if (!res.ok) {
      const errMsg = await parseYouTubeApiError(res, "Failed to add video to playlist");
      return NextResponse.json({ error: errMsg }, { status: res.status });
    }

    const created = await res.json();
    return NextResponse.json({ ok: true, item: created }, { status: 201 });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Failed to add video to playlist.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ playlistId: string }> },
) {
  const ctx = await requireYouTubeContext(request);
  if (!ctx.ok) return ctx.response;

  const { playlistId } = await context.params;
  if (!playlistId) {
    return NextResponse.json({ error: "Missing playlistId." }, { status: 400 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      playlistItemId?: string;
    };
    const playlistItemId =
      body.playlistItemId?.trim() || request.nextUrl.searchParams.get("playlistItemId")?.trim() || "";

    if (!playlistItemId) {
      return NextResponse.json({ error: "playlistItemId is required." }, { status: 400 });
    }

    const res = await fetch(
      `${YT_API_BASE}/playlistItems?id=${encodeURIComponent(playlistItemId)}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${ctx.accessToken}` },
      },
    );

    if (!res.ok) {
      const errMsg = await parseYouTubeApiError(res, "Failed to remove video from playlist");
      return NextResponse.json({ error: errMsg }, { status: res.status });
    }

    return NextResponse.json({ ok: true, removedPlaylistItemId: playlistItemId });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Failed to remove video from playlist.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
