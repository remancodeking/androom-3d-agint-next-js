import crypto from "node:crypto";

const ENC_PREFIX = "enc:v1:";

function deriveKey(): Buffer {
  const raw =
    process.env.TOKEN_ENCRYPTION_KEY?.trim() ||
    process.env.JWT_REFRESH_SECRET?.trim() ||
    process.env.JWT_ACCESS_SECRET?.trim() ||
    "dev-fallback-token-encryption-key-set-TOKEN_ENCRYPTION_KEY";
  return crypto.createHash("sha256").update(raw, "utf8").digest();
}

export function isEncryptedSecret(value?: string | null): boolean {
  return Boolean(value && value.startsWith(ENC_PREFIX));
}

/**
 * Encrypts sensitive OAuth access/refresh tokens at rest using AES-256-GCM.
 */
export function encryptSecret(plaintext?: string | null): string {
  if (!plaintext) return "";
  if (plaintext.startsWith(ENC_PREFIX)) return plaintext;

  const key = deriveKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${ENC_PREFIX}${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

/**
 * Decrypts AES-256-GCM tokens. Transparently returns legacy plaintext values so
 * existing connected channels keep working and get encrypted on their next refresh/save.
 */
export function decryptSecret(stored?: string | null): string {
  if (!stored) return "";
  if (!stored.startsWith(ENC_PREFIX)) return stored;

  try {
    const rest = stored.slice(ENC_PREFIX.length);
    const [ivB64, tagB64, dataB64] = rest.split(":");
    if (!ivB64 || !tagB64 || !dataB64) return "";

    const key = deriveKey();
    const iv = Buffer.from(ivB64, "base64");
    const tag = Buffer.from(tagB64, "base64");
    const data = Buffer.from(dataB64, "base64");

    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch (error) {
    console.error("[crypto] Failed to decrypt stored OAuth token:", error);
    return "";
  }
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey, "utf8").digest("hex");
}

export function generatePlaintextApiKey(): { rawKey: string; keyPrefix: string } {
  const random = crypto.randomBytes(24).toString("base64url");
  const rawKey = `agk_live_${random}`;
  return { rawKey, keyPrefix: rawKey.slice(0, 14) };
}

export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}
