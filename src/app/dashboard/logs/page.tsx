import { Activity } from "lucide-react";
import { ActivityLogsPanel } from "@/components/logs/ActivityLogsPanel";

export default function LogsPage() {
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
          <Activity className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Activity &amp; Upload Logs
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Audit trail of API key uploads, scheduled publishes, automatic retries, token refreshes,
            and OTP actions.
          </p>
        </div>
      </div>

      <ActivityLogsPanel />
    </div>
  );
}
