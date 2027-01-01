/**
 * Explicitly allowed automation scopes for Vidbrix Studio API keys.
 * Destructive scopes (`delete`, `disconnect`) are intentionally omitted and NEVER supported via API keys.
 */
export const API_KEY_SCOPES = [
  "r2:upload",
  "vidbrix:publish",
  "youtube:publish",
  "tiktok:publish",
  "facebook:publish",
  "schedule:manage",
  "analytics:read",
] as const;

/**
 * Includes legacy `cloudinary:upload` solely for backwards compatibility with
 * previously minted keys stored in MongoDB. New keys always use `r2:upload`.
 */
export const ALL_API_KEY_SCOPES = [...API_KEY_SCOPES, "cloudinary:upload"] as const;

export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];
export type StoredApiKeyScope = (typeof ALL_API_KEY_SCOPES)[number];
