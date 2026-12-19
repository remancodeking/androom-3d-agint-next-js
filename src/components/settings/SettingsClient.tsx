"use client";

import {
  CheckCircle2,
  KeyRound,
  LogOut,
  Monitor,
  Moon,
  Shield,
  Sun,
  User as UserIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import { cn } from "@/lib/utils";

export interface EnvServiceStatus {
  id: string;
  name: string;
  description: string;
  envVars: string[];
  configured: boolean;
}

export interface SettingsClientProps {
  user: {
    name: string;
    email: string;
    role: string;
  };
  envStatuses: EnvServiceStatus[];
}

export function SettingsClient({ user, envStatuses }: SettingsClientProps) {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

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

  const activeTheme = mounted ? theme || "system" : "dark";

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
          Settings & Environment
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Manage your admin profile, appearance theme, and server-side API configuration status.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Profile & Session Card */}
        <Card>
          <CardHeader>
            <CardTitle>Profile & Security</CardTitle>
            <CardDescription>Authenticated admin account and session controls</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-3.5 rounded-lg border border-zinc-200 bg-zinc-50 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/60">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
                <UserIcon className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {user.name}
                  </p>
                  <Badge variant="neutral" className="uppercase">
                    {user.role}
                  </Badge>
                </div>
                <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">{user.email}</p>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-zinc-200 px-3.5 py-2.5 text-xs dark:border-zinc-800">
              <span className="inline-flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
                <Shield className="h-4 w-4 text-emerald-500" />
                <span>HttpOnly Access + Rotating Refresh JWT</span>
              </span>
              <Badge variant="success">Active</Badge>
            </div>

            <div className="flex justify-end pt-1">
              <Button variant="danger" size="sm" onClick={handleLogout} disabled={loggingOut}>
                <LogOut className="h-4 w-4" />
                <span>{loggingOut ? "Signing out..." : "Sign out"}</span>
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Appearance Card */}
        <Card>
          <CardHeader>
            <CardTitle>Appearance</CardTitle>
            <CardDescription>Choose how Agent Studio looks on your device</CardDescription>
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

      {/* Environment / API Keys Status (Read-Only, NEVER Exposes Secrets) */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-zinc-500" />
            <CardTitle>Environment & API Keys Status</CardTitle>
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
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{svc.name}</p>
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
                  <Badge variant="neutral">Not Set</Badge>
                )}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
