"use client";

import {
  AlertCircle,
  Check,
  Copy,
  Loader2,
  RefreshCw,
  ScrollText,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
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

interface DriveUnifiedLogRow {
  id: string;
  commandId: string;
  timestamp: string;
  action: string;
  platform: string;
  channel: string;
  videoId: string;
  status: "done" | "failed" | "processing" | "pending";
  result: string;
  error: string;
  source: "sheet" | "logs_json";
}

type LogFilter = "all" | "failed" | "done" | "gsc" | "facebook" | "youtube" | "vidbrix";

interface DriveLogsPanelProps {
  refreshSignal?: number;
}

const GSC_ACTIONS = new Set([
  "approve_video",
  "approve_indexing",
  "batch_approve_indexing",
  "submit_sitemap",
]);

export function DriveLogsPanel({ refreshSignal = 0 }: DriveLogsPanelProps) {
  const [logs, setLogs] = useState<DriveUnifiedLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<LogFilter>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/google-drive/logs", { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        logs?: DriveUnifiedLogRow[];
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setError(json.error || "Failed to load Google Drive logs.");
        return;
      }
      // Guarantee newest-first order on the client as well
      const sorted = [...(json.logs || [])].sort(
        (a, b) => (new Date(b.timestamp).getTime() || 0) - (new Date(a.timestamp).getTime() || 0),
      );
      setLogs(sorted);
    } catch {
      setError("Network error while loading Google Drive logs.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs, refreshSignal]);

  const handleCopyError = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1800);
    } catch {
      // ignore
    }
  };

  const filteredLogs = useMemo(() => {
    return logs.filter((row) => {
      if (filter === "all") return true;
      if (filter === "failed") return row.status === "failed";
      if (filter === "done") return row.status === "done";
      if (filter === "gsc") return GSC_ACTIONS.has(row.action.toLowerCase());
      if (filter === "facebook") return row.platform.toLowerCase() === "facebook";
      if (filter === "youtube") return row.platform.toLowerCase() === "youtube";
      if (filter === "vidbrix") return row.platform.toLowerCase() === "vidbrix";
      return true;
    });
  }, [logs, filter]);

  const failedCount = useMemo(() => logs.filter((l) => l.status === "failed").length, [logs]);
  const doneCount = useMemo(() => logs.filter((l) => l.status === "done").length, [logs]);

  const filterPills: Array<{ id: LogFilter; label: string }> = [
    { id: "all", label: `All (${logs.length})` },
    { id: "failed", label: `Failed (${failedCount})` },
    { id: "done", label: `Done (${doneCount})` },
    { id: "gsc", label: "GSC / Indexing" },
    { id: "facebook", label: "Facebook" },
    { id: "youtube", label: "YouTube" },
    { id: "vidbrix", label: "Vidbrix" },
  ];

  return (
    <Card>
      <CardHeader className="space-y-3 border-b border-zinc-100 pb-4 dark:border-zinc-800/80">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <ScrollText className="h-4 w-4 text-sky-500" />
              <span>Automation Logs &amp; Command History</span>
            </CardTitle>
            <CardDescription>
              Live feed from <code>AgentApp/automation/logs.json</code> and{" "}
              <code>AgentApp_Commands</code> — sorted newest on top.
            </CardDescription>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadLogs()}
            disabled={loading}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh Logs</span>
          </Button>
        </div>

        {/* Filter pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {filterPills.map((pill) => {
            const active = filter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                  active
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                    : "border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      </CardHeader>

      <CardContent className="p-0">
        {error ? (
          <div className="m-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading latest logs...</span>
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<ScrollText className="h-5 w-5" />}
              title="No matching log entries"
              description="Executed commands and sync runs from AgentApp_Commands and logs.json will appear here, newest first."
            />
          </div>
        ) : (
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
            {filteredLogs.map((row) => {
              const isFailed = row.status === "failed";
              const statusVariant =
                row.status === "done"
                  ? "success"
                  : row.status === "failed"
                    ? "danger"
                    : "warning";

              return (
                <div
                  key={row.id}
                  className={`space-y-2 px-5 py-3.5 text-xs ${
                    isFailed ? "bg-red-50/50 dark:bg-red-500/5" : ""
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={statusVariant} className="uppercase text-[10px]">
                        {row.status}
                      </Badge>
                      <code className="rounded bg-zinc-100 px-1.5 py-0.5 font-semibold text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100">
                        {row.action}
                      </code>
                      <Badge variant="neutral" className="uppercase text-[10px]">
                        {row.platform || "system"}
                      </Badge>
                      {row.channel ? (
                        <span className="font-medium text-zinc-700 dark:text-zinc-300">
                          {row.channel}
                        </span>
                      ) : null}
                      {row.videoId ? (
                        <code className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          ID: {row.videoId}
                        </code>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                      {row.commandId ? (
                        <code className="hidden sm:inline">{row.commandId}</code>
                      ) : null}
                      <span>{formatShortDate(row.timestamp)}</span>
                    </div>
                  </div>

                  {row.result ? (
                    <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/80 px-3 py-2 font-mono text-[11px] break-all text-zinc-700 select-all dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-300">
                      {row.result}
                    </div>
                  ) : null}

                  {row.error ? (
                    <div className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300 sm:flex-row sm:items-start sm:justify-between">
                      <span className="font-mono break-words select-text">{row.error}</span>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleCopyError(row.id, row.error)}
                        className="h-6 shrink-0 px-2 text-[11px]"
                      >
                        {copiedId === row.id ? (
                          <Check className="h-3 w-3 text-emerald-500" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedId === row.id ? "Copied" : "Copy Error"}</span>
                      </Button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
