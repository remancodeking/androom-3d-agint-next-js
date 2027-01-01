import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { VideoAsset } from "@/models";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "MongoDB is not configured." }, { status: 503 });
  }

  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as { completed?: boolean };
  await connectDB();

  const asset = await VideoAsset.findById(id);
  if (!asset || !asset.postUploadChecklist) {
    return NextResponse.json({ error: "Checklist item not found." }, { status: 404 });
  }
  const ownerId = asset.userId ? asset.userId.toString() : null;
  const isAuthorized = ownerId ? ownerId === session.sub : session.role === "admin";
  if (!isAuthorized) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  asset.postUploadChecklist.completed = Boolean(body.completed);
  asset.postUploadChecklist.updatedAt = new Date();
  await asset.save();

  return NextResponse.json({ ok: true, id, completed: asset.postUploadChecklist.completed });
}
