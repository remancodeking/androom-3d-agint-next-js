import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { normalizeChannelSettings } from "@/lib/channel-presets";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import {
  PlatformAccount,
  type ChannelLanguageCode,
  type IChannelSettings,
} from "@/models";

const ALLOWED_LANGUAGES = new Set<ChannelLanguageCode>(["en", "ur", "hi", "ar", "es", "other"]);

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
  await connectDB();

  const doc = await PlatformAccount.findOne({ _id: id, userId: session.sub });
  if (!doc) {
    return NextResponse.json({ error: "Channel not found." }, { status: 404 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      language?: ChannelLanguageCode;
      settings?: Partial<IChannelSettings>;
    };

    if (body.language && ALLOWED_LANGUAGES.has(body.language)) {
      doc.language = body.language;
    }

    const merged = normalizeChannelSettings({
      ...(doc.settings ? JSON.parse(JSON.stringify(doc.settings)) : {}),
      ...(body.settings || {}),
    });

    if (body.language && ALLOWED_LANGUAGES.has(body.language)) {
      merged.defaultLanguage = body.language;
    } else if (merged.defaultLanguage && ALLOWED_LANGUAGES.has(merged.defaultLanguage)) {
      doc.language = merged.defaultLanguage;
    }

    doc.settings = merged;
    await doc.save();

    return NextResponse.json({
      ok: true,
      channel: {
        id: doc._id.toString(),
        platform: doc.platform,
        accountName: doc.accountName,
        handle: doc.handle,
        language: doc.language,
        settings: doc.settings,
      },
    });
  } catch (error) {
    console.error("[channels/settings/PATCH] error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to save channel settings." },
      { status: 500 },
    );
  }
}
