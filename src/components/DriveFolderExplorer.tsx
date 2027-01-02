"use client";

import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  Eye,
  FileCode2,
  FileJson,
  FileText,
  Folder,
  FolderOpen,
  Link2,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  Trash2,
  X,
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

export interface DriveExplorerItem {
  id: string;
  name: string;
  mimeType: string;
  isFolder: boolean;
  size: number | null;
  modifiedTime: string | null;
  webViewLink: string;
  protected: boolean;
  protectedReason: string | null;
}

interface DriveBreadcrumb {
  id: string;
  name: string;
}

interface FolderResponse {
  ok: boolean;
  currentFolder: { id: string; name: string; webViewLink: string };
  rootFolderId: string;
  breadcrumbs: DriveBreadcrumb[];
  items: DriveExplorerItem[];
  hasFullDriveScope?: boolean;
  error?: string;
}

interface FileDetail {
  id: string;
  name: string;
  mimeType: string;
  size: number | null;
  modifiedTime: string | null;
  webViewLink: string;
  protected: boolean;
  protectedReason: string | null;
  isBinary: boolean;
  content: string | null;
}

interface DriveFolderExplorerProps {
  refreshSignal?: number;
  onItemDeleted?: () => void;
}

function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileIcon(item: DriveExplorerItem) {
  if (item.isFolder) {
    return <Folder className="h-4 w-4 shrink-0 fill-amber-400/25 text-amber-500 dark:text-amber-400" />;
  }
  const lower = item.name.toLowerCase();
  if (lower.endsWith(".json")) {
    return <FileJson className="h-4 w-4 shrink-0 text-sky-500 dark:text-sky-400" />;
  }
  if (lower.endsWith(".txt") || lower.endsWith(".md")) {
    return <FileText className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />;
  }
  return <FileCode2 className="h-4 w-4 shrink-0 text-zinc-500 dark:text-zinc-400" />;
}

