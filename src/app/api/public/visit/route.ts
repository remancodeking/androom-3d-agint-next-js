import { NextResponse, type NextRequest } from "next/server";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { buildHashedVisitorId, VISITOR_COOKIE_NAME } from "@/lib/public-platform";
import { CreatorProfile, ProfileVisitor, PublicVideo } from "@/models";

export async function POST(request: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ ok: false }, { status: 200 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      pageType?: "profile" | "video";
      profileHandle?: string;
      videoSlug?: string;
      referrer?: string;
    };

    const pageType = body.pageType === "profile" ? "profile" : "video";
    const rawReferrer = (body.referrer || request.headers.get("referer") || "").trim().slice(0, 240);

    await connectDB();

    const { hashedId, cookieValue, isNewCookie } = buildHashedVisitorId(
      request,
      request.cookies.get(VISITOR_COOKIE_NAME)?.value,
    );

    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    let recorded = false;
    let viewsCount: number | undefined;

    if (pageType === "video" && body.videoSlug) {
      const video = await PublicVideo.findOne({
        slug: body.videoSlug.trim().toLowerCase(),
        status: { $in: ["published", "unlisted"] },
      });

      if (video) {
        const recent = await ProfileVisitor.exists({
          profileId: video.profileId,
          videoId: video._id,
          visitorSessionId: hashedId,
          pageType: "video",
          createdAt: { $gte: oneHourAgo },
        });

        if (!recent) {
          await ProfileVisitor.create({
            profileId: video.profileId,
            videoId: video._id,
            visitorSessionId: hashedId,
            pageType: "video",
            referrer: rawReferrer || "direct",
          });
          video.viewsCount = Number(video.viewsCount || 0) + 1;
          await video.save();
          recorded = true;
        }
        viewsCount = video.viewsCount;
      }
    } else if (pageType === "profile" && body.profileHandle) {
      const handle = body.profileHandle.trim().replace(/^@+/, "").toLowerCase();
      const profile = await CreatorProfile.findOne({ handle }).select("_id").lean();

      if (profile) {
        const recent = await ProfileVisitor.exists({
          profileId: profile._id,
          videoId: null,
          visitorSessionId: hashedId,
          pageType: "profile",
          createdAt: { $gte: oneHourAgo },
        });

        if (!recent) {
          await ProfileVisitor.create({
            profileId: profile._id,
            videoId: null,
            visitorSessionId: hashedId,
            pageType: "profile",
            referrer: rawReferrer || "direct",
          });
          recorded = true;
        }
      }
    }

    const res = NextResponse.json({ ok: true, recorded, viewsCount });
    if (isNewCookie) {
      res.cookies.set(VISITOR_COOKIE_NAME, cookieValue, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * 90,
      });
    }
    return res;
  } catch (err) {
    console.error("[public/visit] error:", err);
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
