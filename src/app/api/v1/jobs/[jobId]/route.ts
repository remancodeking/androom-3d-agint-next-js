import { NextResponse, type NextRequest } from "next/server";
import { extractBearerApiKey } from "@/lib/api-auth";
import { hashApiKey } from "@/lib/crypto";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { ApiKey, UploadJob } from "@/models";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ jobId: string }> },
) {
  const rawKey = extractBearerApiKey(request);
  if (!rawKey) {
    return NextResponse.json(
      { error: "Missing API key. Pass Authorization: Bearer <API_KEY>." },
      { status: 401 },
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "MongoDB is not configured." }, { status: 503 });
  }

  await connectDB();

  const apiKey = await ApiKey.findOne({ keyHash: hashApiKey(rawKey) });
  if (!apiKey || apiKey.revokedAt || apiKey.expiresAt.getTime() <= Date.now()) {
    return NextResponse.json({ error: "Invalid, expired, or revoked API key." }, { status: 401 });
  }

  const { jobId } = await context.params;
  const job = await UploadJob.findOne({ jobId }).populate("videoId").lean();
  if (!job) {
    return NextResponse.json({ error: "Job not found." }, { status: 404 });
  }

  // Enforce strict channel ownership isolation
  if (job.channelId && job.channelId.toString() !== apiKey.channelId.toString()) {
    return NextResponse.json(
      { error: "Job belongs to a different channel than this API key." },
      { status: 403 },
    );
  }

  return NextResponse.json({
    ok: true,
    job_id: job.jobId,
    status: job.status,
    platform: job.platform,
    channel_id: job.channelId ? job.channelId.toString() : null,
    asset_id: job.videoId ? (job.videoId as unknown as { _id: { toString(): string } })._id?.toString() : null,
    dry_run: Boolean(job.dryRun),
    attempts: job.attempts,
    max_attempts: job.maxAttempts,
    scheduled_for: job.scheduledFor ? new Date(job.scheduledFor).toISOString() : null,
    external_post_id: job.externalPostId || null,
    external_url: job.externalUrl || null,
    warnings: job.warnings || [],
    error: job.errorMessage || null,
    meta: job.resultMeta || {},
    created_at: new Date(job.createdAt).toISOString(),
    updated_at: new Date(job.updatedAt).toISOString(),
  });
}
