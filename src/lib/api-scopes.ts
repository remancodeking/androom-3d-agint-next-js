/**
 * Explicitly allowed automation scopes for Agent App API keys.
 * Destructive scopes (`delete`, `disconnect`) are intentionally omitted and NEVER supported via API keys.
 */
export const API_KEY_SCOPES = [
  "cloudinary:upload",
  "youtube:publish",
  "tiktok:publish",
  "facebook:publish",
  "schedule:manage",
  "analytics:read",
] as const;

export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];
