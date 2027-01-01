"use client";

import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Globe,
  KeyRound,
  Loader2,
  PlaySquare,
  Plus,
  RefreshCw,
  Share2,
  ShieldAlert,
  Terminal,
  Trash2,
  Tv2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useChannelContext } from "@/components/channels/ChannelContext";
import { OtpConfirmModal } from "@/components/security/OtpConfirmModal";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
} from "@/components/ui";
import { SITE_CONFIG } from "@/config/siteConfig";
import { API_KEY_SCOPES, type ApiKeyScope, type StoredApiKeyScope } from "@/lib/api-scopes";
import { copyToClipboard, formatShortDate } from "@/lib/utils";

const SCOPE_LABELS: Record<ApiKeyScope, { label: string; desc: string }> = {
  "r2:upload": {
    label: "r2:upload",
    desc: "Upload rendered MP4s & thumbnails to Cloudflare R2 storage",
  },
  "vidbrix:publish": {
    label: "vidbrix:publish",
    desc: `Upload & publish ${SITE_CONFIG.name} Public Videos/Shorts with HTML articles`,
  },
  "youtube:publish": { label: "youtube:publish", desc: "Publish videos/Shorts to bound YouTube channel" },
  "tiktok:publish": { label: "tiktok:publish", desc: "Publish/draft videos to bound TikTok channel" },
  "facebook:publish": { label: "facebook:publish", desc: "Publish Reels/Videos to bound Facebook Page" },
  "schedule:manage": { label: "schedule:manage", desc: "Queue posts via next_slot or custom schedule" },
  "analytics:read": { label: "analytics:read", desc: "Read views, thumbnails, status & live URLs" },
};

interface VidbrixChannelSummary {
  id: string;
  handle: string;
  displayName: string;
  r2Folder?: string;
}

interface ApiKeyListItem {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: StoredApiKeyScope[];
  status: "active" | "expired" | "revoked";
  channel: {
    id: string;
    accountName: string;
    handle: string;
    platform: string;
    language: string;
  } | null;
  expiresAt: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

interface RevealedKeyState {
  plaintextKey: string;
  keyName: string;
  channelName: string;
  scopes: string[];
}

export function ApiAccessPanel({
  isAdmin = false,
  r2BucketName = "androom-3d",
}: {
  isAdmin?: boolean;
  r2BucketName?: string;
}) {
  const { channels } = useChannelContext();

  const [keys, setKeys] = useState<ApiKeyListItem[]>([]);
  const [vidbrixChannels, setVidbrixChannels] = useState<VidbrixChannelSummary[]>([]);
  const [appUrl, setAppUrl] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);

  // Create form state
  const [name, setName] = useState("");
  const [channelId, setChannelId] = useState("");
  const [expiryPreset, setExpiryPreset] = useState<"7d" | "30d" | "90d" | "custom">("30d");
  const [customExpiresAt, setCustomExpiresAt] = useState("");
  const [scopes, setScopes] = useState<ApiKeyScope[]>([
    "r2:upload",
    "vidbrix:publish",
    "youtube:publish",
    "schedule:manage",
    "analytics:read",
  ]);
  const [error, setError] = useState<string | null>(null);
  const [otpOpen, setOtpOpen] = useState(false);

