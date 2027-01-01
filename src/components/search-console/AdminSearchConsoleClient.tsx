"use client";

import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  ExternalLink,
  FileCode2,
  Globe,
  Link2,
  Loader2,
  MousePointerClick,
  Plus,
  RefreshCw,
  Search,
  SearchCheck,
  Send,
  Trash2,
  TrendingUp,
  Unlink,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { SITE_CONFIG } from "@/config/siteConfig";
import type { GscConfigStatus } from "@/lib/google-search-console";
import { cn, formatShortDate } from "@/lib/utils";

interface SitemapEntry {
  path: string;
  lastSubmitted?: string;
  lastDownloaded?: string;
  isPending?: boolean;
  warnings?: string;
  errors?: string;
}

interface AnalyticsResponse {
  ok: boolean;
  configured: boolean;
  error?: string;
  summary?: {
    clicks: number;
    impressions: number;
    ctr: number;
    position: number;
  };
  daily?: Array<{
    date: string;
    clicks: number;
    impressions: number;
    ctr: number;
    position: number;
  }>;
  topQueries?: Array<{
    query: string;
    clicks: number;
    impressions: number;
    ctr: number;
    position: number;
  }>;
  topPages?: Array<{
    page: string;
    clicks: number;
    impressions: number;
    ctr: number;
    position: number;
  }>;
}

interface InspectResult {
  inspectionUrl: string;
  resultLink?: string;
  indexStatus?: {
    verdict?: string;
    coverageState?: string;
    indexingState?: string;
    lastCrawlTime?: string;
    pageFetchState?: string;
    googleCanonical?: string;
    userCanonical?: string;
    crawledAs?: string;
    robotsTxtState?: string;
  } | null;
}

interface GscPropertyItem {
  id: string;
  siteUrl: string;
  label: string;
  defaultSitemapUrl: string;
  isPrimary: boolean;
}

