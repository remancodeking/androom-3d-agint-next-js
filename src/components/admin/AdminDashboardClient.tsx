"use client";

import {
  BarChart3,
  FileCode2,
  SearchCheck,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { AdminSearchConsoleClient } from "@/components/search-console/AdminSearchConsoleClient";
import { Badge, Tabs } from "@/components/ui";
import { SITE_CONFIG } from "@/config/siteConfig";
import type { GscConfigStatus } from "@/lib/google-search-console";
import { AdminAnalyticsTab } from "./AdminAnalyticsTab";
import { AdminSitemapApprovalsTab } from "./AdminSitemapApprovalsTab";
import { AdminUsersTab } from "./AdminUsersTab";

type AdminTab = "analytics" | "users" | "approvals" | "gsc";

export function AdminDashboardClient({
  initialGscConfig,
}: {
  initialGscConfig: GscConfigStatus;
}) {
  const [tab, setTab] = useState<AdminTab>("analytics");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.has("gsc_connected") || sp.has("gsc_error")) {
      setTab("gsc");
    }
  }, []);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-900 text-white dark:border-zinc-800 dark:bg-zinc-100 dark:text-zinc-950">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                {SITE_CONFIG.name} Admin Dashboard
              </h2>
              <Badge variant="info">Administrator</Badge>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Platform-wide analytics, user &amp; role governance, video sitemap approvals, and
              Google Search Console ({SITE_CONFIG.domain}).
            </p>
          </div>
        </div>
      </div>

      {/* Main Admin Tabs */}
      <Tabs<AdminTab>
        value={tab}
        onChange={setTab}
        options={[
          {
            value: "analytics",
            label: "System Analytics",
            icon: <BarChart3 className="h-4 w-4" />,
          },
          {
            value: "users",
            label: "Users & Roles",
            icon: <Users className="h-4 w-4" />,
          },
          {
            value: "approvals",
            label: "Sitemap Approvals",
            icon: <FileCode2 className="h-4 w-4" />,
          },
          {
            value: "gsc",
            label: "Search Console",
            icon: <SearchCheck className="h-4 w-4" />,
          },
        ]}
      />

      {tab === "analytics" ? (
        <AdminAnalyticsTab onJumpToApprovals={() => setTab("approvals")} />
      ) : null}
      {tab === "users" ? <AdminUsersTab /> : null}
      {tab === "approvals" ? <AdminSitemapApprovalsTab /> : null}
      {tab === "gsc" ? <AdminSearchConsoleClient initialConfig={initialGscConfig} /> : null}
    </div>
  );
}