  // One-time plaintext reveal (lives ONLY in client memory until dismissed or page reloaded)
  const [revealedKey, setRevealedKey] = useState<RevealedKeyState | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!channelId && channels[0]?.id) {
      setChannelId(channels[0].id);
    }
  }, [channels, channelId]);

  const loadKeys = useCallback(async () => {
    setLoading(true);
    try {
      const [keysRes, chRes] = await Promise.all([
        fetch("/api/settings/api-keys", { cache: "no-store" }),
        fetch("/api/studio/channels", { cache: "no-store" }),
      ]);
      if (keysRes.ok) {
        const json = (await keysRes.json()) as { keys?: ApiKeyListItem[]; appUrl?: string };
        setKeys(json.keys || []);
        if (json.appUrl) setAppUrl(json.appUrl);
      }
      if (chRes.ok) {
        const chJson = (await chRes.json()) as { channels?: VidbrixChannelSummary[] };
        setVidbrixChannels(chJson.channels || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadKeys();
  }, [loadKeys]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2800);
  };

  const toggleScope = (scope: ApiKeyScope) => {
    setScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope],
    );
  };

  const handleRequestCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Enter a descriptive name (e.g., Antigravity Vidbrix Publisher).");
      return;
    }
    if (!channelId) {
      setError("Select a connected channel to bind this API key.");
      return;
    }
    if (scopes.length === 0) {
      setError("Select at least one permission scope.");
      return;
    }
    if (expiryPreset === "custom" && !customExpiresAt) {
      setError("Pick a custom expiry date.");
      return;
    }
    setOtpOpen(true);
  };

  const handleCreateWithOtp = async (otpProof: string) => {
    setError(null);
    const res = await fetch("/api/settings/api-keys", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-otp-proof": otpProof,
      },
      body: JSON.stringify({
        name: name.trim(),
        channelId,
        scopes,
        expiryPreset,
        customExpiresAt: expiryPreset === "custom" ? customExpiresAt : undefined,
      }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      plaintextKey?: string;
      key?: { name?: string; channelName?: string; scopes?: string[] };
      error?: string;
    };

    if (!res.ok || !json.plaintextKey) {
      setError(json.error || "Failed to create API key.");
      return;
    }

    setRevealedKey({
      plaintextKey: json.plaintextKey,
      keyName: json.key?.name || name.trim(),
      channelName: json.key?.channelName || "",
      scopes: json.key?.scopes || scopes,
    });
    setName("");
    showToast("API key created and injected into the Integration Prompt below.");
    await loadKeys();
  };

  const handleRegenerate = async (id: string) => {
    setError(null);
    setRegeneratingId(id);
    try {
      const res = await fetch(`/api/settings/api-keys/${encodeURIComponent(id)}/regenerate`, {
        method: "POST",
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        plaintextKey?: string;
        key?: { name?: string; channelName?: string; scopes?: string[] };
        error?: string;
      };
      if (!res.ok || !json.plaintextKey) {
        setError(json.error || "Failed to regenerate API key.");
        return;
      }
      setRevealedKey({
        plaintextKey: json.plaintextKey,
        keyName: json.key?.name || "Regenerated Key",
        channelName: json.key?.channelName || "",
        scopes: json.key?.scopes || [],
      });
      showToast("API key regenerated! Copy it now — old key is invalidated.");
      await loadKeys();
    } finally {
      setRegeneratingId(null);
    }
  };

  const handleRevoke = async (id: string) => {
    setRevokingId(id);
    try {
      const res = await fetch(`/api/settings/api-keys/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        showToast("API key revoked immediately.");
        await loadKeys();
      }
    } finally {
      setRevokingId(null);
    }
  };

  const copyText = async (label: string, text: string, toastText?: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedField(label);
      if (toastText) showToast(toastText);
      setTimeout(() => setCopiedField(null), 2000);
    } else {
      setError("Could not access clipboard automatically—please select and copy manually.");
    }
  };

  const effectiveBaseUrl = appUrl || SITE_CONFIG.siteUrl;
  const injectedApiKey = revealedKey?.plaintextKey || "YOUR_API_KEY";

  const fullIntegrationPrompt = useMemo(() => {
    const vbLines =
      vidbrixChannels.length > 0
        ? vidbrixChannels
            .map(
              (vc) =>
                `  - ${vc.displayName} (@${vc.handle}) | vidbrix_channel_id="${vc.id}" | R2 folder: channels/${vc.r2Folder || vc.handle}/`,
            )
            .join("\n")
        : `  - (Create or check your Vidbrix channel in Dashboard -> Public Video)`;

    const socialLines =
      channels.length > 0
        ? channels
            .map((c) => {
              const field =
                c.platform === "facebook"
                  ? "facebook_page_id"
                  : c.platform === "tiktok"
                    ? "tiktok_account_id"
                    : "youtube_channel_id";
              return `  - [${c.platform.toUpperCase()}] ${c.accountName} (${c.language.toUpperCase()}) | ${field}="${c.channelId || c.id}" | studio_id="${c.id}"`;
            })
            .join("\n")
        : "  - (No social channels connected under this account yet)";

    return `# ${SITE_CONFIG.name} (${SITE_CONFIG.domain}) — Official API Integration Prompt & Rules

## 1. Base URL & Authentication
- Base API URL: ${effectiveBaseUrl}/api
- Auth Header:  Authorization: Bearer ${injectedApiKey}
  (Alternative: x-api-key: ${injectedApiKey})
- Storage:      Cloudflare R2 (bucket: ${r2BucketName})

## 2. Your Owned Destinations (Strictly Isolated to Your Account)
### ${SITE_CONFIG.name} Public Channels:
${vbLines}

### Connected Social Destinations:
${socialLines}

## 3. Available API Endpoints
1. Upload Video/Thumbnail to Cloudflare R2 Media Library (scope: r2:upload)
   POST ${effectiveBaseUrl}/api/v1/upload
   - multipart/form-data: file (MP4/MOV/WebM), thumbnail (optional JPG/PNG), title, description, tags, folder, language, idempotency_key
   - Returns: { ok, job_id, asset_id, r2_url, r2_key, thumbnail_url, duration_sec, aspect_ratio }

2. Publish / Update / List ${SITE_CONFIG.name} Public Videos & Shorts + HTML Article (scope: vidbrix:publish)
   POST  ${effectiveBaseUrl}/api/v1/public-videos
   PATCH ${effectiveBaseUrl}/api/v1/public-videos
   GET   ${effectiveBaseUrl}/api/v1/public-videos
   - POST accepts multipart/form-data (file + optional thumbnail) OR application/json (r2_video_key or asset_id)
   - Required JSON/Form fields when status="published":
     {
       "vidbrix_handle": "${vidbrixChannels[0]?.handle || "your-handle"}",
       "title": "Video Title",
       "video_type": "video" | "short",
       "aspect_ratio": "16:9" | "9:16",
       "status": "published" | "draft" | "unlisted",
       "r2_video_key": "channels/<handle>/videos/<file>.mp4",   // or upload multipart file
       "r2_thumbnail_key": "channels/<handle>/thumbnails/<thumb>.jpg", // optional (auto-attached from Media Library if matched)
       "article_html": "<h2>Heading</h2><p>Full companion HTML article...</p>"
     }
   - PATCH updates an existing owned video by { "id" | "slug", "title", "article_html", "r2_thumbnail_key", "status" }
   - Response (201/200): { ok: true, video: { id, slug, title, video_type, status, sitemap_status, r2_video_key, stream_url, thumbnail_url, watch_url } }

3. Publish to YouTube / Facebook / TikTok (scope: youtube:publish | facebook:publish | tiktok:publish)
   POST ${effectiveBaseUrl}/api/v1/publish
   - JSON: { platform, youtube_channel_id | facebook_page_id | tiktok_account_id, target_id, asset_id, title, description, is_short, schedule_mode: "next_slot" | "immediate" }

4. Jobs, Channels & Analytics (scope: analytics:read)
   GET ${effectiveBaseUrl}/api/v1/jobs/:job_id
   GET ${effectiveBaseUrl}/api/v1/channels
   GET ${effectiveBaseUrl}/api/v1/analytics?youtube_channel_id=<ID> (or facebook_page_id=<ID>)

5. Public Streaming & Sitemap
   GET ${effectiveBaseUrl}/api/public/media?key=<R2_KEY> (HTTP 206 Range streaming)
   GET ${effectiveBaseUrl}/sitemap.xml (Admin-approved public videos only)

## 4. Strict Rules & Security Constraints
- Companion HTML Article REQUIRED on Publish: Publishing a public video with status="published" requires non-empty \`article_html\` (otherwise returns HTTP 400).
- Allowed HTML Tags (Server-Side XSS Sanitized via sanitize-html):
  p, h1-h6, strong, b, em, i, u, s, ul, ol, li, blockquote, code, pre, a (http/https/mailto), img (http/https or /api/public/media), br, hr, figure, figcaption, span, div, table, thead, tbody, tr, th, td.
- Blocked HTML: <script>, <iframe>, <style>, inline event handlers (onerror/onclick/onload), and javascript: URLs are automatically stripped.
- Per-Channel Cloudflare R2 Folder Structure:
  - Videos:         channels/{channel_folder}/videos/{filename}
  - Shorts:         channels/{channel_folder}/shorts/{filename}
  - Thumbnails:     channels/{channel_folder}/thumbnails/{filename}
  - Article Images: channels/{channel_folder}/articles/images/{filename}
- File Limits: Videos MP4/MOV/WebM (keep direct HTTP uploads under 100 MB behind Cloudflare proxy; max 500 MB in R2). Images JPG/PNG/WebP/GIF up to 10 MB.
- Strict Multi-Tenant Isolation: Keys can ONLY access channels, videos, and R2 media owned by this user account. Delete/disconnect operations are never permitted via API keys.
- Error Codes: 400 (validation/missing article), 401 (invalid/revoked/expired key), 403 (insufficient scope or channel mismatch), 404 (not found), 413 (payload > 100 MB proxy cap), 429 (rate limit), 503 (storage/DB unavailable).`;
  }, [effectiveBaseUrl, injectedApiKey, r2BucketName, vidbrixChannels, channels]);

  return (
    <div className="space-y-6">
      {toastMsg ? (
        <div className="fixed right-4 bottom-4 z-50 flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 shadow-lg dark:border-emerald-500/40 dark:bg-emerald-950 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          <span>{toastMsg}</span>
        </div>
      ) : null}

      {/* =====================================================================
          BOX 1: DEDICATED API KEY MANAGEMENT
      ====================================================================== */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-zinc-500" />
            <CardTitle>Box 1 — API Key Management</CardTitle>
          </div>
          <CardDescription>
            Create, copy (one-time), regenerate, or revoke scoped API keys. Keys are hashed with
            SHA-256 at rest and strictly isolated to your own account &amp; channels.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* One-Time Plaintext Key Reveal Banner */}
          {revealedKey ? (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-4 dark:border-emerald-500/40 dark:bg-emerald-500/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <p className="text-xs font-semibold text-emerald-950 dark:text-emerald-200">
                    New API Key Ready: {revealedKey.keyName}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() =>
                      void copyText("revealed-key", revealedKey.plaintextKey, "API key copied!")
                    }
                  >
                    {copiedField === "revealed-key" ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedField === "revealed-key" ? "Copied" : "Copy API Key"}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setRevealedKey(null)}
                  >
                    Dismiss
                  </Button>
                </div>
              </div>
              <p className="mt-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                Copy your API key now — for security, it will not be shown again after you dismiss
                or reload this page. It has also been injected into Box 2 (Integration Prompt) below.
              </p>
              <pre className="mt-2.5 overflow-x-auto rounded-lg border border-zinc-200 bg-zinc-950 px-3.5 py-2.5 font-mono text-xs text-emerald-400 dark:border-zinc-800">
                {revealedKey.plaintextKey}
              </pre>
            </div>
          ) : null}

          {/* Create New Key Form */}
          <form
            onSubmit={handleRequestCreate}
            className="space-y-4 rounded-xl border border-zinc-200 bg-zinc-50/60 p-4 dark:border-zinc-800 dark:bg-zinc-950/50"
          >
            {error ? (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Key Name
                </label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Vidbrix AI Publisher"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Bind to Channel
                </label>
                <select
                  value={channelId}
                  onChange={(e) => setChannelId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-900 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  {channels.length === 0 ? (
                    <option value="">No connected channels yet</option>
                  ) : (
                    channels.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.accountName} ({ch.platform.toUpperCase()} · {ch.language.toUpperCase()})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Expiration
                </label>
                <select
                  value={expiryPreset}
                  onChange={(e) =>
                    setExpiryPreset(e.target.value as "7d" | "30d" | "90d" | "custom")
                  }
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-900 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  <option value="7d">Expires in 7 days</option>
                  <option value="30d">Expires in 30 days</option>
                  <option value="90d">Expires in 90 days</option>
                  <option value="custom">Custom expiry date...</option>
                </select>
              </div>
            </div>

            {expiryPreset === "custom" ? (
              <div className="max-w-xs space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Custom Expiry Date &amp; Time
                </label>
                <Input
                  type="datetime-local"
                  value={customExpiresAt}
                  onChange={(e) => setCustomExpiresAt(e.target.value)}
                />
              </div>
            ) : null}

            <div className="space-y-2">
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Scoped Permissions
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {API_KEY_SCOPES.map((scope) => {
                  const checked = scopes.includes(scope);
                  return (
                    <label
                      key={scope}
                      className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-xs transition-colors cursor-pointer ${
                        checked
                          ? "border-zinc-900 bg-white dark:border-zinc-300 dark:bg-zinc-900"
                          : "border-zinc-200 bg-white/60 dark:border-zinc-800 dark:bg-zinc-950"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleScope(scope)}
                        className="mt-0.5 h-3.5 w-3.5 accent-zinc-900 dark:accent-zinc-100"
                      />
                      <div>
                        <p className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                          {SCOPE_LABELS[scope].label}
                        </p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {SCOPE_LABELS[scope].desc}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-3 border-t border-zinc-200/80 pt-3 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800">
              <p className="inline-flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
                <span>Delete protection active: API keys can never delete videos or disconnect channels.</span>
              </p>
              <Button type="submit" size="sm" disabled={channels.length === 0}>
                <Plus className="h-4 w-4" />
                <span>Create API Key (OTP Verified)</span>
              </Button>
            </div>
          </form>

          {/* Issued API Keys List */}
          <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800">
            <div className="border-b border-zinc-100 bg-zinc-50 px-4 py-2.5 text-xs font-semibold text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-300">
              Issued API Keys ({keys.length})
            </div>
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-zinc-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading API keys...</span>
              </div>
            ) : keys.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<KeyRound className="h-5 w-5" />}
                  title="No automation API keys yet"
                  description="Create your first scoped API key above."
                />
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                {keys.map((k) => (
                  <div
                    key={k.id}
                    className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                          {k.name}
                        </p>
                        <code className="rounded bg-zinc-100 px-1.5 py-0.5 text-[11px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                          {k.keyPrefix}••••••••
                        </code>
                        <Badge
                          variant={
                            k.status === "active"
                              ? "success"
                              : k.status === "expired"
                                ? "warning"
                                : "danger"
                          }
                          className="capitalize"
                        >
                          {k.status}
                        </Badge>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                        <span>Created {formatShortDate(k.createdAt)}</span>
                        <span>·</span>
                        <span>
                          Last used {k.lastUsedAt ? formatShortDate(k.lastUsedAt) : "Never"}
                        </span>
                        <span>·</span>
                        <span>Expires {formatShortDate(k.expiresAt)}</span>
                        {k.channel ? (
                          <>
                            <span>·</span>
                            <span>
                              Bound to <strong>{k.channel.accountName}</strong> ({k.channel.platform})
                            </span>
                          </>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {k.scopes.map((s) => (
                          <code
                            key={s}
                            className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[10px] text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400"
                          >
                            {s === "cloudinary:upload" ? "r2:upload (legacy)" : s}
                          </code>
                        ))}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={regeneratingId === k.id}
                        onClick={() => void handleRegenerate(k.id)}
                        title="Generate a fresh secret for this key (invalidates the old secret immediately)"
                      >
                        {regeneratingId === k.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5" />
                        )}
                        <span>Regenerate</span>
                      </Button>

                      {k.status === "active" ? (
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          disabled={revokingId === k.id}
                          onClick={() => void handleRevoke(k.id)}
                        >
                          {revokingId === k.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                          <span>Revoke</span>
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* =====================================================================
          BOX 2: DETAILED INTEGRATION PROMPT (ONE-CLICK COPY + LIVE KEY INJECTION)
      ====================================================================== */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-zinc-500" />
                <CardTitle>Box 2 — Detailed AI &amp; Automation Integration Prompt</CardTitle>
              </div>
              <CardDescription>
                Complete reference with base URL, endpoints, payload schemas, HTML article/XSS rules,
                and per-channel R2 folder paths.{" "}
                {revealedKey ? (
                  <strong className="text-emerald-600 dark:text-emerald-400">
                    Your newly created API key is embedded below!
                  </strong>
                ) : (
                  <span>
                    Uses <code>YOUR_API_KEY</code> placeholder — create or regenerate a key above to
                    auto-embed a live key.
                  </span>
                )}
              </CardDescription>
            </div>

            <Button
              type="button"
              size="sm"
              className="shrink-0"
              onClick={() =>
                void copyText("full-prompt", fullIntegrationPrompt, "Prompt copied!")
              }
            >
              {copiedField === "full-prompt" ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedField === "full-prompt" ? "Prompt Copied!" : "Copy Full Prompt"}</span>
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap rounded-xl border border-zinc-200 bg-zinc-950 p-4 font-mono text-[11px] leading-relaxed text-zinc-200 dark:border-zinc-800">
            {fullIntegrationPrompt}
          </pre>
          {isAdmin ? (
            <p className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400">
              Admin note: Google Search Console &amp; Sitemap Approval endpoints (`/api/admin/search-console/*`, `/api/admin/sitemap-approvals`) require an authenticated Admin session cookie and are never accessible via automation API keys.
            </p>
          ) : null}
        </CardContent>
      </Card>

      {/* Connected Accounts & Destination IDs Quick Copy Directory */}
      <Card>
        <CardHeader>
          <CardTitle>Your Connected Destination IDs</CardTitle>
          <CardDescription>
            Strictly isolated to your account. Click Copy ID next to any channel or page.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {vidbrixChannels.length > 0 ? (
            <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/60">
              <div className="mb-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-emerald-500" />
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    {SITE_CONFIG.name} Public Channels (Cloudflare R2)
                  </span>
                </div>
                <Badge variant="neutral">{vidbrixChannels.length}</Badge>
              </div>
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {vidbrixChannels.map((vc) => {
                  const copyKey = `vb-${vc.id}`;
                  const isCopied = copiedField === copyKey;
                  return (
                    <div
                      key={vc.id}
                      className="flex items-center justify-between gap-2 rounded-md border border-zinc-200 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-900/70"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          {vc.displayName}{" "}
                          <span className="font-normal text-zinc-500">@{vc.handle}</span>
                        </p>
                        <code className="mt-0.5 block truncate text-[10px] text-zinc-500 dark:text-zinc-400">
                          {vc.id} · channels/{vc.r2Folder || vc.handle}/
                        </code>
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="shrink-0"
                        onClick={() => void copyText(copyKey, vc.id, "Channel ID copied!")}
                      >
                        {isCopied ? (
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{isCopied ? "Copied!" : "Copy ID"}</span>
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {(
              [
                {
                  platform: "youtube" as const,
                  heading: "YouTube Channels",
                  icon: <Tv2 className="h-4 w-4 text-red-500" />,
                  empty: "No YouTube channels connected",
                },
                {
                  platform: "facebook" as const,
                  heading: "Facebook Pages",
                  icon: <Share2 className="h-4 w-4 text-blue-500" />,
                  empty: "No Facebook Pages connected",
                },
                {
                  platform: "tiktok" as const,
                  heading: "TikTok Accounts",
                  icon: <PlaySquare className="h-4 w-4 text-zinc-900 dark:text-zinc-100" />,
                  empty: "No TikTok accounts connected",
                },
              ] as const
            ).map((group) => {
              const items = channels.filter((c) => c.platform === group.platform);
              return (
                <div
                  key={group.platform}
                  className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/60"
                >
                  <div className="mb-2.5 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {group.icon}
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {group.heading}
                      </span>
                    </div>
                    <Badge variant="neutral">{items.length}</Badge>
                  </div>
                  {items.length === 0 ? (
                    <p className="py-3 text-[11px] text-zinc-500 dark:text-zinc-400">
                      {group.empty}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {items.map((acc) => {
                        const displayId = acc.channelId || acc.id;
                        const copyKey = `dest-${acc.id}`;
                        const isCopied = copiedField === copyKey;
                        return (
                          <div
                            key={acc.id}
                            className="flex items-center justify-between gap-2 rounded-md border border-zinc-200 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-900/70"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                {acc.accountName}
                              </p>
                              <code className="mt-0.5 block truncate text-[10px] text-zinc-500 dark:text-zinc-400">
                                {displayId}
                              </code>
                            </div>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              className="shrink-0"
                              onClick={() => void copyText(copyKey, displayId, "ID copied!")}
                            >
                              {isCopied ? (
                                <Check className="h-3.5 w-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                              <span>{isCopied ? "Copied!" : "Copy ID"}</span>
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <OtpConfirmModal
        open={otpOpen}
        onClose={() => setOtpOpen(false)}
        action="create_api_key"
        targetId="api_key"
        title="Verify 6-Digit OTP to Mint API Key"
        description={`Confirm creating scoped API key "${name}" via Email OTP.`}
        confirmLabel="Verify & Create Key"
        danger={false}
        onVerified={handleCreateWithOtp}
      />
    </div>
  );
}