export function AdminSearchConsoleClient({ initialConfig }: { initialConfig: GscConfigStatus }) {
  const [config, setConfig] = useState<GscConfigStatus>(initialConfig);
  const [properties, setProperties] = useState<GscPropertyItem[]>([
    {
      id: "default",
      siteUrl: initialConfig.siteUrl,
      label: `${SITE_CONFIG.name} Primary`,
      defaultSitemapUrl: initialConfig.defaultSitemapUrl,
      isPrimary: true,
    },
  ]);
  const [activeSiteUrl, setActiveSiteUrl] = useState(initialConfig.siteUrl);
  const [newPropSiteUrl, setNewPropSiteUrl] = useState("");
  const [newPropLabel, setNewPropLabel] = useState("");
  const [addingProp, setAddingProp] = useState(false);

  const [days, setDays] = useState<number>(28);
  const [loading, setLoading] = useState(true);
  const [sitemaps, setSitemaps] = useState<SitemapEntry[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Sitemap submit state
  const [sitemapUrl, setSitemapUrl] = useState(initialConfig.defaultSitemapUrl);
  const [submittingSitemap, setSubmittingSitemap] = useState(false);

  // URL Inspection state
  const [inspectUrl, setInspectUrl] = useState(`${SITE_CONFIG.siteUrl.replace(/\/+$/, "")}/`);
  const [inspecting, setInspecting] = useState(false);
  const [inspectResult, setInspectResult] = useState<InspectResult | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);

  const showNotice = useCallback((type: "success" | "error", text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 6000);
  }, []);

  // Check OAuth callback query params
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const err = sp.get("gsc_error");
    const ok = sp.get("gsc_connected");
    if (err) {
      showNotice("error", err);
    } else if (ok === "1") {
      showNotice("success", "Google Search Console connected and verified sites synced!");
    }
  }, [showNotice]);

  const handleDisconnectOAuth = async () => {
    setDisconnecting(true);
    try {
      const res = await fetch("/api/admin/search-console/oauth/disconnect", { method: "POST" });
      if (res.ok) {
        showNotice("success", "Disconnected Google Search Console OAuth.");
        await loadProperties();
        await loadData();
      }
    } finally {
      setDisconnecting(false);
    }
  };

  const loadProperties = useCallback(async () => {
    const res = await fetch("/api/admin/search-console/properties", { cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as {
        config?: GscConfigStatus;
        properties?: GscPropertyItem[];
      };
      if (json.config) setConfig(json.config);
      if (json.properties && json.properties.length > 0) {
        setProperties(json.properties);
      }
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    const siteParam = encodeURIComponent(activeSiteUrl);
    try {
      const [smRes, anRes] = await Promise.all([
        fetch(`/api/admin/search-console/sitemaps?siteUrl=${siteParam}`, { cache: "no-store" }),
        fetch(`/api/admin/search-console/analytics?days=${days}&siteUrl=${siteParam}`, {
          cache: "no-store",
        }),
      ]);

      const smJson = (await smRes.json().catch(() => ({}))) as {
        config?: GscConfigStatus;
        sitemaps?: SitemapEntry[];
        error?: string;
      };
      const anJson = (await anRes.json().catch(() => ({}))) as AnalyticsResponse & {
        config?: GscConfigStatus;
      };

      if (smJson.config) setConfig(smJson.config);
      if (smJson.sitemaps) setSitemaps(smJson.sitemaps);
      setAnalytics(anJson);

      const err = smJson.error || anJson.error;
      if (err) setApiError(err);
    } finally {
      setLoading(false);
    }
  }, [days, activeSiteUrl]);

  useEffect(() => {
    void loadProperties();
  }, [loadProperties]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAddProperty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPropSiteUrl.trim()) return;
    setAddingProp(true);
    try {
      const res = await fetch("/api/admin/search-console/properties", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteUrl: newPropSiteUrl.trim(),
          label: newPropLabel.trim() || newPropSiteUrl.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        property?: GscPropertyItem;
      };
      if (!res.ok || !json.property) {
        showNotice("error", json.error || "Could not add Search Console property.");
        return;
      }
      setNewPropSiteUrl("");
      setNewPropLabel("");
      setActiveSiteUrl(json.property.siteUrl);
      setSitemapUrl(json.property.defaultSitemapUrl);
      showNotice("success", `Added Search Console property ${json.property.siteUrl}`);
      await loadProperties();
    } finally {
      setAddingProp(false);
    }
  };

  const handleDeleteProperty = async (id: string) => {
    const res = await fetch(`/api/admin/search-console/properties?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      showNotice("success", "Removed property.");
      await loadProperties();
    }
  };

  const handleSubmitSitemap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sitemapUrl.trim()) return;
    setSubmittingSitemap(true);
    try {
      const res = await fetch("/api/admin/search-console/sitemaps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feedpath: sitemapUrl.trim(), siteUrl: activeSiteUrl }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string; feedpath?: string };
      if (!res.ok) {
        showNotice("error", json.error || "Failed to submit sitemap.");
        return;
      }
      showNotice("success", `Submitted sitemap: ${json.feedpath || sitemapUrl}`);
      await loadData();
    } finally {
      setSubmittingSitemap(false);
    }
  };

  const handleInspectUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectUrl.trim()) return;
    setInspecting(true);
    setInspectResult(null);
    try {
      const res = await fetch("/api/admin/search-console/inspect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: inspectUrl.trim(), siteUrl: activeSiteUrl }),
      });
      const json = (await res.json().catch(() => ({}))) as InspectResult & { error?: string };
      if (!res.ok) {
        showNotice("error", json.error || "URL inspection failed.");
        return;
      }
      setInspectResult(json);
    } finally {
      setInspecting(false);
    }
  };

  const summary = analytics?.summary ?? { clicks: 0, impressions: 0, ctr: 0, position: 0 };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-sky-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-sky-400">
            <SearchCheck className="h-5 w-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                Google Search Console
              </h2>
              <Badge variant="info">Admin Only</Badge>
              <Badge variant={config.configured ? "success" : "warning"}>
                {config.authMode === "oauth"
                  ? `Google OAuth Connected${config.connectedEmail ? ` (${config.connectedEmail})` : ""}`
                  : config.authMode === "service_account"
                    ? "Service Account Connected"
                    : "Not Connected Yet"}
              </Badge>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Active Property: <span className="font-mono">{activeSiteUrl}</span> · Live XML sitemap at{" "}
              <a
                href="/sitemap.xml"
                target="_blank"
                rel="noreferrer"
                className="underline hover:text-zinc-900 dark:hover:text-zinc-100"
              >
                /sitemap.xml
              </a>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!config.configured && config.oauthReady ? (
            <a href="/api/admin/search-console/oauth/connect">
              <Button size="sm">
                <Link2 className="h-4 w-4" />
                <span>Connect with Google</span>
              </Button>
            </a>
          ) : config.authMode === "oauth" ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={disconnecting}
              onClick={() => void handleDisconnectOAuth()}
            >
              {disconnecting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Unlink className="h-3.5 w-3.5" />
              )}
              <span>Disconnect</span>
            </Button>
          ) : null}
          <select
            aria-label="Select Search Console property"
            value={activeSiteUrl}
            onChange={(e) => {
              const next = e.target.value;
              setActiveSiteUrl(next);
              const found = properties.find((p) => p.siteUrl === next);
              if (found?.defaultSitemapUrl) setSitemapUrl(found.defaultSitemapUrl);
            }}
            className="h-9 max-w-[220px] rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
          >
            {properties.map((p) => (
              <option key={p.id} value={p.siteUrl}>
                {p.label} ({p.siteUrl})
              </option>
            ))}
          </select>
          <select
            aria-label="Date range"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
          >
            <option value={7}>Last 7 days</option>
            <option value={28}>Last 28 days</option>
            <option value={90}>Last 90 days</option>
          </select>
          <Button variant="secondary" size="sm" disabled={loading} onClick={() => void loadData()}>
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* Domain & Property Configuration Card */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Configured Domains &amp; Properties</CardTitle>
          <CardDescription>
            Manage Google Search Console domain properties (e.g. <span className="font-mono">sc-domain:vidbrix.com</span> or <span className="font-mono">https://vidbrix.com/</span>)
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <form onSubmit={handleAddProperty} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <Input
                value={newPropSiteUrl}
                onChange={(e) => setNewPropSiteUrl(e.target.value)}
                placeholder="sc-domain:vidbrix.com or https://vidbrix.com/"
                disabled={addingProp}
              />
            </div>
            <div className="sm:col-span-4">
              <Input
                value={newPropLabel}
                onChange={(e) => setNewPropLabel(e.target.value)}
                placeholder="Label (optional)"
                disabled={addingProp}
              />
            </div>
            <div className="sm:col-span-3">
              <Button type="submit" size="sm" disabled={addingProp || !newPropSiteUrl.trim()} className="h-9 w-full">
                {addingProp ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                <span>Add Property</span>
              </Button>
            </div>
          </form>

          <div className="flex flex-wrap gap-2">
            {properties.map((p) => (
              <div
                key={p.id}
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs",
                  activeSiteUrl === p.siteUrl
                    ? "border-sky-500 bg-sky-50/70 text-sky-900 dark:border-sky-500/60 dark:bg-sky-500/10 dark:text-sky-200"
                    : "border-zinc-200 bg-white text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300",
                )}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveSiteUrl(p.siteUrl);
                    if (p.defaultSitemapUrl) setSitemapUrl(p.defaultSitemapUrl);
                  }}
                  className="font-mono text-[11px] font-medium cursor-pointer"
                >
                  {p.siteUrl}
                </button>
                {p.id !== "default" && !p.isPrimary ? (
                  <button
                    type="button"
                    onClick={() => void handleDeleteProperty(p.id)}
                    aria-label={`Remove ${p.siteUrl}`}
                    className="text-zinc-400 hover:text-red-500 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Setup Banner when neither OAuth nor Service Account is connected */}
      {!config.configured ? (
        <Card className="border-amber-200 bg-amber-50/60 dark:border-amber-500/30 dark:bg-amber-500/5">
          <CardContent className="space-y-3 p-4 text-xs text-amber-900 dark:text-amber-200">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <p className="font-semibold">
                  Connect Google Search Console for {SITE_CONFIG.domain}
                </p>
                <p className="leading-relaxed">
                  {config.oauthReady
                    ? "Your Google Cloud OAuth credentials are already configured! Click Connect with Google to authorize Search Console using your existing Google Cloud project and callback URL."
                    : "Connect via Google OAuth or add a Service Account (GSC_CLIENT_EMAIL & GSC_PRIVATE_KEY) in agent-app/.env.local and restart the server."}
                </p>
              </div>
              {config.oauthReady ? (
                <a href="/api/admin/search-console/oauth/connect" className="shrink-0">
                  <Button size="sm">
                    <Link2 className="h-4 w-4" />
                    <span>Connect with Google</span>
                  </Button>
                </a>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
              <span className="font-medium">Or Service Account in .env.local (restart server after editing):</span>
              <Badge variant={config.clientEmailConfigured ? "success" : "warning"}>
                GSC_CLIENT_EMAIL
              </Badge>
              <Badge variant={config.privateKeyConfigured ? "success" : "warning"}>
                GSC_PRIVATE_KEY
              </Badge>
              <Badge variant="neutral">GSC_SITE_URL={config.siteUrl}</Badge>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {apiError ? (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{apiError}</span>
        </div>
      ) : null}

      {notice ? (
        <div
          className={cn(
            "flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs",
            notice.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
              : "border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300",
          )}
        >
          {notice.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      ) : null}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span>Total Clicks</span>
              <MousePointerClick className="h-4 w-4 text-sky-500" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-zinc-950 dark:text-zinc-50">
              {loading ? "—" : summary.clicks.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">Last {days} days</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span>Impressions</span>
              <BarChart3 className="h-4 w-4 text-emerald-500" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-zinc-950 dark:text-zinc-50">
              {loading ? "—" : summary.impressions.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">Google Search appearances</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span>Average CTR</span>
              <TrendingUp className="h-4 w-4 text-amber-500" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-zinc-950 dark:text-zinc-50">
              {loading ? "—" : `${summary.ctr}%`}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">Click-through rate</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span>Avg Position</span>
              <Globe className="h-4 w-4 text-indigo-500" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-zinc-950 dark:text-zinc-50">
              {loading ? "—" : summary.position > 0 ? summary.position.toFixed(1) : "—"}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">Mean search rank</p>
          </CardContent>
        </Card>
      </div>

      {/* Sitemap Submission + URL Inspection */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <FileCode2 className="h-4 w-4 text-sky-500" />
              <CardTitle className="text-sm">Sitemap Management</CardTitle>
            </div>
            <CardDescription>
              Submit or refresh {SITE_CONFIG.name}&apos;s dynamic XML sitemap in Google Search Console.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleSubmitSitemap} className="flex flex-col gap-2 sm:flex-row">
              <div className="flex-1">
                <Input
                  value={sitemapUrl}
                  onChange={(e) => setSitemapUrl(e.target.value)}
                  placeholder="https://vidbrix.com/sitemap.xml"
                  disabled={submittingSitemap || !config.configured}
                />
              </div>
              <Button
                type="submit"
                size="sm"
                disabled={submittingSitemap || !config.configured}
                className="sm:h-9"
              >
                {submittingSitemap ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                <span>Submit Sitemap</span>
              </Button>
            </form>

            {sitemaps.length === 0 ? (
              <p className="rounded-lg border border-dashed border-zinc-200 py-5 text-center text-xs text-zinc-500 dark:border-zinc-800">
                {config.configured
                  ? "No sitemaps submitted to this property yet."
                  : "Connect Search Console credentials to view submitted sitemaps."}
              </p>
            ) : (
              <div className="space-y-2">
                {sitemaps.map((sm) => {
                  const warnCount = Number(sm.warnings || 0);
                  const errCount = Number(sm.errors || 0);
                  return (
                    <div
                      key={sm.path}
                      className="flex flex-col gap-2 rounded-lg border border-zinc-200 px-3 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="truncate font-mono font-medium text-zinc-900 dark:text-zinc-100">
                          {sm.path}
                        </p>
                        <p className="text-[10px] text-zinc-500">
                          {sm.lastSubmitted
                            ? `Submitted ${formatShortDate(sm.lastSubmitted)}`
                            : "Submitted"}
                          {sm.lastDownloaded
                            ? ` · Last downloaded ${formatShortDate(sm.lastDownloaded)}`
                            : " · Not downloaded yet"}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {warnCount > 0 ? (
                          <Badge variant="warning">{warnCount} warnings</Badge>
                        ) : null}
                        {errCount > 0 ? (
                          <Badge variant="danger">{errCount} errors</Badge>
                        ) : null}
                        <Badge variant={sm.isPending ? "warning" : "success"}>
                          {sm.isPending ? "Pending" : "Indexed"}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Search className="h-4 w-4 text-emerald-500" />
              <CardTitle className="text-sm">URL Inspection</CardTitle>
            </div>
            <CardDescription>
              Check Google indexing verdict, crawl timestamp, and canonical URL for any page.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleInspectUrl} className="flex flex-col gap-2 sm:flex-row">
              <div className="flex-1">
                <Input
                  value={inspectUrl}
                  onChange={(e) => setInspectUrl(e.target.value)}
                  placeholder="https://vidbrix.com/watch/..."
                  disabled={inspecting || !config.configured}
                />
              </div>
              <Button
                type="submit"
                size="sm"
                variant="secondary"
                disabled={inspecting || !config.configured}
                className="sm:h-9"
              >
                {inspecting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <SearchCheck className="h-4 w-4" />
                )}
                <span>Inspect</span>
              </Button>
            </form>

            {inspectResult ? (
              <div className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 text-xs dark:border-zinc-800 dark:bg-zinc-900/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                    Verdict: {inspectResult.indexStatus?.verdict || "UNKNOWN"}
                  </span>
                  {inspectResult.resultLink ? (
                    <a
                      href={inspectResult.resultLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-600 hover:underline dark:text-sky-400"
                    >
                      <span>Open in GSC</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : null}
                </div>
                <p className="text-zinc-600 dark:text-zinc-400">
                  Coverage: {inspectResult.indexStatus?.coverageState || "—"}
                </p>
                <p className="text-zinc-600 dark:text-zinc-400">
                  Indexing: {inspectResult.indexStatus?.indexingState || "—"} · Robots:{" "}
                  {inspectResult.indexStatus?.robotsTxtState || "—"}
                </p>
                {inspectResult.indexStatus?.lastCrawlTime ? (
                  <p className="text-zinc-500">
                    Last Crawled: {formatShortDate(inspectResult.indexStatus.lastCrawlTime)}
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-zinc-200 py-5 text-center text-xs text-zinc-500 dark:border-zinc-800">
                Enter any {SITE_CONFIG.domain} watch, Shorts, or channel URL to inspect its Google
                index status.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Daily Search Performance Chart */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Search Performance Trend</CardTitle>
          <CardDescription>Daily organic clicks and impressions on {config.siteUrl}</CardDescription>
        </CardHeader>
        <CardContent>
          {analytics?.daily && analytics.daily.length > 0 ? (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={analytics.daily} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.16)" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(d: string) => d.slice(5)}
                    tick={{ fontSize: 10, fill: "#71717a" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis tick={{ fontSize: 10, fill: "#71717a" }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#09090b",
                      border: "1px solid #27272a",
                      borderRadius: "8px",
                      fontSize: "12px",
                      color: "#f4f4f5",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="impressions"
                    name="Impressions"
                    stroke="#0ea5e9"
                    fill="#0ea5e9"
                    fillOpacity={0.14}
                  />
                  <Area
                    type="monotone"
                    dataKey="clicks"
                    name="Clicks"
                    stroke="#10b981"
                    fill="#10b981"
                    fillOpacity={0.22}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-10 text-center text-xs text-zinc-500">
              No Search Analytics data returned yet for this period.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Top Queries & Top Pages */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Top Search Queries</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {analytics?.topQueries && analytics.topQueries.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Query</TableHead>
                    <TableHead className="text-right">Clicks</TableHead>
                    <TableHead className="text-right">Impr.</TableHead>
                    <TableHead className="text-right">Pos.</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {analytics.topQueries.map((row) => (
                    <TableRow key={row.query}>
                      <TableCell className="max-w-[200px] truncate text-xs font-medium">
                        {row.query}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">{row.clicks}</TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        {row.impressions}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">{row.position}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="py-8 text-center text-xs text-zinc-500">No search queries recorded yet.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Top Indexed Pages</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {analytics?.topPages && analytics.topPages.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Page</TableHead>
                    <TableHead className="text-right">Clicks</TableHead>
                    <TableHead className="text-right">Impr.</TableHead>
                    <TableHead className="text-right">CTR</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {analytics.topPages.map((row) => (
                    <TableRow key={row.page}>
                      <TableCell className="max-w-[220px] truncate font-mono text-[11px]">
                        {row.page}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">{row.clicks}</TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        {row.impressions}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">{row.ctr}%</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="py-8 text-center text-xs text-zinc-500">No indexed pages recorded yet.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
