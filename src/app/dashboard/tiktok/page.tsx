"use client";

import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Film,
  Inbox,
  Link2,
  Loader2,
  PlaySquare,
  Settings,
  Settings2,
  ShieldCheck,
  Unlink,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useChannelContext } from "@/components/channels/ChannelContext";
import { PlatformAccountSelector } from "@/components/channels/PlatformAccountSelector";
import { OtpConfirmModal } from "@/components/security/OtpConfirmModal";
import { TabDataActions } from "@/components/shared/TabDataActions";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
} from "@/components/ui";
import { cn, formatDuration, formatShortDate, isRtlText } from "@/lib/utils";

type TikTokTab = "drafts" | "uploaded" | "queue" | "settings";

interface TikTokStatusData {
  configured: boolean;
  keyMode?: "sandbox" | "production" | "unknown";
  scopes?: string[];
  envCheck: {
    clientKey: boolean;
    clientSecret: boolean;
    redirectUri: boolean;
  };
  redirectUri: string;
  connected: boolean;
  account: {
    accountName: string;
    handle: string;
    avatarUrl: string;
    mode: string;
    lastSyncedAt: string | null;
  } | null;
  videos: Array<{
    id: string;
    title: string;
    durationSec: number;
    thumbnailUrl: string;
    status: string;
    updatedAt: string;
  }>;
}

