"use client";

import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileCode2,
  FolderKanban,
  FolderOpen,
  HardDrive,
  Loader2,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Table2,
  Unlink,
  Webhook,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { DriveFolderExplorer } from "@/components/DriveFolderExplorer";
import { DriveLogsPanel } from "@/components/DriveLogsPanel";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
} from "@/components/ui";
import { formatShortDate } from "@/lib/utils";

interface DriveChannelRow {
  id: string;
  slug: string;
  name: string;
  platform: "vidbrix" | "youtube" | "facebook" | "tiktok";
  language: string;
  synced: boolean;
  folderUrl: string;
  pendingFolderUrl: string;
  completedFolderUrl: string;
}

interface DriveStatusResponse {
  configured: boolean;
  connected: boolean;
  connection: {
    googleEmail: string;
    rootFolderId: string;
    rootFolderUrl: string;
    aiFolderUrl: string;
    automationFolderUrl: string;
    channelsFolderUrl: string;
    publicVideosFolderUrl?: string;
    commandsSheetId: string;
    commandsSheetUrl: string;
    hasFullDriveScope?: boolean;
    lastSyncedAt: string | null;
    webhookActive: boolean;
    webhookExpiration: string | null;
    lastError: string | null;
  } | null;
  channels?: DriveChannelRow[];
  detectedChannels?: Array<{
    id: string;
    slug: string;
    name: string;
    platform: string;
    language: string;
  }>;
}

