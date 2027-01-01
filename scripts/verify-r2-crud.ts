import path from "node:path";
import dotenv from "dotenv";

// Load .env.local first, then .env (same precedence as Next.js)
dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });
dotenv.config({ path: path.resolve(process.cwd(), ".env") });

import { r2Storage, sanitizeObjectKey } from "../src/lib/r2Storage";

async function runSecurityChecks() {
  // 1. Path traversal must be rejected
  let traversalBlocked = false;
  try {
    sanitizeObjectKey("../etc/passwd");
  } catch {
    traversalBlocked = true;
  }
  if (!traversalBlocked) throw new Error("Security check failed: path traversal was not blocked.");

  // 2. Null byte injection must be rejected
  let nullByteBlocked = false;
  try {
    sanitizeObjectKey("androon3d/videos/test\0.mp4");
  } catch {
    nullByteBlocked = true;
  }
  if (!nullByteBlocked) throw new Error("Security check failed: null byte was not blocked.");

  // 3. Disallowed MIME type / executable upload must be rejected
  let badMimeBlocked = false;
  try {
    await r2Storage.upload({
      buffer: Buffer.from("malicious"),
      filename: "payload.exe",
      mimeType: "application/x-msdownload",
      folder: "androon3d/videos/shared",
      resourceType: "video",
    });
  } catch (err) {
    badMimeBlocked = /Unsupported video format/i.test(err instanceof Error ? err.message : "");
  }
  if (!badMimeBlocked) throw new Error("Security check failed: unsupported MIME type was not blocked.");

  // 4. Empty upload must be rejected
  let emptyBlocked = false;
  try {
    await r2Storage.upload({
      buffer: Buffer.alloc(0),
      filename: "empty.mp4",
      mimeType: "video/mp4",
      folder: "androon3d/videos/shared",
      resourceType: "video",
    });
  } catch (err) {
    emptyBlocked = /empty/i.test(err instanceof Error ? err.message : "");
  }
  if (!emptyBlocked) throw new Error("Security check failed: empty file was not blocked.");

  console.log("[PASS] 0. SECURITY VALIDATION (traversal, null-byte, MIME allowlist, empty-file)");
}

async function main() {
  const summary = r2Storage.getConfigSummary();
  console.log("=== Cloudflare R2 CRUD Verification ===");
  console.log("Bucket:", summary.bucketName);
  console.log("Env Status:", {
    R2_ACCOUNT_ID: summary.accountIdConfigured ? "SET" : "MISSING",
    R2_ACCESS_KEY_ID: summary.accessKeyConfigured ? "SET" : "MISSING",
    R2_SECRET_ACCESS_KEY: summary.secretKeyConfigured ? "SET" : "MISSING",
    R2_BUCKET_NAME: summary.bucketName,
    R2_PUBLIC_URL: summary.publicUrlConfigured ? "SET" : "OPTIONAL (private proxy fallback active)",
  });

  await runSecurityChecks();

  if (!summary.configured) {
    console.log("\n[SKIPPED] Live R2 CRUD tests cannot run until R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY are set in .env.local.");
    process.exit(2);
  }

  const testFolder = "androon3d/_r2_healthcheck";
  const initialContent = `r2-crud-test-v1-${Date.now()}`;
  const updatedContent = `r2-crud-test-v2-updated-${Date.now()}`;
  let activeKey = "";

  try {
    // 1. UPLOAD
    const uploaded = await r2Storage.upload({
      buffer: Buffer.from(initialContent, "utf8"),
      filename: "r2-crud-verify.txt",
      mimeType: "text/plain",
      folder: testFolder,
      resourceType: "raw",
      metadata: { stage: "initial", test_run: "true" },
    });
    activeKey = uploaded.key;
    console.log("[PASS] 1. UPLOAD:", { key: uploaded.key, url: uploaded.secureUrl, bytes: uploaded.bytes });

    // 2. READ / HEAD
    const head1 = await r2Storage.head(activeKey);
    if (!head1.exists || head1.contentLength !== Buffer.byteLength(initialContent)) {
      throw new Error("HEAD verification failed after upload.");
    }
    const read1 = await r2Storage.getObjectBuffer(activeKey);
    if (read1.buffer.toString("utf8") !== initialContent) {
      throw new Error("GET content mismatch after upload.");
    }
    console.log("[PASS] 2. READ / HEAD:", {
      exists: head1.exists,
      contentLength: head1.contentLength,
      metadata: head1.metadata,
    });

    // 3. UPDATE / REPLACE (uploads new version & removes old key cleanly)
    const replaced = await r2Storage.update({
      oldKeyOrUrl: activeKey,
      buffer: Buffer.from(updatedContent, "utf8"),
      filename: "r2-crud-verify-v2.txt",
      mimeType: "text/plain",
      folder: testFolder,
      resourceType: "raw",
      metadata: { stage: "updated", test_run: "true" },
    });
    const oldStillExists = (await r2Storage.head(activeKey)).exists;
    activeKey = replaced.key;
    const read2 = await r2Storage.getObjectBuffer(activeKey);
    if (read2.buffer.toString("utf8") !== updatedContent || oldStillExists) {
      throw new Error("UPDATE verification failed (content mismatch or old object not deleted).");
    }
    console.log("[PASS] 3. UPDATE / REPLACE:", {
      newKey: replaced.key,
      oldObjectRemoved: !oldStillExists,
      updatedBytes: replaced.bytes,
      metadata: read2.metadata,
    });

    // 4. METADATA UPDATE
    const metaUpdated = await r2Storage.updateMetadata(activeKey, { yt_status: "uploaded" });
    const headMeta = await r2Storage.head(activeKey);
    if (!metaUpdated || headMeta.metadata.yt_status !== "uploaded") {
      throw new Error("Metadata update verification failed.");
    }
    console.log("[PASS] 4. METADATA UPDATE:", headMeta.metadata);

    // 5. DELETE & CONFIRM REMOVED
    const deleted = await r2Storage.delete(activeKey);
    const headAfterDelete = await r2Storage.head(activeKey);
    if (!deleted || headAfterDelete.exists) {
      throw new Error("DELETE verification failed (object still exists).");
    }
    activeKey = "";
    console.log("[PASS] 5. DELETE & CONFIRM REMOVED:", { deleted: true, existsAfterDelete: false });
    console.log("\nALL R2 CRUD TESTS PASSED!");
  } finally {
    if (activeKey) {
      await r2Storage.delete(activeKey).catch(() => undefined);
    }
  }
}

main().catch((err) => {
  console.error("[FAIL] R2 CRUD test error:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
