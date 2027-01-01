"use client";

import {
  AlertCircle,
  Ban,
  CheckCircle2,
  ExternalLink,
  Eye,
  Loader2,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { VideoThumbnail } from "@/components/shared/VideoThumbnail";
import {
  Badge,
  Button,
  Card,
  CardContent,
  Modal,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { cn, formatShortDate } from "@/lib/utils";

interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: "admin" | "user";
  accountStatus: "active" | "suspended";
  avatarUrl: string;
  channelsCount: number;
  videosCount: number;
  totalViews: number;
  createdAt: string;
  lastActiveAt: string;
  isSelf: boolean;
}

interface UserInspectDetail {
  user: {
    id: string;
    name: string;
    email: string;
    role: "admin" | "user";
    accountStatus: "active" | "suspended";
  };
  channels: Array<{
    id: string;
    handle: string;
    displayName: string;
    category: string;
    subscribersCount: number;
    avatarUrl: string;
  }>;
  videos: Array<{
    id: string;
    slug: string;
    title: string;
    videoType: "video" | "short";
    status: string;
    sitemapStatus: string;
    thumbnailUrl: string;
    videoUrl: string;
    viewsCount: number;
    channelName: string;
  }>;
}

export function AdminUsersTab() {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [adminCount, setAdminCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | "admin" | "user">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "suspended">("all");

  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Confirm Role / Suspend Modal
  const [confirmTarget, setConfirmTarget] = useState<{
    user: AdminUserRow;
    action: "make_admin" | "make_user" | "suspend" | "activate";
  } | null>(null);
  const [mutating, setMutating] = useState(false);

  // Inspect User Modal (Channels + Videos)
  const [inspecting, setInspecting] = useState<UserInspectDetail | null>(null);
  const [loadingInspect, setLoadingInspect] = useState(false);

  const showNotice = useCallback((type: "success" | "error", text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5500);
  }, []);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        q,
        role: roleFilter,
        status: statusFilter,
      });
      const res = await fetch(`/api/admin/users?${qs.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as { users?: AdminUserRow[]; adminCount?: number };
        setUsers(json.users || []);
        setAdminCount(json.adminCount ?? 0);
      }
    } finally {
      setLoading(false);
    }
  }, [q, roleFilter, statusFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadUsers();
    }, q ? 200 : 0);
    return () => clearTimeout(timer);
  }, [loadUsers, q]);

  const handleConfirmMutation = async () => {
    if (!confirmTarget) return;
    setMutating(true);
    try {
      const payload =
        confirmTarget.action === "make_admin"
          ? { role: "admin" }
          : confirmTarget.action === "make_user"
            ? { role: "user" }
            : confirmTarget.action === "suspend"
              ? { accountStatus: "suspended" }
              : { accountStatus: "active" };

      const res = await fetch(`/api/admin/users/${encodeURIComponent(confirmTarget.user.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showNotice("error", json.error || "Failed to update user.");
        return;
      }

      showNotice("success", `Updated ${confirmTarget.user.name} (${confirmTarget.user.email}).`);
      setConfirmTarget(null);
      await loadUsers();
    } finally {
      setMutating(false);
    }
  };

  const handleInspectUser = async (userId: string) => {
    setLoadingInspect(true);
    setInspecting(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as UserInspectDetail;
        setInspecting(json);
      }
    } finally {
      setLoadingInspect(false);
    }
  };

  return (
    <div className="space-y-4">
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

      {/* Filter Bar */}
      <Card>
        <CardContent className="flex flex-col gap-3 p-3.5 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search users by name or email..."
              className="h-9 w-full rounded-lg border border-zinc-200 bg-white pr-3 pl-9 text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by role"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as "all" | "admin" | "user")}
              className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
            >
              <option value="all">Role: All</option>
              <option value="admin">Admins Only ({adminCount})</option>
              <option value="user">Regular Users</option>
            </select>

            <select
              aria-label="Filter by account status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "all" | "active" | "suspended")}
              className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
            >
              <option value="all">Status: All</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>

            <Button variant="secondary" size="sm" disabled={loading} onClick={() => void loadUsers()}>
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Users Table */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-zinc-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading users...</span>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>User</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Channels</TableHead>
                    <TableHead className="text-right">Videos</TableHead>
                    <TableHead>Joined / Active</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="py-10 text-center text-xs text-zinc-500">
                        No users matched these filters.
                      </TableCell>
                    </TableRow>
                  ) : (
                    users.map((u) => {
                      const isSoleAdmin =
                        u.role === "admin" && u.accountStatus === "active" && adminCount <= 1;
                      return (
                        <TableRow key={u.id}>
                          <TableCell>
                            <div className="flex items-center gap-2.5">
                              {u.avatarUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={u.avatarUrl}
                                  alt={u.name}
                                  className="h-8 w-8 rounded-full object-cover"
                                />
                              ) : (
                                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-200 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                                  {(u.name || "U").slice(0, 1).toUpperCase()}
                                </span>
                              )}
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-zinc-950 dark:text-zinc-50">
                                  {u.name}{" "}
                                  {u.isSelf ? (
                                    <span className="text-[10px] font-normal text-sky-500">
                                      (You)
                                    </span>
                                  ) : null}
                                </p>
                                <p className="truncate text-[11px] text-zinc-500">{u.email}</p>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant={u.role === "admin" ? "info" : "neutral"}>
                              {u.role === "admin" ? (
                                <ShieldCheck className="h-3 w-3" />
                              ) : (
                                <Shield className="h-3 w-3" />
                              )}
                              <span className="capitalize">{u.role}</span>
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant={u.accountStatus === "suspended" ? "danger" : "success"}>
                              {u.accountStatus === "suspended" ? "Suspended" : "Active"}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">
                            {u.channelsCount}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">
                            {u.videosCount}
                          </TableCell>
                          <TableCell className="text-[11px] text-zinc-500">
                            <p>Joined {formatShortDate(u.createdAt)}</p>
                            <p className="text-[10px]">Active {formatShortDate(u.lastActiveAt)}</p>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex items-center justify-end gap-1">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => void handleInspectUser(u.id)}
                                title="Inspect user channels & videos"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">View</span>
                              </Button>

                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={isSoleAdmin && u.role === "admin"}
                                title={
                                  isSoleAdmin
                                    ? "Cannot demote the last active admin"
                                    : u.role === "admin"
                                      ? "Demote to regular user"
                                      : "Promote to admin"
                                }
                                onClick={() =>
                                  setConfirmTarget({
                                    user: u,
                                    action: u.role === "admin" ? "make_user" : "make_admin",
                                  })
                                }
                              >
                                <ShieldCheck className="h-3.5 w-3.5" />
                                <span>{u.role === "admin" ? "Set User" : "Set Admin"}</span>
                              </Button>

                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={u.isSelf || isSoleAdmin}
                                className={
                                  u.accountStatus === "suspended"
                                    ? "text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400"
                                    : "text-red-600 hover:bg-red-50 dark:text-red-400"
                                }
                                onClick={() =>
                                  setConfirmTarget({
                                    user: u,
                                    action:
                                      u.accountStatus === "suspended" ? "activate" : "suspend",
                                  })
                                }
                              >
                                {u.accountStatus === "suspended" ? (
                                  <UserCheck className="h-3.5 w-3.5" />
                                ) : (
                                  <Ban className="h-3.5 w-3.5" />
                                )}
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Role / Status Confirmation Modal */}
      <Modal
        open={Boolean(confirmTarget)}
        onClose={() => !mutating && setConfirmTarget(null)}
        title={
          confirmTarget?.action === "make_admin"
            ? "Grant Administrator Role?"
            : confirmTarget?.action === "make_user"
              ? "Remove Administrator Role?"
              : confirmTarget?.action === "suspend"
                ? "Suspend User Account?"
                : "Reactivate User Account?"
        }
        description={
          confirmTarget
            ? `Account: ${confirmTarget.user.name} (${confirmTarget.user.email})`
            : undefined
        }
        footer={
          <>
            <Button
              size="sm"
              variant="secondary"
              disabled={mutating}
              onClick={() => setConfirmTarget(null)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              variant={confirmTarget?.action === "suspend" ? "danger" : "primary"}
              disabled={mutating}
              onClick={() => void handleConfirmMutation()}
            >
              {mutating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              <span>Confirm</span>
            </Button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
          {confirmTarget?.action === "make_admin"
            ? "This user will gain full access to the Vidbrix Admin Dashboard, User Management, Sitemap Approvals, and Google Search Console controls."
            : confirmTarget?.action === "make_user"
              ? "This account will revert to a regular creator account and will no longer be able to access /admin or /api/admin/* endpoints."
              : confirmTarget?.action === "suspend"
                ? "Suspending this account revokes its active refresh tokens and prevents signing in until reactivated."
                : "Reactivating this account restores normal sign-in and studio access."}
        </p>
      </Modal>

      {/* Inspect User Channels & Videos Modal */}
      <Modal
        open={loadingInspect || Boolean(inspecting)}
        onClose={() => setInspecting(null)}
        title={inspecting ? `${inspecting.user.name} — Channels & Uploads` : "Loading user..."}
        description={inspecting?.user.email}
        className="max-w-2xl"
      >
        {loadingInspect ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading channels and videos...</span>
          </div>
        ) : inspecting ? (
          <div className="space-y-4">
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Channels ({inspecting.channels.length})
              </h4>
              {inspecting.channels.length === 0 ? (
                <p className="text-xs text-zinc-500">No creator channels created yet.</p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {inspecting.channels.map((ch) => (
                    <Link
                      key={ch.id}
                      href={`/channel/${ch.handle}`}
                      target="_blank"
                      className="flex items-center gap-2.5 rounded-lg border border-zinc-200 p-2.5 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          {ch.displayName}
                        </p>
                        <p className="truncate text-[10px] text-zinc-500">
                          @{ch.handle} · {ch.subscribersCount} subs · {ch.category}
                        </p>
                      </div>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Uploaded Public Videos &amp; Shorts ({inspecting.videos.length})
              </h4>
              {inspecting.videos.length === 0 ? (
                <p className="text-xs text-zinc-500">No public videos uploaded yet.</p>
              ) : (
                <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {inspecting.videos.map((v) => (
                    <div
                      key={v.id}
                      className="flex items-center gap-3 rounded-lg border border-zinc-200 p-2 dark:border-zinc-800"
                    >
                      <div className="h-10 w-16 shrink-0 overflow-hidden rounded bg-zinc-950">
                        <VideoThumbnail
                          thumbnailUrl={v.thumbnailUrl}
                          videoUrl={v.videoUrl}
                          alt={v.title}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <Link
                          href={v.videoType === "short" ? `/shorts/${v.slug}` : `/watch/${v.slug}`}
                          target="_blank"
                          className="block truncate text-xs font-semibold text-zinc-900 hover:underline dark:text-zinc-100"
                        >
                          {v.title}
                        </Link>
                        <p className="text-[10px] text-zinc-500">
                          {v.channelName} · {v.viewsCount} views · {v.status}
                        </p>
                      </div>
                      <Badge
                        variant={
                          v.sitemapStatus === "approved"
                            ? "success"
                            : v.sitemapStatus === "rejected"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {v.sitemapStatus === "approved"
                          ? "In Sitemap"
                          : v.sitemapStatus === "rejected"
                            ? "Rejected"
                            : "Pending"}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