function GoogleDriveDashboardInner() {
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<DriveStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [updatingTemplates, setUpdatingTemplates] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [explorerRefreshKey, setExplorerRefreshKey] = useState(0);
  const [activeTab, setActiveTab] = useState<"workspace" | "logs">("workspace");
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/google-drive/status", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as DriveStatusResponse;
        setStatus(json);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    const connected = searchParams.get("connected");
    const err = searchParams.get("error");
    if (connected === "1") {
      setNotice({
        type: "success",
        text: "Google Drive connected! Your AgentApp/ folders, AI prompts, and automation files have been initialized.",
      });
    } else if (err) {
      setNotice({ type: "error", text: err });
    }
  }, [searchParams]);

  const handleSyncNow = async () => {
    setSyncing(true);
    setNotice(null);
    try {
      const res = await fetch("/api/google-drive/sync", { method: "POST" });
      const json = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!res.ok) {
        setNotice({ type: "error", text: json.error || "Sync failed." });
        return;
      }
      setNotice({ type: "success", text: json.message || "Google Drive synced cleanly." });
      setExplorerRefreshKey((k) => k + 1);
      await loadStatus();
    } catch {
      setNotice({ type: "error", text: "Network error during Google Drive sync." });
    } finally {
      setSyncing(false);
    }
  };

  const handleUpdateTemplates = async () => {
    setUpdatingTemplates(true);
    setNotice(null);
    try {
      const res = await fetch("/api/google-drive/templates", { method: "POST" });
      const json = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!res.ok) {
        setNotice({ type: "error", text: json.error || "Failed to update AI templates." });
        return;
      }
      setNotice({
        type: "success",
        text: json.message || "AI templates updated in AgentApp/ai/.",
      });
      setExplorerRefreshKey((k) => k + 1);
    } catch {
      setNotice({ type: "error", text: "Network error while updating AI templates." });
    } finally {
      setUpdatingTemplates(false);
    }
  };

  const handleDisconnect = async () => {
    if (!window.confirm("Disconnect Google Drive? Your Drive files remain intact, but webhooks and tokens will be removed.")) {
      return;
    }
    setDisconnecting(true);
    setNotice(null);
    try {
      const res = await fetch("/api/google-drive/disconnect", { method: "POST" });
      if (res.ok) {
        setNotice({
          type: "success",
          text: "Google Drive disconnected and push notification channel stopped.",
        });
        await loadStatus();
      }
    } finally {
      setDisconnecting(false);
    }
  };

  const conn = status?.connection ?? null;
  const channels = status?.channels ?? [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
            <HardDrive className="h-5 w-5" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                Google Drive Automation (AgentApp)
              </h2>
              <Badge variant={status?.connected ? "success" : "neutral"}>
                {status?.connected ? "Connected" : "Not Connected"}
              </Badge>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Google Drive &amp; Sheets automation for Gemini research, Antigravity PC rendering, and live command execution inside <code className="rounded bg-zinc-100 px-1 py-0.5 dark:bg-zinc-800">AgentApp/</code>.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {status?.connected ? (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleSyncNow()}
                disabled={syncing}
              >
                {syncing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                <span>{syncing ? "Syncing..." : "Sync Now / Run Commands"}</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleUpdateTemplates()}
                disabled={updatingTemplates}
              >
                {updatingTemplates ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                <span>{updatingTemplates ? "Updating..." : "Update AI Templates"}</span>
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => void handleDisconnect()}
                disabled={disconnecting}
              >
                {disconnecting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Unlink className="h-4 w-4" />
                )}
                <span>Disconnect</span>
              </Button>
            </>
          ) : (
            <a href="/api/auth/google-drive/connect">
              <Button size="sm" disabled={!status?.configured && !loading}>
                <HardDrive className="h-4 w-4" />
                <span>Connect Google Drive</span>
              </Button>
            </a>
          )}
        </div>
      </div>

      {notice ? (
        <div
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs ${
            notice.type === "error"
              ? "border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
              : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
          }`}
        >
          {notice.type === "error" ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span className="leading-relaxed">{notice.text}</span>
        </div>
      ) : null}

      {status?.connected && conn && conn.hasFullDriveScope === false ? (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="leading-relaxed">
              <strong className="font-semibold">Limited Google Drive permission active (<code>drive.file</code>).</strong>{" "}
              Files created by you or AI inside <code>AgentApp/public_videos/</code> and{" "}
              <code>AgentApp/channels/*/pending/</code> cannot be read until you reconnect with full
              Drive access.
            </div>
          </div>
          <a href="/api/auth/google-drive/connect" className="shrink-0">
            <Button size="sm" variant="secondary">
              <HardDrive className="h-3.5 w-3.5" />
              <span>Reconnect Google Drive (Full Access)</span>
            </Button>
          </a>
        </div>
      ) : null}

      {loading ? (
        <Card>
          <CardContent className="flex items-center justify-center gap-2 py-14 text-xs text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading Google Drive connection status...</span>
          </CardContent>
        </Card>
      ) : !status?.connected || !conn ? (
        <Card>
          <CardContent className="py-10">
            <EmptyState
              icon={<HardDrive className="h-6 w-6" />}
              title="Connect Google Drive for AI Automation"
              description="Automatically creates your private AgentApp/ workspace with centralized Gemini & Antigravity prompts, 3-file JSON automation (state.json, commands.json, logs.json), and dynamic per-channel pending/ & completed/ folders."
              action={
                <a href="/api/auth/google-drive/connect">
                  <Button size="sm">
                    <HardDrive className="h-4 w-4" />
                    <span>Connect Google Drive (drive.file)</span>
                  </Button>
                </a>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Connection Overview KPI Row */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Connected Google Account</CardDescription>
                <CardTitle className="truncate text-sm">{conn.googleEmail || "Connected"}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 pt-0 text-xs text-zinc-500 dark:text-zinc-400">
                <p>
                  Last Sync:{" "}
                  <strong className="text-zinc-800 dark:text-zinc-200">
                    {conn.lastSyncedAt ? formatShortDate(conn.lastSyncedAt) : "Never"}
                  </strong>
                </p>
                {conn.rootFolderUrl ? (
                  <a
                    href={conn.rootFolderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-sky-600 hover:underline dark:text-sky-400"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>Open AgentApp/ in Google Drive</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center gap-1.5">
                  <Webhook className="h-3.5 w-3.5" />
                  <span>Push Webhook (changes.watch)</span>
                </CardDescription>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Badge variant={conn.webhookActive ? "success" : "warning"}>
                    {conn.webhookActive ? "Active" : "Manual Sync Mode"}
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 pt-0 text-xs text-zinc-500 dark:text-zinc-400">
                <p>
                  Expires:{" "}
                  <strong className="text-zinc-800 dark:text-zinc-200">
                    {conn.webhookExpiration ? formatShortDate(conn.webhookExpiration) : "Not registered"}
                  </strong>
                </p>
                <p className="text-[11px]">
                  Auto-renews lazily when &lt; 24h remain. Protected by loop guard &amp; secret token.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                  <span>Security &amp; Folder Isolation</span>
                </CardDescription>
                <CardTitle className="text-sm">Plain JSON · Zero Secrets in Drive</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5 pt-0 text-xs text-zinc-500 dark:text-zinc-400">
                <div className="flex flex-wrap gap-2">
                  {conn.aiFolderUrl ? (
                    <a
                      href={conn.aiFolderUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-zinc-200 px-2 py-0.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900"
                    >
                      <FileCode2 className="h-3 w-3" />
                      <span>ai/</span>
                    </a>
                  ) : null}
                  {conn.automationFolderUrl ? (
                    <a
                      href={conn.automationFolderUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-zinc-200 px-2 py-0.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900"
                    >
                      <FolderKanban className="h-3 w-3" />
                      <span>automation/</span>
                    </a>
                  ) : null}
                  {conn.channelsFolderUrl ? (
                    <a
                      href={conn.channelsFolderUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-zinc-200 px-2 py-0.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900"
                    >
                      <FolderOpen className="h-3 w-3" />
                      <span>channels/</span>
                    </a>
                  ) : null}
                  {conn.publicVideosFolderUrl ? (
                    <a
                      href={conn.publicVideosFolderUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-zinc-200 px-2 py-0.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900"
                    >
                      <FolderOpen className="h-3 w-3" />
                      <span>public_videos/</span>
                    </a>
                  ) : null}
                  {conn.commandsSheetUrl ? (
                    <a
                      href={conn.commandsSheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50/70 px-2 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100/70 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
                    >
                      <Table2 className="h-3 w-3" />
                      <span>AgentApp_Commands Sheet</span>
                      <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  ) : null}
                </div>
                {conn.lastError ? (
                  <p className="text-[11px] text-amber-600 dark:text-amber-400">{conn.lastError}</p>
                ) : null}
              </CardContent>
            </Card>
          </div>

          {/* Section Tabs: Workspace vs Logs */}
          <div className="flex items-center gap-1 border-b border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setActiveTab("workspace")}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === "workspace"
                  ? "border-zinc-900 text-zinc-950 dark:border-zinc-100 dark:text-zinc-50"
                  : "border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
              }`}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>Workspace &amp; Folders</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("logs")}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === "logs"
                  ? "border-zinc-900 text-zinc-950 dark:border-zinc-100 dark:text-zinc-50"
                  : "border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
              }`}
            >
              <ScrollText className="h-3.5 w-3.5" />
              <span>Logs (Newest First)</span>
            </button>
          </div>

          {activeTab === "logs" ? (
            <DriveLogsPanel refreshSignal={explorerRefreshKey} />
          ) : (
            <>
              {/* Interactive Folder Explorer (Browse, View, Copy Prompt/Link, Protected Deletion) */}
              <DriveFolderExplorer
                refreshSignal={explorerRefreshKey}
                onItemDeleted={() => void loadStatus()}
              />

              {/* Dynamic Per-Channel Folders */}
          <Card>
            <CardHeader>
              <CardTitle>Dynamic Per-Channel Prompt Folders (`AgentApp/channels/`)</CardTitle>
              <CardDescription>
                Folders are created strictly for your own channels in the database — zero hardcoded
                folders. Prompt files in <code>pending/</code> and <code>completed/</code> are never
                overwritten.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {channels.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={<FolderOpen className="h-5 w-5" />}
                    title="No channels yet — AgentApp/channels/ is cleanly empty"
                    description="Create a Vidbrix Public Channel or connect a YouTube/Facebook/TikTok channel, and its pending/ and completed/ folders will appear automatically."
                  />
                </div>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                  {channels.map((ch) => (
                    <div
                      key={ch.id}
                      className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                            {ch.name}
                          </p>
                          <Badge variant="neutral" className="uppercase text-[10px]">
                            {ch.platform}
                          </Badge>
                          <Badge variant="neutral" className="uppercase text-[10px]">
                            {ch.language}
                          </Badge>
                          <Badge variant={ch.synced ? "success" : "warning"}>
                            {ch.synced ? "Synced" : "Pending Sync"}
                          </Badge>
                        </div>
                        <code className="mt-1 block truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                          AgentApp/channels/{ch.slug}/ (pending/ · completed/)
                        </code>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {ch.pendingFolderUrl ? (
                          <a
                            href={ch.pendingFolderUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Button variant="secondary" size="sm">
                              <span>pending/</span>
                              <ExternalLink className="h-3 w-3" />
                            </Button>
                          </a>
                        ) : null}
                        {ch.completedFolderUrl ? (
                          <a
                            href={ch.completedFolderUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Button variant="secondary" size="sm">
                              <span>completed/</span>
                              <ExternalLink className="h-3 w-3" />
                            </Button>
                          </a>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
            </>
          )}
        </>
      )}
    </div>
  );
}

export default function GoogleDriveDashboardPage() {
  return (
    <Suspense fallback={<div className="py-10 text-center text-xs text-zinc-500">Loading...</div>}>
      <GoogleDriveDashboardInner />
    </Suspense>
  );
}
