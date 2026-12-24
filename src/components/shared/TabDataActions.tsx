"use client";

import { Check, Download, FileText, Sparkles } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui";
import { cn, copyToClipboard } from "@/lib/utils";

export const URDU_AI_ANALYSIS_PROMPT =
  "نیچے دیے گئے تازہ ترین ڈیٹا کا تفصیلی تجزیہ کریں۔ بتائیں کہ ابھی کارکردگی کیسی چل رہی ہے، کون سی چیزیں اچھی جا رہی ہیں، کہاں مسئلہ یا کمی ہے، اور بہتر نتائج کے لیے اگلا بہترین قدم کیا ہونا چاہیے؟";

export interface TabDataActionsProps {
  /** Short slug used for exported filenames, e.g. "youtube", "media", "overview", "facebook", "tiktok", "logs", "settings" */
  tabKey: string;
  /** Human-readable section name included in reports */
  tabLabel: string;
  /** Returns live scoped JSON payload for ONLY the active tab */
  getExportData: () => Record<string, unknown>;
  /** Optional custom human-readable TXT formatter; falls back to clean structured key/value report */
  formatTxtReport?: (data: Record<string, unknown>) => string;
  /** Optional toast callback */
  onNotice?: (message: string) => void;
  disabled?: boolean;
  className?: string;
}

function getDateStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function triggerFileDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildDefaultTxtReport(tabLabel: string, data: Record<string, unknown>): string {
  const lines: string[] = [
    `AGENT STUDIO — ${tabLabel.toUpperCase()} REPORT`,
    `Generated: ${new Date().toISOString()}`,
    "=".repeat(52),
    "",
  ];

  const writeValue = (key: string, val: unknown, indent = 0) => {
    const pad = " ".repeat(indent);
    if (val === null || val === undefined) {
      lines.push(`${pad}${key}: —`);
      return;
    }
    if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
      lines.push(`${pad}${key}: ${String(val)}`);
      return;
    }
    if (Array.isArray(val)) {
      lines.push(`${pad}${key} (${val.length}):`);
      val.slice(0, 40).forEach((item, idx) => {
        if (item && typeof item === "object") {
          const obj = item as Record<string, unknown>;
          const summary = Object.entries(obj)
            .filter(([, v]) => typeof v !== "object" || v === null)
            .slice(0, 7)
            .map(([k, v]) => `${k}=${v ?? "—"}`)
            .join(" | ");
          lines.push(`${pad}  ${idx + 1}. ${summary}`);
        } else {
          lines.push(`${pad}  - ${String(item)}`);
        }
      });
      if (val.length > 40) {
        lines.push(`${pad}  ... (${val.length - 40} more items)`);
      }
      return;
    }
    if (typeof val === "object") {
      lines.push(`${pad}${key}:`);
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        writeValue(k, v, indent + 2);
      }
    }
  };

  for (const [key, val] of Object.entries(data)) {
    writeValue(key, val, 0);
  }

  return lines.join("\n");
}

export function TabDataActions({
  tabKey,
  tabLabel,
  getExportData,
  formatTxtReport,
  onNotice,
  disabled = false,
  className,
}: TabDataActionsProps) {
  const [copied, setCopied] = useState(false);

  const buildPayload = () => ({
    tab: tabKey,
    label: tabLabel,
    exportedAt: new Date().toISOString(),
    ...getExportData(),
  });

  const handleDownloadJson = () => {
    const payload = buildPayload();
    const filename = `${tabKey}-data-${getDateStamp()}.json`;
    triggerFileDownload(JSON.stringify(payload, null, 2), filename, "application/json;charset=utf-8");
    onNotice?.(`Downloaded ${filename}`);
  };

  const handleDownloadTxt = () => {
    const payload = buildPayload();
    const text = formatTxtReport
      ? formatTxtReport(payload)
      : buildDefaultTxtReport(tabLabel, payload);
    const filename = `${tabKey}-report-${getDateStamp()}.txt`;
    triggerFileDownload(text, filename, "text/plain;charset=utf-8");
    onNotice?.(`Downloaded ${filename}`);
  };

  const handleCopyAiPrompt = async () => {
    const payload = buildPayload();
    const combined = [
      URDU_AI_ANALYSIS_PROMPT,
      "",
      `--- ${tabLabel} Live Data (${getDateStamp()}) ---`,
      JSON.stringify(payload, null, 2),
    ].join("\n");

    const ok = await copyToClipboard(combined);
    if (ok) {
      setCopied(true);
      onNotice?.("Copied Urdu AI analysis prompt + live tab data!");
      setTimeout(() => setCopied(false), 2200);
    }
  };

  return (
    <div
      className={cn(
        "inline-flex flex-wrap items-center gap-1.5",
        className,
      )}
      role="group"
      aria-label={`${tabLabel} export and AI prompt tools`}
    >
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={disabled}
        onClick={handleDownloadJson}
        title={`Download ${tabLabel} live data as JSON`}
        className="h-8 px-2.5 text-xs"
      >
        <Download className="h-3.5 w-3.5" />
        <span>JSON</span>
      </Button>

      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={disabled}
        onClick={handleDownloadTxt}
        title={`Download ${tabLabel} human-readable TXT report`}
        className="h-8 px-2.5 text-xs"
      >
        <FileText className="h-3.5 w-3.5" />
        <span>TXT</span>
      </Button>

      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={disabled}
        onClick={() => void handleCopyAiPrompt()}
        title="Copy Urdu AI analysis prompt with this tab's live data"
        className={cn(
          "h-8 px-2.5 text-xs transition-colors",
          copied &&
            "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300",
        )}
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
        ) : (
          <Sparkles className="h-3.5 w-3.5" />
        )}
        <span>{copied ? "Copied!" : "AI Prompt (UR)"}</span>
      </Button>
    </div>
  );
}