function TikTokPageContent() {
  const searchParams = useSearchParams();
  const connectedParam = searchParams.get("connected") === "1";
  const errorParam = searchParams.get("error");

  const [data, setData] = useState<TikTokStatusData | null>(null);
  const [loading, setLoading] = useState(true);
  const [disconnectOtpOpen, setDisconnectOtpOpen] = useState(false);
  const [checklistOpen, setChecklistOpen] = useState(false);
  const [tab, setTab] = useState<TikTokTab>("drafts");
  const {
    channels,
    selectedByPlatform,
    selectPlatformAccount,
    openChannelSettings,
    refreshChannels,
  } = useChannelContext();
  const selectedTikTokId = selectedByPlatform.tiktok;

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const url = selectedTikTokId
        ? `/api/tiktok/status?channelId=${encodeURIComponent(selectedTikTokId)}`
        : "/api/tiktok/status";
      const res = await fetch(url, { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as TikTokStatusData;
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedTikTokId]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus, connectedParam]);

  const handleDisconnectWithOtp = async (otpProof: string) => {
    await fetch("/api/auth/tiktok/disconnect", {
      method: "POST",
      headers: { "x-otp-proof": otpProof },
    });
    await refreshChannels();
    await loadStatus();
  };

  const isConfigured = data?.configured ?? false;
  const isConnected = data?.connected ?? false;
  const videos = data?.videos ?? [];

  const draftVideos = videos.filter((v) => v.status === "draft_sent");
  const uploadedVideos = videos.filter((v) => v.status === "uploaded");
  const queuedVideos = videos.filter((v) => v.status === "not_uploaded" || v.status === "failed");

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
            <PlaySquare className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              TikTok
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Content Posting API for vertical 9:16 Inbox Drafts and Direct Post uploads.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <TabDataActions
            tabKey="tiktok"
            tabLabel="TikTok"
            getExportData={() => ({
              connected: isConnected,
              configured: isConfigured,
              keyMode: data?.keyMode ?? "unknown",
              activeSubTab: tab,
              account: data?.account ?? null,
              counts: {
                drafts: draftVideos.length,
                uploaded: uploadedVideos.length,
                queued: queuedVideos.length,
              },
              videos,
            })}
            disabled={loading}
          />
          <PlatformAccountSelector
            platform="tiktok"
            selectedId={selectedTikTokId}
            onSelect={(id) => selectPlatformAccount("tiktok", id)}
            connectHref="/api/auth/tiktok/connect"
            connectDisabled={!isConfigured}
            align="right"
          />
          <Badge variant={isConnected ? "success" : isConfigured ? "info" : "warning"}>
            {loading
              ? "Checking..."
              : isConnected
                ? "Connected"
                : isConfigured
                  ? "OAuth Ready"
                  : "Not Connected"}
          </Badge>
        </div>
      </div>

      {connectedParam ? (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>TikTok account connected cleanly.</span>
        </div>
      ) : null}

      {errorParam ? (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorParam}</span>
        </div>
      ) : null}

      {loading ? (
        <Card>
          <CardContent className="flex items-center justify-center gap-2 py-14 text-xs text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Checking TikTok connection...</span>
          </CardContent>
        </Card>
      ) : !isConnected ? (
        /* Clean Disconnected Connect TikTok Card — ZERO Fake Videos or Stats */
        <Card>
          <CardContent className="mx-auto flex max-w-lg flex-col items-center px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
              <PlaySquare className="h-6 w-6" />
            </div>

            <h3 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
              Connect TikTok Account
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              Link your TikTok creator account to send vertical 9:16 videos from your Media Library
              as Inbox drafts or Direct Posts.
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Badge variant={isConfigured ? "success" : "warning"}>
                {isConfigured ? "Credentials Configured" : "API Keys Not Set"}
              </Badge>
              {isConfigured && data?.keyMode === "sandbox" ? (
                <Badge variant="info">Sandbox Key (sbaw…)</Badge>
              ) : isConfigured && data?.keyMode === "production" ? (
                <Badge variant="warning">Production Key (aw…)</Badge>
              ) : null}
            </div>

            {isConfigured && data?.keyMode === "production" ? (
              <div className="mt-4 w-full rounded-lg border border-amber-300/70 bg-amber-50/90 px-3.5 py-2.5 text-left text-[11px] leading-relaxed text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                <strong>Getting a TikTok <code>client_key</code> error?</strong> Production keys (
                <code>aw…</code>) are blocked by TikTok until your app passes App Review. To connect
                immediately, switch to <strong>Sandbox</strong> in TikTok Developer Portal, set your{" "}
                <strong>Sandbox Client Key (<code>sbaw…</code>)</strong> &amp; Secret, add{" "}
                <strong>Login Kit</strong> + your Callback URI, and add your TikTok account under{" "}
                <strong>Target Users</strong>.
              </div>
            ) : null}

            <div className="mt-5">
              {isConfigured ? (
                <a href="/api/auth/tiktok/connect">
                  <Button size="md">
                    <Link2 className="h-4 w-4" />
                    <span>Connect TikTok</span>
                  </Button>
                </a>
              ) : (
                <div className="space-y-2.5">
                  <Button size="md" variant="secondary" disabled>
                    <Link2 className="h-4 w-4" />
                    <span>Connect TikTok</span>
                  </Button>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Add <code className="rounded bg-zinc-100 px-1 py-0.5 dark:bg-zinc-800">TIKTOK_CLIENT_KEY</code>{" "}
                    &amp;{" "}
                    <code className="rounded bg-zinc-100 px-1 py-0.5 dark:bg-zinc-800">TIKTOK_CLIENT_SECRET</code>{" "}
                    in <code className="rounded bg-zinc-100 px-1 py-0.5 dark:bg-zinc-800">.env.local</code> to connect.
                  </p>
                </div>
              )}
            </div>

            {/* Collapsible Setup Checklist */}
            <div className="mt-6 w-full rounded-lg border border-zinc-200 bg-zinc-50/70 text-left dark:border-zinc-800 dark:bg-zinc-950/60">
              <button
                type="button"
                onClick={() => setChecklistOpen((v) => !v)}
                className="flex w-full items-center justify-between px-4 py-3 text-xs font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer"
              >
                <span>Setup Checklist &amp; Audit Notes</span>
                {checklistOpen ? (
                  <ChevronUp className="h-4 w-4 text-zinc-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-zinc-400" />
                )}
              </button>
              {checklistOpen ? (
                <div className="space-y-2.5 border-t border-zinc-200 px-4 py-3 text-xs text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
                  <div className="flex items-center justify-between">
                    <code>TIKTOK_CLIENT_KEY</code>
                    <Badge variant={data?.envCheck.clientKey ? "success" : "neutral"}>
                      {data?.envCheck.clientKey ? "Set" : "Missing"}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <code>TIKTOK_CLIENT_SECRET</code>
                    <Badge variant={data?.envCheck.clientSecret ? "success" : "neutral"}>
                      {data?.envCheck.clientSecret ? "Set" : "Missing"}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <code>TIKTOK_REDIRECT_URI</code>
                    <Badge variant={data?.envCheck.redirectUri ? "success" : "neutral"}>
                      {data?.envCheck.redirectUri ? "Set" : "Default"}
                    </Badge>
                  </div>
                  <p className="border-t border-zinc-200 pt-2.5 text-[11px] leading-relaxed dark:border-zinc-800">
                    <strong>Without TikTok App Audit:</strong> Uploads use{" "}
                    <strong>Inbox / Draft Upload</strong> (<code>video.upload</code>) or{" "}
                    <strong>Private (<code>SELF_ONLY</code>)</strong> mode. Public Direct Post
                    requires passing TikTok&apos;s Content Posting API audit.
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    Callback URI: <code>{data?.redirectUri}</code>
                  </p>
                </div>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : (
        /* Connected Management UI (Only visible when connected === true in MongoDB) */
        <>
          <Card>
            <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3.5">
                {data?.account?.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={data.account.avatarUrl}
                    alt={data.account.accountName}
                    className="h-12 w-12 rounded-full border border-zinc-200 object-cover dark:border-zinc-800"
                  />
                ) : (
                  <span className="flex h-12 w-12 items-center justify-center rounded-full border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900">
                    <PlaySquare className="h-5 w-5" />
                  </span>
                )}
                <div>
                  <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                    {data?.account?.accountName}
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {data?.account?.handle} · Mode:{" "}
                    {data?.account?.mode === "direct_post" ? "Direct Post" : "Inbox / Draft Upload"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setDisconnectOtpOpen(true)}
                >
                  <Unlink className="h-4 w-4" />
                  <span>Disconnect</span>
                </Button>
                {(() => {
                  const ttChan =
                    channels.find(
                      (c) => c.platform === "tiktok" && c.id === selectedTikTokId,
                    ) || channels.find((c) => c.platform === "tiktok");
                  if (!ttChan) return null;
                  return (
                    <Button
                      variant="secondary"
                      size="icon"
                      title={`Settings for ${ttChan.accountName}`}
                      aria-label="TikTok channel settings"
                      onClick={() => openChannelSettings(ttChan)}
                    >
                      <Settings className="h-4 w-4" />
                    </Button>
                  );
                })()}
              </div>
            </CardContent>
          </Card>

          <Tabs<TikTokTab>
            value={tab}
            onChange={setTab}
            options={[
              { value: "drafts", label: "Drafts", count: draftVideos.length },
              { value: "uploaded", label: "Uploaded Videos", count: uploadedVideos.length },
              { value: "queue", label: "Queue", count: queuedVideos.length },
              { value: "settings", label: "Settings", icon: <Settings2 className="h-3.5 w-3.5" /> },
            ]}
          />

          {tab === "settings" ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <Inbox className="h-4 w-4 text-zinc-500" />
                    <CardTitle>Inbox / Draft Upload</CardTitle>
                  </div>
                  <CardDescription>Works immediately via video.upload scope (no audit required)</CardDescription>
                </CardHeader>
                <CardContent className="text-xs text-zinc-500 dark:text-zinc-400">
                  Videos sent to Inbox appear in your TikTok app drafts so you can pick sounds,
                  covers, and publish natively.
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-zinc-500" />
                    <CardTitle>Direct Post (Audit Required)</CardTitle>
                  </div>
                  <CardDescription>Unaudited apps post privately (SELF_ONLY) until approved</CardDescription>
                </CardHeader>
                <CardContent className="text-xs text-zinc-500 dark:text-zinc-400">
                  Submit your TikTok Developer app for Content Posting API audit to unlock public
                  direct posting.
                </CardContent>
              </Card>
            </div>
          ) : (
            (() => {
              const rows =
                tab === "drafts"
                  ? draftVideos
                  : tab === "uploaded"
                    ? uploadedVideos
                    : queuedVideos;

              if (rows.length === 0) {
                return (
                  <EmptyState
                    icon={<Film className="h-5 w-5" />}
                    title="No videos in this view yet"
                    description="Upload a vertical 9:16 video in your Media Library to prepare it for TikTok."
                    action={
                      <Link href="/dashboard/library">
                        <Button size="sm">Open Media Library</Button>
                      </Link>
                    }
                  />
                );
              }

              return (
                <Card>
                  <CardContent className="p-0">
                    <div className="divide-y divide-zinc-100 md:hidden dark:divide-zinc-800/80">
                      {rows.map((v) => {
                        const rtl = isRtlText(v.title);
                        return (
                          <div key={v.id} className="space-y-1.5 p-3.5">
                            <p
                              dir={rtl ? "rtl" : "ltr"}
                              className={cn(
                                "line-clamp-2 text-sm font-medium text-zinc-900 dark:text-zinc-100",
                                rtl && "font-urdu text-right",
                              )}
                            >
                              {v.title}
                            </p>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
                              <div className="flex items-center gap-2">
                                <Badge variant={v.status === "uploaded" ? "success" : "neutral"}>
                                  {v.status}
                                </Badge>
                                <span>{formatDuration(v.durationSec)}</span>
                              </div>
                              <span>{formatShortDate(v.updatedAt)}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="hidden md:block">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Video</TableHead>
                            <TableHead>Duration</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead className="text-right">Updated</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {rows.map((v) => {
                            const rtl = isRtlText(v.title);
                            return (
                              <TableRow key={v.id}>
                                <TableCell>
                                  <p
                                    dir={rtl ? "rtl" : "ltr"}
                                    className={cn(
                                      "max-w-xs truncate text-sm font-medium text-zinc-900 dark:text-zinc-100",
                                      rtl && "font-urdu text-right",
                                    )}
                                  >
                                    {v.title}
                                  </p>
                                </TableCell>
                                <TableCell className="text-xs">
                                  {formatDuration(v.durationSec)}
                                </TableCell>
                                <TableCell>
                                  <Badge variant={v.status === "uploaded" ? "success" : "neutral"}>
                                    {v.status}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-right text-xs text-zinc-500">
                                  {formatShortDate(v.updatedAt)}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  </CardContent>
                </Card>
              );
            })()
          )}
        </>
      )}
      <OtpConfirmModal
        open={disconnectOtpOpen}
        onClose={() => setDisconnectOtpOpen(false)}
        action="disconnect_channel"
        targetId="tiktok"
        title="Disconnect TikTok Account?"
        description="Verify 6-digit Email OTP to disconnect this TikTok account."
        confirmLabel="Verify & Disconnect"
        danger
        onVerified={handleDisconnectWithOtp}
      />
    </div>
  );
}

export default function TikTokPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center gap-2 p-6 text-xs text-zinc-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Loading TikTok workspace...</span>
        </div>
      }
    >
      <TikTokPageContent />
    </Suspense>
  );
}
