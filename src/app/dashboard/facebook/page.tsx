"use client";

import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Film,
  Link2,
  Loader2,
  PlayCircle,
  Settings,
  Share2,
  Unlink,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useChannelContext } from "@/components/channels/ChannelContext";
import { OtpConfirmModal } from "@/components/security/OtpConfirmModal";
import {
  Badge,
  Button,
  Card,
  CardContent,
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

type FacebookTab = "reels" | "videos" | "scheduled";

interface FacebookStatusData {
  configured: boolean;
  hasDirectPageToken: boolean;
  envCheck: {
    appId: boolean;
    appSecret: boolean;
    pageId: boolean;
    pageAccessToken: boolean;
  };
  redirectUri: string;
  connected: boolean;
  account: {
    accountName: string;
    handle: string;
    pageId: string;
    avatarUrl: string;
    followersCount: number;
    lastSyncedAt: string | null;
  } | null;
  videos: Array<{
    id: string;
    title: string;
    aspectRatio: string;
    durationSec: number;
    status: string;
    updatedAt: string;
  }>;
}

function FacebookPageContent() {
  const searchParams = useSearchParams();
  const connectedParam = searchParams.get("connected") === "1";
  const errorParam = searchParams.get("error");

  const [data, setData] = useState<FacebookStatusData | null>(null);
  const [loading, setLoading] = useState(true);
  const [disconnectOtpOpen, setDisconnectOtpOpen] = useState(false);
  const [checklistOpen, setChecklistOpen] = useState(false);
  const [tab, setTab] = useState<FacebookTab>("reels");
  const { channels, openChannelSettings, refreshChannels } = useChannelContext();

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/facebook/status", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as FacebookStatusData;
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus, connectedParam]);

  const handleDisconnectWithOtp = async (otpProof: string) => {
    await fetch("/api/auth/facebook/disconnect", {
      method: "POST",
      headers: { "x-otp-proof": otpProof },
    });
    await refreshChannels();
    await loadStatus();
  };

  const isConfigured = data?.configured ?? false;
  const isConnected = data?.connected ?? false;
  const videos = data?.videos ?? [];

  const reels = videos.filter((v) => v.aspectRatio === "9:16");
  const standardVideos = videos.filter((v) => v.aspectRatio === "16:9");
  const scheduled = videos.filter((v) => v.status === "scheduled");

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-blue-500 dark:border-zinc-800 dark:bg-zinc-900">
            <Share2 className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              Facebook
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Meta Graph API publishing for Facebook Page Reels (9:16) and Page Videos.
            </p>
          </div>
        </div>

        <Badge variant={isConnected ? "success" : isConfigured ? "info" : "warning"}>
          {loading
            ? "Checking..."
            : isConnected
              ? "Page Connected"
              : isConfigured
                ? "Ready to Connect"
                : "Not Connected"}
        </Badge>
      </div>

      {connectedParam ? (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>Facebook Page verified and connected.</span>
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
            <span>Checking Facebook Page connection...</span>
          </CardContent>
        </Card>
      ) : !isConnected ? (
        /* Clean Disconnected Connect Facebook Page Card — ZERO Fake Reels or Posts */
        <Card>
          <CardContent className="mx-auto flex max-w-lg flex-col items-center px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-blue-500 dark:border-zinc-800 dark:bg-zinc-900">
              <Share2 className="h-6 w-6" />
            </div>

            <h3 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
              Connect Facebook Page
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              Meta Graph API connects to <strong>Facebook Pages</strong> (not personal profiles) to
              publish Reels (9:16), standard Videos, and scheduled Page posts.
            </p>

            <div className="mt-4">
              <Badge variant={isConfigured ? "success" : "warning"}>
                {isConfigured
                  ? data?.hasDirectPageToken
                    ? "Page Token Ready"
                    : "OAuth App Ready"
                  : "API Keys Not Set"}
              </Badge>
            </div>

            <div className="mt-5">
              {isConfigured ? (
                <a href="/api/auth/facebook/connect">
                  <Button size="md">
                    <Link2 className="h-4 w-4" />
                    <span>
                      {data?.hasDirectPageToken
                        ? "Verify & Connect Facebook Page"
                        : "Connect Facebook Page"}
                    </span>
                  </Button>
                </a>
              ) : (
                <div className="space-y-2.5">
                  <Button size="md" variant="secondary" disabled>
                    <Link2 className="h-4 w-4" />
                    <span>Connect Facebook Page</span>
                  </Button>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Add <code className="rounded bg-zinc-100 px-1 py-0.5 dark:bg-zinc-800">FACEBOOK_PAGE_ID</code>{" "}
                    &amp;{" "}
                    <code className="rounded bg-zinc-100 px-1 py-0.5 dark:bg-zinc-800">FACEBOOK_PAGE_ACCESS_TOKEN</code>{" "}
                    (or Meta App keys) in{" "}
                    <code className="rounded bg-zinc-100 px-1 py-0.5 dark:bg-zinc-800">.env.local</code>.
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
                <span>Setup Checklist (.env.local)</span>
                {checklistOpen ? (
                  <ChevronUp className="h-4 w-4 text-zinc-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-zinc-400" />
                )}
              </button>
              {checklistOpen ? (
                <div className="space-y-2.5 border-t border-zinc-200 px-4 py-3 text-xs text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
                  <div className="flex items-center justify-between">
                    <code>FACEBOOK_APP_ID</code>
                    <Badge variant={data?.envCheck.appId ? "success" : "neutral"}>
                      {data?.envCheck.appId ? "Set" : "Missing"}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <code>FACEBOOK_APP_SECRET</code>
                    <Badge variant={data?.envCheck.appSecret ? "success" : "neutral"}>
                      {data?.envCheck.appSecret ? "Set" : "Missing"}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <code>FACEBOOK_PAGE_ID</code>
                    <Badge variant={data?.envCheck.pageId ? "success" : "neutral"}>
                      {data?.envCheck.pageId ? "Set" : "Missing"}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <code>FACEBOOK_PAGE_ACCESS_TOKEN</code>
                    <Badge variant={data?.envCheck.pageAccessToken ? "success" : "neutral"}>
                      {data?.envCheck.pageAccessToken ? "Set" : "Missing"}
                    </Badge>
                  </div>
                  <p className="border-t border-zinc-200 pt-2.5 text-[11px] leading-relaxed dark:border-zinc-800">
                    OAuth Callback URI: <code>{data?.redirectUri}</code>
                  </p>
                </div>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : (
        /* Connected Facebook Page Workspace (Only rendered when connected === true in MongoDB) */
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
                  <span className="flex h-12 w-12 items-center justify-center rounded-full border border-zinc-200 bg-zinc-100 text-blue-500 dark:border-zinc-800 dark:bg-zinc-900">
                    <Share2 className="h-5 w-5" />
                  </span>
                )}
                <div>
                  <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                    {data?.account?.accountName}
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {data?.account?.handle} ·{" "}
                    {(data?.account?.followersCount ?? 0).toLocaleString()} followers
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
                  const fbChan = channels.find((c) => c.platform === "facebook");
                  if (!fbChan) return null;
                  return (
                    <Button
                      variant="secondary"
                      size="icon"
                      title={`Settings for ${fbChan.accountName}`}
                      aria-label="Facebook Page settings"
                      onClick={() => openChannelSettings(fbChan)}
                    >
                      <Settings className="h-4 w-4" />
                    </Button>
                  );
                })()}
              </div>
            </CardContent>
          </Card>

          <Tabs<FacebookTab>
            value={tab}
            onChange={setTab}
            options={[
              {
                value: "reels",
                label: "Reels (9:16)",
                icon: <PlayCircle className="h-4 w-4" />,
                count: reels.length,
              },
              {
                value: "videos",
                label: "Videos",
                icon: <Film className="h-4 w-4" />,
                count: standardVideos.length,
              },
              {
                value: "scheduled",
                label: "Scheduled Posts",
                icon: <CalendarClock className="h-4 w-4" />,
                count: scheduled.length,
              },
            ]}
          />

          {(() => {
            const rows = tab === "reels" ? reels : tab === "videos" ? standardVideos : scheduled;
            if (rows.length === 0) {
              return (
                <EmptyState
                  icon={<Film className="h-5 w-5" />}
                  title="No Facebook Page items in this view"
                  description="Upload videos in Media Library to queue Reels (9:16) or Videos for your Facebook Page."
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
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Title</TableHead>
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
                            <TableCell className="text-xs">{formatDuration(v.durationSec)}</TableCell>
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
                </CardContent>
              </Card>
            );
          })()}
        </>
      )}
      <OtpConfirmModal
        open={disconnectOtpOpen}
        onClose={() => setDisconnectOtpOpen(false)}
        action="disconnect_channel"
        targetId="facebook"
        title="Disconnect Facebook Page?"
        description="Verify 6-digit Email OTP to disconnect this Facebook Page."
        confirmLabel="Verify & Disconnect"
        danger
        onVerified={handleDisconnectWithOtp}
      />
    </div>
  );
}

export default function FacebookPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center gap-2 p-6 text-xs text-zinc-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Loading Facebook Page workspace...</span>
        </div>
      }
    >
      <FacebookPageContent />
    </Suspense>
  );
}
