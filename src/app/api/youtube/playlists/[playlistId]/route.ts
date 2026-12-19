import { NextResponse, type NextRequest } from "next/server";
import { parseYouTubeApiError, requireYouTubeContext, YT_API_BASE } from "@/lib/youtube-server";

export async function PATCH(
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
      title?: string;
      description?: string;
      privacyStatus?: string;
    };

    const title = String(body.title || "").trim();
    const description = String(body.description ?? "");
    const rawPriv = String(body.privacyStatus || "public").toLowerCase();
    const privacyStatus =
      rawPriv === "private" || rawPriv === "unlisted" ? rawPriv : "public";

    if (!title) {
      return NextResponse.json({ error: "Playlist title is required." }, { status: 400 });
    }

    const res = await fetch(`${YT_API_BASE}/playlists?part=snippet,status`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${ctx.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        id: playlistId,
        snippet: { title, description },
        status: { privacyStatus },
      }),
    });

    if (!res.ok) {
      const errMsg = await parseYouTubeApiError(res, "Failed to update playlist");
      return NextResponse.json({ error: errMsg }, { status: res.status });
    }

    const updated = await res.json();
    return NextResponse.json({ ok: true, playlist: updated });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Failed to update playlist.";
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
    const res = await fetch(
      `${YT_API_BASE}/playlists?id=${encodeURIComponent(playlistId)}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${ctx.accessToken}` },
      },
    );

    if (!res.ok) {
      const errMsg = await parseYouTubeApiError(res, "Failed to delete playlist");
      return NextResponse.json({ error: errMsg }, { status: res.status });
    }

    return NextResponse.json({ ok: true, deletedPlaylistId: playlistId });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Failed to delete playlist.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
