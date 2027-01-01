import { NextResponse } from "next/server";
import { connectDB, getDatabaseName, isDatabaseConfigured } from "@/lib/db";
import { getR2ConfigSummary, isR2Configured } from "@/lib/r2Storage";

export async function GET() {
  const dbConfigured = isDatabaseConfigured();
  let dbConnected = false;
  let dbName: string | null = null;

  if (dbConfigured) {
    try {
      dbName = getDatabaseName();
      await connectDB();
      dbConnected = true;
    } catch {
      dbConnected = false;
    }
  }

  return NextResponse.json({
    ok: true,
    timestamp: new Date().toISOString(),
    services: {
      mongodb: {
        configured: dbConfigured,
        connected: dbConnected,
        database: dbName,
      },
      jwt: {
        configured: Boolean(
          process.env.JWT_ACCESS_SECRET?.trim() && process.env.JWT_REFRESH_SECRET?.trim(),
        ),
      },
      cloudinary: {
        configured: isR2Configured(),
      },
      r2: {
        configured: isR2Configured(),
        bucket: getR2ConfigSummary().bucketName,
      },
      youtube: {
        configured: Boolean(
          process.env.YOUTUBE_CLIENT_ID?.trim() && process.env.YOUTUBE_CLIENT_SECRET?.trim(),
        ),
      },
      tiktok: {
        configured: Boolean(
          process.env.TIKTOK_CLIENT_KEY?.trim() && process.env.TIKTOK_CLIENT_SECRET?.trim(),
        ),
      },
      facebook: {
        configured: Boolean(
          process.env.FACEBOOK_APP_ID?.trim() && process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim(),
        ),
      },
    },
  });
}
