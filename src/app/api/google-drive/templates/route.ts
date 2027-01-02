import { NextResponse, type NextRequest } from "next/server";
import { getAppUrl } from "@/lib/app-url";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { updateUserDriveAiTemplates } from "@/lib/google-drive";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await updateUserDriveAiTemplates(session.sub, getAppUrl(request));
    return NextResponse.json({
      ok: true,
      updatedFiles: result.updatedFiles,
      message:
        "Updated AgentApp/ai/ templates (gemini_prompt.txt, antigravity_prompt.txt, default_templates.json). Your channel prompt files were not touched.",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update AI templates on Google Drive.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
