"use client";

import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Globe,
  KeyRound,
  Loader2,
  PlaySquare,
  Plus,
  Share2,
  ShieldAlert,
  Terminal,
  Trash2,
  Tv2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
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
import { copyToClipboard, formatShortDate } from "@/lib/utils";
import { API_KEY_SCOPES, type ApiKeyScope, type StoredApiKeyScope } from "@/lib/api-scopes";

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

interface CreatedBundle {
  plaintextKey: string;
  channelName: string;
  integration: {
    baseUrl: string;
    envSnippet: string;
    routes: string[];
    aiPrompt: string;
  };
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

  // One-time reveal state
  const [createdBundle, setCreatedBundle] = useState<CreatedBundle | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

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

  const toggleScope = (scope: ApiKeyScope) => {
    setScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope],
    );
  };

  const handleRequestCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Enter a descriptive name (e.g., Antigravity Urdu Auto-Uploader).");
      return;
    }
    if (!channelId) {
      setError("Select a connected channel to strictly bind this API key.");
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
      key?: { channelName?: string };
      integration?: CreatedBundle["integration"];
      error?: string;
    };

    if (!res.ok || !json.plaintextKey || !json.integration) {
      setError(json.error || "Failed to create API key.");
      return;
    }

    setCreatedBundle({
      plaintextKey: json.plaintextKey,
      channelName: json.key?.channelName || "",
      integration: json.integration,
    });
    setName("");
    await loadKeys();
  };

  const handleRevoke = async (id: string) => {
    setRevokingId(id);
    try {
      const res = await fetch(`/api/settings/api-keys/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await loadKeys();
      }
    } finally {
      setRevokingId(null);
    }
  };

  const copyText = async (label: string, text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedField(label);
      setTimeout(() => setCopiedField(null), 2000);
    } else {
      setError("Could not access clipboard automatically—please select and copy the text manually.");
    }
  };

  return (
    <div className="space-y-5">
      {/* One-Time Key Reveal + Auto-Generated AI Integration Snippet */}
      {createdBundle ? (
        <Card className="border-emerald-300 dark:border-emerald-500/40">
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                <CardTitle>API Key Created — Copy Now (Shown Once Only)</CardTitle>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setCreatedBundle(null)}>
                Dismiss
              </Button>
            </div>
            <CardDescription>
              Bound strictly to <strong>{createdBundle.channelName}</strong>. Only a SHA-256 hash is
              stored in MongoDB—this plaintext key cannot be viewed again.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Plaintext Key */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Plaintext API Key
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void copyText("key", createdBundle.plaintextKey)}
                >
                  {copiedField === "key" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedField === "key" ? "Copied" : "Copy Key"}</span>
                </Button>
              </div>
              <pre className="overflow-x-auto rounded-lg border border-zinc-200 bg-zinc-950 px-3.5 py-2.5 font-mono text-xs text-emerald-400 dark:border-zinc-800">
                {createdBundle.plaintextKey}
              </pre>
            </div>

            {/* Local .api Snippet */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Local `.api` File Snippet (`APP_URL` + `API_KEY` + `DEFAULT_CHANNEL_ID`)
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void copyText("env", createdBundle.integration.envSnippet)}
                >
                  {copiedField === "env" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedField === "env" ? "Copied" : "Copy .api"}</span>
                </Button>
              </div>
              <pre className="overflow-x-auto rounded-lg border border-zinc-200 bg-zinc-50 p-3 font-mono text-xs text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
                {createdBundle.integration.envSnippet}
              </pre>
            </div>

            {/* Available Endpoints */}
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Available Automation Routes
              </span>
              <pre className="overflow-x-auto rounded-lg border border-zinc-200 bg-zinc-50 p-3 font-mono text-[11px] text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300">
                {createdBundle.integration.routes.join("\n")}
              </pre>
            </div>

            {/* Ready-to-Use AI Prompt */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  <Terminal className="h-3.5 w-3.5" />
                  <span>Ready-to-Use Antigravity AI Instruction Prompt</span>
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void copyText("prompt", createdBundle.integration.aiPrompt)}
                >
                  {copiedField === "prompt" ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedField === "prompt" ? "Copied" : "Copy AI Prompt"}</span>
                </Button>
              </div>
              <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-zinc-200 bg-zinc-50 p-3 font-mono text-[11px] leading-relaxed text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
                {createdBundle.integration.aiPrompt}
              </pre>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Create New API Key Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-zinc-500" />
            <CardTitle>Create Channel-Bound Automation API Key</CardTitle>
          </div>
          <CardDescription>
            Keys are strictly bound to a single channel so AI automation never posts an Urdu video
            to an English channel (or vice versa). Keys can never delete videos or disconnect
            channels.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleRequestCreate} className="space-y-4">
            {error ? (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Key Label
                </label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Antigravity Urdu Shorts"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Bind Strictly to Channel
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
                  Key Expiration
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
                          ? "border-zinc-900 bg-zinc-50 dark:border-zinc-300 dark:bg-zinc-900"
                          : "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950"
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

            <div className="flex flex-col gap-3 border-t border-zinc-100 pt-3 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800/80">
              <p className="inline-flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
                <span>Delete protection active: API keys cannot delete videos or disconnect channels.</span>
              </p>
              <Button type="submit" size="sm" disabled={channels.length === 0}>
                <Plus className="h-4 w-4" />
                <span>Create API Key (OTP Verified)</span>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Connected Accounts & Destination IDs Directory */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Connected Accounts &amp; Destination IDs</CardTitle>
              <CardDescription>
                Copy explicit YouTube Channel IDs, Facebook Page IDs, TikTok Account IDs, or{" "}
                {SITE_CONFIG.name} Public Channel IDs (Cloudflare R2 bucket{" "}
                <code className="rounded bg-zinc-100 px-1 py-0.5 dark:bg-zinc-800">{r2BucketName}</code>
                ) for automated API uploads &amp; AI prompts.
              </CardDescription>
            </div>
            {channels.length > 0 || vidbrixChannels.length > 0 ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const yt = channels.filter((c) => c.platform === "youtube");
                  const fb = channels.filter((c) => c.platform === "facebook");
                  const tt = channels.filter((c) => c.platform === "tiktok");
                  const lines: string[] = [
                    `# ${SITE_CONFIG.name} — Connected Destination IDs (Cloudflare R2: ${r2BucketName})`,
                    `APP_URL=${appUrl || (typeof window !== "undefined" ? window.location.origin : "")}`,
                  ];
                  if (vidbrixChannels.length > 0) {
                    lines.push("", `# ${SITE_CONFIG.name} Public Channels (Cloudflare R2 Storage)`);
                    for (const c of vidbrixChannels) {
                      lines.push(
                        `- ${c.displayName} (@${c.handle}): ${c.id}  # r2_folder=channels/${c.r2Folder || c.handle}/`,
                      );
                    }
                  }
                  if (yt.length > 0) {
                    lines.push("", "# YouTube Channels (use as youtube_channel_id or target_id)");
                    for (const c of yt) {
                      lines.push(
                        `- ${c.accountName} (${c.handle || c.language}): ${c.channelId || c.id}  # studio_id=${c.id}`,
                      );
                    }
                  }
                  if (fb.length > 0) {
                    lines.push("", "# Facebook Pages (use as facebook_page_id or target_id)");
                    for (const c of fb) {
                      lines.push(
                        `- ${c.accountName} (${c.handle || c.language}): ${c.channelId || c.id}  # studio_id=${c.id}`,
                      );
                    }
                  }
                  if (tt.length > 0) {
                    lines.push("", "# TikTok Accounts (use as tiktok_account_id or target_id)");
                    for (const c of tt) {
                      lines.push(
                        `- ${c.accountName} (${c.handle || c.language}): ${c.channelId || c.id}  # studio_id=${c.id}`,
                      );
                    }
                  }
                  void copyText("all-destination-ids", lines.join("\n"));
                }}
              >
                {copiedField === "all-destination-ids" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>
                  {copiedField === "all-destination-ids" ? "Copied All IDs!" : "Copy All IDs"}
                </span>
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {channels.length === 0 ? (
            <EmptyState
              icon={<Terminal className="h-5 w-5" />}
              title="No connected destinations yet"
              description="Connect a YouTube Channel, Facebook Page, or TikTok Account from its tab to view and copy its ID here."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {(
                [
                  {
                    platform: "youtube" as const,
                    heading: "YouTube Channels",
                    idField: "youtube_channel_id",
                    icon: <Tv2 className="h-4 w-4 text-red-500" />,
                    empty: "No YouTube channels connected",
                  },
                  {
                    platform: "facebook" as const,
                    heading: "Facebook Pages",
                    idField: "facebook_page_id",
                    icon: <Share2 className="h-4 w-4 text-blue-500" />,
                    empty: "No Facebook Pages connected",
                  },
                  {
                    platform: "tiktok" as const,
                    heading: "TikTok Accounts",
                    idField: "tiktok_account_id",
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
                                onClick={() => void copyText(copyKey, displayId)}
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
          )}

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
                  const r2Prefix = `channels/${vc.r2Folder || vc.handle}/`;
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
                          {vc.id} · {r2Prefix}
                        </code>
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="shrink-0"
                        onClick={() => void copyText(copyKey, vc.id)}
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

          {/* Explicit Destination ID API Example */}
          <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/70">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                <Terminal className="h-3.5 w-3.5 text-zinc-500" />
                <span>Automated Upload &amp; Publish Payload (Explicit Platform + Target ID)</span>
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  const sampleYt = channels.find((c) => c.platform === "youtube");
                  const sampleTarget = sampleYt?.channelId || sampleYt?.id || "YOUR_YOUTUBE_CHANNEL_ID";
                  const example = JSON.stringify(
                    {
                      platform: "youtube",
                      youtube_channel_id: sampleTarget,
                      target_id: sampleTarget,
                      asset_id: "VIDEO_ASSET_ID_FROM_UPLOAD",
                      title: "How Liquid-Cooled AI Data Centers Work",
                      is_short: true,
                      schedule_mode: "next_slot",
                      idempotency_key: "pub-example-001",
                    },
                    null,
                    2,
                  );
                  void copyText("example-payload", example);
                }}
              >
                {copiedField === "example-payload" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedField === "example-payload" ? "Copied!" : "Copy JSON"}</span>
              </Button>
            </div>
            <p className="mb-2 text-[11px] text-zinc-500 dark:text-zinc-400">
              Pass <code>youtube_channel_id</code>, <code>facebook_page_id</code>,{" "}
              <code>tiktok_account_id</code>, or <code>target_id</code> directly in{" "}
              <code>POST /api/v1/upload</code>, <code>POST /api/v1/publish</code>, and{" "}
              <code>GET /api/v1/analytics</code> (both native platform IDs and Studio IDs are accepted).
            </p>
            <pre className="overflow-x-auto rounded-md border border-zinc-200 bg-white p-3 font-mono text-[11px] text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
{`POST ${appUrl || "https://your-domain"}/api/v1/publish
Authorization: Bearer <API_KEY>
Content-Type: application/json

{
  "platform": "youtube",               // "youtube" | "facebook" | "tiktok"
  "youtube_channel_id": "${channels.find((c) => c.platform === "youtube")?.channelId || "UC..."}",
  // Or for Facebook: "facebook_page_id": "<PAGE_ID>"
  // Or for TikTok:   "tiktok_account_id": "<ACCOUNT_ID>"
  "asset_id": "<VIDEO_ASSET_ID>",
  "title": "Your Video Title",
  "is_short": true,
  "schedule_mode": "next_slot"
}`}
            </pre>
          </div>

          {/* Live Vidbrix & Cloudflare R2 API Reference */}
          <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/70">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                <Database className="h-3.5 w-3.5 text-zinc-500" />
                <span>{SITE_CONFIG.name} Public Video &amp; Cloudflare R2 API Endpoints</span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  const firstVb = vidbrixChannels[0];
                  const samplePublic = JSON.stringify(
                    {
                      vidbrix_handle: firstVb?.handle || "androon-3d",
                      vidbrix_channel_id: firstVb?.id || "<VIDBRIX_CHANNEL_ID>",
                      title: "How Undersea Fiber-Optic Cables Power the Global Internet",
                      video_type: "short",
                      status: "published",
                      r2_video_key: "channels/androon-3d/shorts/undersea-cables.mp4",
                      article_html:
                        "<h2>Inside Deep-Sea Fiber Cables</h2><p>Over 98% of international internet traffic travels through cables thinner than a garden hose resting miles beneath the ocean.</p>",
                    },
                    null,
                    2,
                  );
                  void copyText("public-video-payload", samplePublic);
                }}
              >
                {copiedField === "public-video-payload" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>
                  {copiedField === "public-video-payload" ? "Copied!" : "Copy Public Video JSON"}
                </span>
              </Button>
            </div>
            <div className="grid grid-cols-1 gap-2 text-[11px] font-mono text-zinc-700 dark:text-zinc-300 md:grid-cols-2">
              <div className="rounded-md border border-zinc-200 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-900">
                <p className="mb-1 font-sans text-[11px] font-semibold text-zinc-900 dark:text-zinc-100">
                  Automation &amp; Cloudflare R2 ({r2BucketName})
                </p>
                <p>POST /api/v1/upload (scope: r2:upload)</p>
                <p>POST /api/v1/public-videos (scope: vidbrix:publish)</p>
                <p>GET  /api/v1/public-videos (scope: vidbrix:publish)</p>
                <p>POST /api/v1/publish</p>
                <p>GET  /api/media/r2-file?key=... · /api/public/media?key=...</p>
              </div>
              <div className="rounded-md border border-zinc-200 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-900">
                <p className="mb-1 font-sans text-[11px] font-semibold text-zinc-900 dark:text-zinc-100">
                  {isAdmin ? "Public Platform & Admin Search Console" : "Public Platform & Sitemap"}
                </p>
                <p>GET  /api/public/videos · /api/public/search/suggest</p>
                <p>GET  /api/studio/public-videos/sitemap-status</p>
                <p>GET  /sitemap.xml (Approved videos only)</p>
                {isAdmin ? (
                  <>
                    <p>POST /api/admin/search-console/sitemap</p>
                    <p>POST /api/admin/search-console/inspect</p>
                  </>
                ) : null}
              </div>
            </div>
            <pre className="mt-2.5 overflow-x-auto rounded-md border border-zinc-200 bg-white p-3 font-mono text-[11px] text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
{`POST ${appUrl || "https://vidbrix.com"}/api/v1/public-videos
Authorization: Bearer <API_KEY>   # requires scope: vidbrix:publish
Content-Type: multipart/form-data (or application/json)

# Fields:
# - file (MP4) OR asset_id / r2_video_key
# - thumbnail (JPG/PNG, optional)
# - title, article_html (required when status="published", XSS-sanitized)
# - vidbrix_handle="${vidbrixChannels[0]?.handle || "androon-3d"}" (or vidbrix_channel_id)
# - video_type="video" | "short", status="published" | "draft" | "unlisted"`}
            </pre>
          </div>
        </CardContent>
      </Card>

      {/* Active & Revoked API Keys Table */}
      <Card>
        <CardHeader>
          <CardTitle>Issued API Keys</CardTitle>
          <CardDescription>
            Hashed with SHA-256 at rest. Revoke any key instantaneously.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-zinc-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading API keys...</span>
            </div>
          ) : keys.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<KeyRound className="h-5 w-5" />}
                title="No automation API keys yet"
                description="Create a channel-bound scoped API key above to connect Antigravity or CI workflows."
              />
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
              {keys.map((k) => (
                <div
                  key={k.id}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {k.name}
                      </p>
                      <code className="rounded bg-zinc-100 px-1.5 py-0.5 text-[11px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                        {k.keyPrefix}•••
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

                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      {k.channel ? (
                        <span>
                          Bound to <strong>{k.channel.accountName}</strong> ({k.channel.platform} ·{" "}
                          {k.channel.language.toUpperCase()})
                        </span>
                      ) : (
                        <span>Channel removed</span>
                      )}
                      <span>·</span>
                      <span>Expires {formatShortDate(k.expiresAt)}</span>
                      {k.lastUsedAt ? (
                        <>
                          <span>·</span>
                          <span>Last used {formatShortDate(k.lastUsedAt)}</span>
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

                  <div className="shrink-0">
                    {k.status === "active" ? (
                      <Button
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
