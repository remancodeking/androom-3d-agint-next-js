import { NextResponse, type NextRequest } from "next/server";
import { fetchMyYouTubePlaylists } from "@/lib/youtube";
import { parseYouTubeApiError, requireYouTubeContext, YT_API_BASE } from "@/lib/youtube-server";

export async function GET(request: NextRequest) {
  const ctx = await requireYouTubeContext(request);
  if (!ctx.ok) return ctx.response;

  try {
    const playlists = await fetchMyYouTubePlaylists(ctx.accessToken);
    return NextResponse.json({ ok: true, playlists });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Failed to list playlists.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const ctx = await requireYouTubeContext(request);
  if (!ctx.ok) return ctx.response;

  try {
    const body = (await request.json().catch(() => ({}))) as {
      title?: string;
      description?: string;
      privacyStatus?: string;
    };

    const title = String(body.title || "").trim();
    const description = String(body.description || "").trim();
    const rawPriv = String(body.privacyStatus || "public").toLowerCase();
    const privacyStatus =
      rawPriv === "private" || rawPriv === "unlisted" ? rawPriv : "public";

    if (!title) {
      return NextResponse.json({ error: "Playlist title is required." }, { status: 400 });
    }

    const res = await fetch(`${YT_API_BASE}/playlists?part=snippet,status`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ctx.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        snippet: { title, description },
        status: { privacyStatus },
      }),
    });

    if (!res.ok) {
      const errMsg = await parseYouTubeApiError(res, "Failed to create playlist");
      return NextResponse.json({ error: errMsg }, { status: res.status });
    }

    const created = await res.json();
    return NextResponse.json({ ok: true, playlist: created }, { status: 201 });
  } catch (error) {
    console.error("[youtube/playlists/POST] error:", error);
    const msg = error instanceof Error ? error.message : "Failed to create playlist.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
