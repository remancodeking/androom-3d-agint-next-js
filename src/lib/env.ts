import fs from "node:fs";
import path from "node:path";

/**
 * Reads a server environment variable from `process.env`.
 * In local development (`NODE_ENV !== "production"`), if `process.env[key]` is empty
 * (for example, when the user pastes a new key into `.env.local` while `next dev` is already running),
 * falls back to reading the uncommented key directly from `.env.local` so changes take effect immediately.
 */
export function getServerEnv(key: string): string {
  const fromProc = process.env[key]?.trim();
  if (fromProc) return fromProc;

  if (process.env.NODE_ENV !== "production") {
    try {
      const envLocalPath = path.join(process.cwd(), ".env.local");
      if (fs.existsSync(envLocalPath)) {
        const content = fs.readFileSync(envLocalPath, "utf8");
        const match = content.match(new RegExp(`^${key}=(.*)$`, "m"));
        if (match && match[1]) {
          return match[1].trim().replace(/^["']|["']$/g, "");
        }
      }
    } catch {
      // Ignore filesystem errors cleanly
    }
  }

  return "";
}