export function DriveFolderExplorer({
  refreshSignal = 0,
  onItemDeleted,
}: DriveFolderExplorerProps) {
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [breadcrumbs, setBreadcrumbs] = useState<DriveBreadcrumb[]>([]);
  const [items, setItems] = useState<DriveExplorerItem[]>([]);
  const [hasFullDriveScope, setHasFullDriveScope] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  // Copy feedback
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [copiedContent, setCopiedContent] = useState(false);

  // Deleting state
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // File viewer modal state
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerLoading, setViewerLoading] = useState(false);
  const [viewerError, setViewerError] = useState<string | null>(null);
  const [viewerFile, setViewerFile] = useState<FileDetail | null>(null);

  const loadFolder = useCallback(async (folderId?: string | null) => {
    setLoading(true);
    setError(null);
    try {
      const qs = folderId ? `?folderId=${encodeURIComponent(folderId)}` : "";
      const res = await fetch(`/api/google-drive/files${qs}`, { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as FolderResponse;
      if (!res.ok || !json.ok) {
        setError(json.error || "Failed to load Google Drive folder.");
        return;
      }
      setCurrentFolderId(json.currentFolder.id);
      setBreadcrumbs(json.breadcrumbs || []);
      setItems(json.items || []);
      if (typeof json.hasFullDriveScope === "boolean") {
        setHasFullDriveScope(json.hasFullDriveScope);
      }
      setSearchQuery("");
    } catch {
      setError("Network error while loading Google Drive folder.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFolder(currentFolderId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSignal]);

  const handleOpenFolder = (folderId: string) => {
    void loadFolder(folderId);
  };

  const handleGoUp = () => {
    if (breadcrumbs.length <= 1) return;
    const parent = breadcrumbs[breadcrumbs.length - 2];
    if (parent) void loadFolder(parent.id);
  };

  const handleCopyLink = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLinkId(id);
      window.setTimeout(() => {
        setCopiedLinkId((prev) => (prev === id ? null : prev));
      }, 1800);
    } catch {
      setError("Could not copy link to clipboard.");
    }
  };

  const handleCopyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedContent(true);
      window.setTimeout(() => setCopiedContent(false), 1800);
    } catch {
      setViewerError("Could not copy text to clipboard.");
    }
  };

  const handleOpenFile = async (item: DriveExplorerItem) => {
    setViewerOpen(true);
    setViewerLoading(true);
    setViewerError(null);
    setViewerFile(null);
    setCopiedContent(false);

    try {
      const res = await fetch(`/api/google-drive/files/${encodeURIComponent(item.id)}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        file?: FileDetail;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.file) {
        setViewerError(json.error || "Failed to load file contents.");
        return;
      }
      setViewerFile(json.file);
    } catch {
      setViewerError("Network error while loading file contents.");
    } finally {
      setViewerLoading(false);
    }
  };

  const handleDeleteItem = async (item: { id: string; name: string; isFolder?: boolean; protected: boolean }) => {
    if (item.protected) return;
    const kindLabel = item.isFolder ? "folder (and all files inside it)" : "file";
    const confirmed = window.confirm(
      `Move ${kindLabel} "${item.name}" to Google Drive Trash?`,
    );
    if (!confirmed) return;

    setDeletingId(item.id);
    setError(null);
    try {
      const res = await fetch(`/api/google-drive/files/${encodeURIComponent(item.id)}`, {
        method: "DELETE",
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error || `Failed to delete "${item.name}".`);
        return;
      }
      if (viewerFile?.id === item.id) {
        setViewerOpen(false);
        setViewerFile(null);
      }
      await loadFolder(currentFolderId);
      onItemDeleted?.();
    } catch {
      setError(`Network error while deleting "${item.name}".`);
    } finally {
      setDeletingId(null);
    }
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => item.name.toLowerCase().includes(q));
  }, [items, searchQuery]);

  const canGoUp = breadcrumbs.length > 1;

  return (
    <>
      <Card>
        <CardHeader className="space-y-3 border-b border-zinc-100 pb-4 dark:border-zinc-800/80">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <FolderOpen className="h-4 w-4 text-amber-500" />
                <span>AgentApp Workspace Explorer</span>
              </CardTitle>
              <CardDescription>
                Browse folders, view &amp; copy saved prompts or links. Core system folders and
                automation files (<code className="text-[11px]">state.json</code>,{" "}
                <code className="text-[11px]">commands.json</code>,{" "}
                <code className="text-[11px]">logs.json</code>) are protected from deletion.
              </CardDescription>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter in folder..."
                  className="h-8 w-44 rounded-lg border border-zinc-200 bg-white pl-8 pr-2.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-zinc-600 sm:w-52"
                />
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void loadFolder(currentFolderId)}
                disabled={loading}
                title="Refresh folder"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </div>

          {/* Breadcrumb navigation bar */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-zinc-50/80 px-2.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-zinc-900/60">
            <button
              type="button"
              onClick={handleGoUp}
              disabled={!canGoUp || loading}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zinc-600 transition hover:bg-zinc-200/70 disabled:opacity-35 dark:text-zinc-300 dark:hover:bg-zinc-800"
              title="Go up one folder"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <span className="mx-0.5 h-3.5 w-px bg-zinc-200 dark:bg-zinc-700" />
            {breadcrumbs.length === 0 ? (
              <span className="font-medium text-zinc-600 dark:text-zinc-300">AgentApp</span>
            ) : (
              breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <div key={crumb.id} className="flex items-center gap-1">
                    {idx > 0 ? (
                      <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
                    ) : null}
                    <button
                      type="button"
                      onClick={() => {
                        if (!isLast) handleOpenFolder(crumb.id);
                      }}
                      disabled={isLast || loading}
                      className={`rounded px-1.5 py-0.5 text-xs transition ${
                        isLast
                          ? "font-semibold text-zinc-950 dark:text-zinc-50"
                          : "font-medium text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                      }`}
                    >
                      {crumb.name}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {!hasFullDriveScope ? (
            <div className="m-4 flex flex-col gap-2.5 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  Your current Google Drive permission (<code className="font-mono">drive.file</code>) hides{" "}
                  <code>.txt</code> files uploaded manually or created by Gemini. Reconnect once to
                  view all files inside <code>AgentApp/</code>.
                </span>
              </div>
              <a href="/api/auth/google-drive/connect" className="shrink-0">
                <Button size="sm" variant="secondary" className="h-7 text-xs">
                  Grant Full Access
                </Button>
              </a>
            </div>
          ) : null}

          {error ? (
            <div className="m-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-zinc-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading folder contents...</span>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<FolderOpen className="h-5 w-5" />}
                title={searchQuery ? "No matching files or folders" : "This folder is empty"}
                description={
                  searchQuery
                    ? `Nothing matched "${searchQuery}" in this folder.`
                    : "Files or subfolders added here will appear automatically."
                }
              />
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
              {filteredItems.map((item) => {
                const isDeleting = deletingId === item.id;
                const isCopied = copiedLinkId === item.id;

                return (
                  <div
                    key={item.id}
                    className="group flex flex-col gap-2 px-4 py-2.5 transition hover:bg-zinc-50/90 dark:hover:bg-zinc-900/50 sm:flex-row sm:items-center sm:justify-between"
                  >
                    {/* Left: clickable folder/file name */}
                    <button
                      type="button"
                      onClick={() => {
                        if (item.isFolder) handleOpenFolder(item.id);
                        else void handleOpenFile(item);
                      }}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      {getFileIcon(item)}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-medium text-zinc-900 group-hover:text-sky-600 dark:text-zinc-100 dark:group-hover:text-sky-400">
                            {item.name}
                          </span>
                          {item.protected ? (
                            <span
                              title={item.protectedReason || "Protected from deletion"}
                              className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                            >
                              <Lock className="h-2.5 w-2.5" />
                              <span>Protected</span>
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                          <span>{item.isFolder ? "Folder" : formatBytes(item.size)}</span>
                          {item.modifiedTime ? (
                            <>
                              <span>·</span>
                              <span>Updated {formatShortDate(item.modifiedTime)}</span>
                            </>
                          ) : null}
                        </div>
                      </div>
                      {item.isFolder ? (
                        <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400 transition group-hover:translate-x-0.5 group-hover:text-zinc-600 dark:group-hover:text-zinc-200" />
                      ) : null}
                    </button>

                    {/* Right: contextual actions (NO delete button for protected items!) */}
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-7 sm:pl-0">
                      {!item.isFolder ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void handleOpenFile(item)}
                          className="h-7 px-2 text-[11px]"
                        >
                          <Eye className="h-3 w-3" />
                          <span>View</span>
                        </Button>
                      ) : null}

                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleCopyLink(item.id, item.webViewLink)}
                        className="h-7 px-2 text-[11px]"
                        title="Copy Google Drive link"
                      >
                        {isCopied ? (
                          <Check className="h-3 w-3 text-emerald-500" />
                        ) : (
                          <Link2 className="h-3 w-3" />
                        )}
                        <span>{isCopied ? "Copied" : "Copy Link"}</span>
                      </Button>

                      <a
                        href={item.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 text-[11px] font-medium text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        title="Open in Google Drive"
                      >
                        <ExternalLink className="h-3 w-3" />
                      </a>

                      {/* Delete button is ONLY rendered for non-protected items */}
                      {!item.protected ? (
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => void handleDeleteItem(item)}
                          disabled={isDeleting}
                          className="h-7 px-2 text-[11px]"
                          title={`Delete ${item.isFolder ? "folder" : "file"}`}
                        >
                          {isDeleting ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Trash2 className="h-3 w-3" />
                          )}
                          <span className="hidden sm:inline">Delete</span>
                        </Button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* File Viewer Modal (closes only via X button) */}
      {viewerOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="truncate text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                    {viewerFile?.name || "Loading file..."}
                  </h3>
                  {viewerFile?.protected ? (
                    <Badge variant="neutral" className="gap-1 text-[10px]">
                      <Lock className="h-2.5 w-2.5" />
                      <span>Protected</span>
                    </Badge>
                  ) : null}
                </div>
                {viewerFile ? (
                  <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                    {formatBytes(viewerFile.size)}
                    {viewerFile.modifiedTime
                      ? ` · Updated ${formatShortDate(viewerFile.modifiedTime)}`
                      : ""}
                  </p>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => {
                  setViewerOpen(false);
                  setViewerFile(null);
                }}
                className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                aria-label="Close file viewer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Action Toolbar */}
            {viewerFile ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 bg-zinc-50/70 px-5 py-2.5 dark:border-zinc-800/80 dark:bg-zinc-900/50">
                <div className="flex flex-wrap items-center gap-2">
                  {!viewerFile.isBinary && viewerFile.content !== null ? (
                    <Button
                      size="sm"
                      onClick={() => void handleCopyText(viewerFile.content || "")}
                      className="h-7 px-2.5 text-xs"
                    >
                      {copiedContent ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedContent ? "Copied Prompt!" : "Copy Text"}</span>
                    </Button>
                  ) : null}

                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleCopyLink(viewerFile.id, viewerFile.webViewLink)}
                    className="h-7 px-2.5 text-xs"
                  >
                    {copiedLinkId === viewerFile.id ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedLinkId === viewerFile.id ? "Link Copied!" : "Copy Link"}</span>
                  </Button>

                  <a
                    href={viewerFile.webViewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Button variant="secondary" size="sm" className="h-7 px-2.5 text-xs">
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Open in Drive</span>
                    </Button>
                  </a>
                </div>

                {/* Delete button strictly hidden for protected files */}
                {!viewerFile.protected ? (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() =>
                      void handleDeleteItem({
                        id: viewerFile.id,
                        name: viewerFile.name,
                        isFolder: false,
                        protected: viewerFile.protected,
                      })
                    }
                    disabled={deletingId === viewerFile.id}
                    className="h-7 px-2.5 text-xs"
                  >
                    {deletingId === viewerFile.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    <span>Delete File</span>
                  </Button>
                ) : null}
              </div>
            ) : null}

            {/* File Content Body */}
            <div className="flex-1 overflow-auto p-5">
              {viewerLoading ? (
                <div className="flex items-center justify-center gap-2 py-12 text-xs text-zinc-500">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Reading file from Google Drive...</span>
                </div>
              ) : viewerError ? (
                <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{viewerError}</span>
                </div>
              ) : viewerFile?.isBinary ? (
                <div className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
                  <p>This file is a binary or large file and cannot be previewed as plain text.</p>
                  <a
                    href={viewerFile.webViewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-flex items-center gap-1.5 font-medium text-sky-600 hover:underline dark:text-sky-400"
                  >
                    <span>Open in Google Drive</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              ) : (
                <pre className="whitespace-pre-wrap break-words rounded-xl border border-zinc-200 bg-zinc-50 p-4 font-mono text-xs leading-relaxed text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-200">
                  {viewerFile?.content || "(Empty file)"}
                </pre>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
