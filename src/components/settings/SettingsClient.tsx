"use client";

import {
  Activity,
  CheckCircle2,
  KeyRound,
  Loader2,
  LogOut,
  MailCheck,
  Monitor,
  Moon,
  RefreshCw,
  Server,
  Shield,
  Sun,
  User as UserIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { ActivityLogsPanel } from "@/components/logs/ActivityLogsPanel";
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
  Tabs,
} from "@/components/ui";
import { SITE_CONFIG } from "@/config/siteConfig";
import { cn } from "@/lib/utils";
import { ApiAccessPanel } from "./ApiAccessPanel";

export interface EnvServiceStatus {
  id: string;
  name: string;
  description: string;
  envVars: string[];
  configured: boolean;
  optional?: boolean;
}

export interface SettingsClientProps {
  user: {
    name: string;
    email: string;
    role: string;
    emailVerified?: boolean;
  };
  r2BucketName?: string;
  envStatuses: EnvServiceStatus[];
}

type SettingsMainTab = "general" | "api-access" | "logs" | "environment";

export function SettingsClient({ user, r2BucketName = "androom-3d", envStatuses }: SettingsClientProps) {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [tab, setTab] = useState<SettingsMainTab>("general");
  const [loggingOut, setLoggingOut] = useState(false);
  const [verifyOtpOpen, setVerifyOtpOpen] = useState(false);
  const [emailVerified, setEmailVerified] = useState(Boolean(user.emailVerified));
  const [maintBusy, setMaintBusy] = useState(false);
  const [maintResult, setMaintResult] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.replace("/");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  };

  const handleRunMaintenance = async () => {
    setMaintBusy(true);
    setMaintResult(null);
    try {
      const res = await fetch("/api/system/maintenance", { method: "POST" });
      const json = (await res.json().catch(() => ({}))) as {
        refreshed?: number;
        refreshFailed?: number;
        cleanedAssets?: number;
      };
      if (res.ok) {
        setMaintResult(
          `Sweep complete: ${json.refreshed ?? 0} tokens refreshed, ${json.refreshFailed ?? 0} failed, ${json.cleanedAssets ?? 0} R2 MP4s cleaned.`,
        );
      }
    } finally {
      setMaintBusy(false);
    }
  };

  const activeTheme = mounted ? theme || "system" : "dark";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Settings, API Access &amp; Security
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Manage profile security, 6-digit Resend OTP, channel-bound automation API keys, logs, and
            server environment readiness.
          </p>
        </div>
        <TabDataActions
          tabKey="settings"
          tabLabel="Settings & Environment"
          getExportData={() => ({
            activeSubTab: tab,
            user: {
              name: user.name,
              role: user.role,
              emailVerified,
            },
            theme: activeTheme,
            services: envStatuses.map((s) => ({
              id: s.id,
              name: s.name,
              configured: s.configured,
              optional: Boolean(s.optional),
            })),
          })}
        />
      </div>

      <Tabs<SettingsMainTab>
        value={tab}
        onChange={setTab}
        options={[
          { value: "general", label: "General & Security", icon: <Shield className="h-3.5 w-3.5" /> },
          { value: "api-access", label: "API Access", icon: <KeyRound className="h-3.5 w-3.5" /> },
          { value: "logs", label: "Activity Logs", icon: <Activity className="h-3.5 w-3.5" /> },
          { value: "environment", label: "Environment", icon: <Server className="h-3.5 w-3.5" /> },
        ]}
      />

      {/* TAB 1: General & Security */}
      {tab === "general" ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Profile &amp; Security</CardTitle>
              <CardDescription>
                Authenticated admin account, Email OTP verification, and token maintenance
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-3.5 rounded-lg border border-zinc-200 bg-zinc-50 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/60">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
                  <UserIcon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {user.name}
                    </p>
                    <Badge variant="neutral" className="uppercase">
                      {user.role}
                    </Badge>
                    <Badge variant={emailVerified ? "success" : "warning"}>
                      {emailVerified ? "OTP Verified" : "Unverified"}
                    </Badge>
                  </div>
                  <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">{user.email}</p>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between rounded-lg border border-zinc-200 px-3.5 py-2.5 text-xs dark:border-zinc-800">
                  <span className="inline-flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
                    <Shield className="h-4 w-4 text-emerald-500" />
                    <span>AES-256-GCM Encrypted OAuth Tokens + Proactive Refresh</span>
                  </span>
                  <Badge variant="success">Active</Badge>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-zinc-200 px-3.5 py-2.5 text-xs dark:border-zinc-800">
                  <span className="inline-flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
                    <MailCheck className="h-4 w-4 text-sky-500" />
                    <span>6-Digit Resend Email OTP Protection</span>
                  </span>
                  {emailVerified ? (
                    <Badge variant="success">Verified</Badge>
                  ) : (
                    <Button variant="secondary" size="sm" onClick={() => setVerifyOtpOpen(true)}>
                      Verify Email
                    </Button>
                  )}
                </div>
              </div>

              {maintResult ? (
                <p className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300">
                  {maintResult}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {user.role === "admin" ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleRunMaintenance()}
                    disabled={maintBusy}
                  >
                    {maintBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <RefreshCw className="h-4 w-4" />
                    )}
                    <span>Run Token Refresh &amp; Cleanup Sweep</span>
                  </Button>
                ) : (
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Token refresh &amp; storage cleanup runs automatically.
                  </span>
                )}

                <Button variant="danger" size="sm" onClick={handleLogout} disabled={loggingOut}>
                  <LogOut className="h-4 w-4" />
                  <span>{loggingOut ? "Signing out..." : "Sign out"}</span>
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Appearance</CardTitle>
              <CardDescription>Choose how {SITE_CONFIG.name} looks on your device</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 gap-2.5">
                {[
                  { id: "light", label: "Light", icon: Sun },
                  { id: "dark", label: "Dark", icon: Moon },
                  { id: "system", label: "System", icon: Monitor },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const selected = activeTheme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTheme(opt.id)}
                      className={cn(
                        "flex flex-col items-center justify-center gap-2 rounded-lg border px-3 py-4 text-xs font-medium transition-colors cursor-pointer",
                        selected
                          ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                          : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-900",
                      )}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* TAB 2: API Access */}
      {tab === "api-access" ? (
        <ApiAccessPanel isAdmin={user.role === "admin"} r2BucketName={r2BucketName} />
      ) : null}

      {/* TAB 3: Activity Logs */}
      {tab === "logs" ? <ActivityLogsPanel /> : null}

      {/* TAB 4: Environment & API Keys Status */}
      {tab === "environment" ? (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-zinc-500" />
              <CardTitle>Environment &amp; API Keys Status</CardTitle>
            </div>
            <CardDescription>
              Read-only verification of server variables in{" "}
              <code className="rounded bg-zinc-100 px-1 py-0.5 dark:bg-zinc-800">
                agent-app/.env.local
              </code>
              . Raw secret values are never sent to the browser.
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-zinc-100 p-0 dark:divide-zinc-800/80">
            {envStatuses.map((svc) => (
              <div
                key={svc.id}
                className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {svc.name}
                    </p>
                    {svc.optional ? <Badge variant="neutral">Optional</Badge> : null}
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">{svc.description}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {svc.envVars.map((envName) => (
                      <code
                        key={envName}
                        className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[10px] text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400"
                      >
                        {envName}
                      </code>
                    ))}
                  </div>
                </div>
                <div className="shrink-0">
                  {svc.configured ? (
                    <Badge variant="success">
                      <CheckCircle2 className="h-3 w-3" />
                      <span>Configured</span>
                    </Badge>
                  ) : (
                    <Badge variant={svc.optional ? "neutral" : "warning"}>Not Set</Badge>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <OtpConfirmModal
        open={verifyOtpOpen}
        onClose={() => setVerifyOtpOpen(false)}
        action="account_verify"
        targetId="account"
        title="Verify Your Admin Email"
        description={`Confirm ownership of ${user.email} using a 6-digit Resend OTP code.`}
        confirmLabel="Verify Account"
        danger={false}
        onVerified={() => {
          setEmailVerified(true);
        }}
      />
    </div>
  );
}
