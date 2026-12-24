"use client";

import { Activity, KeyRound, Loader2, RefreshCw, Shield, User as UserIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useChannelContext } from "@/components/channels/ChannelContext";
import { TabDataActions } from "@/components/shared/TabDataActions";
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
} from "@/components/ui";
import { cn, formatShortDate } from "@/lib/utils";

interface ActivityLogRow {
  id: string;
  source: "api_key" | "dashboard" | "system";
  apiKeyName: string;
  action: string;
  platform: string;
  channelId: string;
  channelName: string;
  videoTitle: string;
  jobId: string;
  status: "success" | "failed" | "processing" | "dry_run";
  reason: string;
  createdAt: string;
}

export function ActivityLogsPanel() {
  const { channels } = useChannelContext();
  const [logs, setLogs] = useState<ActivityLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [channelFilter, setChannelFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sourceFilter, setSourceFilter] = useState<string>("all");

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        channelId: channelFilter,
        status: statusFilter,
        source: sourceFilter,
        limit: "80",
      });
      const res = await fetch(`/api/logs?${params.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as { logs?: ActivityLogRow[] };
        setLogs(json.logs || []);
      }
    } finally {
      setLoading(false);
    }
  }, [channelFilter, statusFilter, sourceFilter]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-col gap-3 p-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by channel"
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
            >
              <option value="all">Channel: All</option>
              {channels.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.accountName} ({c.platform})
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
            >
              <option value="all">Status: All</option>
              <option value="success">Success</option>
              <option value="failed">Failed</option>
              <option value="processing">Processing</option>
              <option value="dry_run">Dry Run</option>
            </select>

            <select
              aria-label="Filter by source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
            >
              <option value="all">Source: All</option>
              <option value="api_key">API Key</option>
              <option value="dashboard">Dashboard</option>
              <option value="system">System Queue</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <TabDataActions
              tabKey="logs"
              tabLabel="Activity & Scheduling Logs"
              getExportData={() => ({
                filters: { channelFilter, statusFilter, sourceFilter },
                totalLogs: logs.length,
                logs,
              })}
              disabled={loading}
            />
            <Button variant="secondary" size="sm" onClick={() => void loadLogs()} disabled={loading}>
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
              <span>Refresh</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <Card>
          <CardContent className="flex items-center justify-center gap-2 py-12 text-xs text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading activity logs...</span>
          </CardContent>
        </Card>
      ) : logs.length === 0 ? (
        <EmptyState
          icon={<Activity className="h-5 w-5" />}
          title="No activity logs recorded yet"
          description="Every API key upload, publish, retry, token refresh, auto-cleanup, and OTP action will appear here."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            {/* Mobile Responsive Cards (100% Desktop Parity including Details/Reason) */}
            <div className="divide-y divide-zinc-100 md:hidden dark:divide-zinc-800/80">
              {logs.map((row) => (
                <div key={row.id} className="space-y-1.5 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {row.source === "api_key" ? (
                        <KeyRound className="h-3.5 w-3.5 shrink-0 text-sky-500" />
                      ) : row.source === "system" ? (
                        <Shield className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      ) : (
                        <UserIcon className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                      )}
                      <span className="truncate text-xs font-semibold capitalize text-zinc-900 dark:text-zinc-100">
                        {row.action.replace("_", " ")}
                      </span>
                    </div>
                    <Badge
                      variant={
                        row.status === "success"
                          ? "success"
                          : row.status === "failed"
                            ? "danger"
                            : row.status === "dry_run"
                              ? "info"
                              : "warning"
                      }
                      className="shrink-0 capitalize"
                    >
                      {row.status.replace("_", " ")}
                    </Badge>
                  </div>
                  <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                    {row.videoTitle || "—"}
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {row.channelName || row.platform} ·{" "}
                    {row.source === "api_key"
                      ? `API Key: ${row.apiKeyName || "Automation"}`
                      : row.source === "system"
                        ? "System Queue"
                        : "Dashboard"}{" "}
                    · {formatShortDate(row.createdAt)}
                  </p>
                  {row.reason ? (
                    <p className="rounded bg-zinc-50 px-2 py-1 text-[11px] leading-relaxed text-zinc-600 dark:bg-zinc-900/70 dark:text-zinc-300">
                      {row.reason}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Actor &amp; Action</TableHead>
                    <TableHead>Video &amp; Channel</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Details</TableHead>
                    <TableHead className="text-right">Timestamp</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logs.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {row.source === "api_key" ? (
                            <KeyRound className="h-3.5 w-3.5 shrink-0 text-sky-500" />
                          ) : row.source === "system" ? (
                            <Shield className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                          ) : (
                            <UserIcon className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                          )}
                          <div>
                            <p className="text-xs font-semibold capitalize text-zinc-900 dark:text-zinc-100">
                              {row.action.replace("_", " ")}
                            </p>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              {row.source === "api_key"
                                ? `API Key: ${row.apiKeyName || "Automation"}`
                                : row.source === "system"
                                  ? "System Queue"
                                  : "Dashboard"}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <p className="max-w-[220px] truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">
                          {row.videoTitle || "—"}
                        </p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {row.channelName || row.platform}
                        </p>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            row.status === "success"
                              ? "success"
                              : row.status === "failed"
                                ? "danger"
                                : row.status === "dry_run"
                                  ? "info"
                                  : "warning"
                          }
                          className="capitalize"
                        >
                          {row.status.replace("_", " ")}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-xs truncate text-xs text-zinc-600 dark:text-zinc-400">
                        {row.reason || "—"}
                      </TableCell>
                      <TableCell className="text-right text-xs text-zinc-500">
                        {formatShortDate(row.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
