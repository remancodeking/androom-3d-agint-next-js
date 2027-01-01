"use client";

import {
  AlertCircle,
  ChevronDown,
  ExternalLink,
  Link2,
  Loader2,
  MessageSquare,
  MessageSquareOff,
  RefreshCw,
  ThumbsUp,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Modal } from "@/components/ui";
import { cn, formatShortDate, isRtlText } from "@/lib/utils";

export interface CommentViewerTarget {
  platform: "youtube" | "facebook";
  videoId: string;
  videoTitle: string;
  videoUrl?: string;
  channelId?: string;
  pageId?: string;
  commentCount?: number;
}

interface UnifiedReply {
  id: string;
  authorName: string;
  authorAvatar?: string;
  authorChannelUrl?: string;
  text: string;
  likeCount: number;
  publishedAt: string;
}

interface UnifiedComment {
  id: string;
  topCommentId?: string;
  authorName: string;
  authorAvatar?: string;
  authorChannelUrl?: string;
  text: string;
  likeCount: number;
  replyCount: number;
  publishedAt: string;
  replies: UnifiedReply[];
}

interface CommentsApiResponse {
  ok?: boolean;
  comments?: UnifiedComment[];
  nextPageToken?: string | null;
  commentsDisabled?: boolean;
  scopeMissing?: boolean;
  error?: string | null;
}

interface RepliesApiResponse {
  ok?: boolean;
  replies?: UnifiedReply[];
  nextPageToken?: string | null;
  error?: string | null;
}

export interface CommentsViewerModalProps {
  target: CommentViewerTarget | null;
  onClose: () => void;
}

export function CommentsViewerModal({ target, onClose }: CommentsViewerModalProps) {
  const [comments, setComments] = useState<UnifiedComment[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [commentsDisabled, setCommentsDisabled] = useState(false);
  const [scopeMissing, setScopeMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedThreads, setExpandedThreads] = useState<Record<string, boolean>>({});
  const [loadingReplies, setLoadingReplies] = useState<Record<string, boolean>>({});

  const fetchComments = useCallback(
    async (pageToken?: string) => {
      if (!target) return;
      if (pageToken) setLoadingMore(true);
      else {
        setLoading(true);
        setComments([]);
        setNextPageToken(null);
        setCommentsDisabled(false);
        setScopeMissing(false);
        setError(null);
        setExpandedThreads({});
      }

      try {
        const qs = new URLSearchParams({ videoId: target.videoId });
        if (target.platform === "youtube") {
          if (target.channelId && target.channelId !== "all") {
            qs.set("channelId", target.channelId);
          }
          if (pageToken) qs.set("pageToken", pageToken);
        } else {
          if (target.pageId && target.pageId !== "all") {
            qs.set("pageId", target.pageId);
          }
          if (pageToken) qs.set("after", pageToken);
        }

        const endpoint =
          target.platform === "youtube"
            ? `/api/youtube/comments?${qs.toString()}`
            : `/api/facebook/comments?${qs.toString()}`;

        const res = await fetch(endpoint, { cache: "no-store" });
        const json = (await res.json().catch(() => ({}))) as CommentsApiResponse;

        if (!res.ok) {
          setError(json.error || `Failed to load comments (HTTP ${res.status}).`);
          return;
        }

        if (json.commentsDisabled) setCommentsDisabled(true);
        if (json.scopeMissing) setScopeMissing(true);
        if (json.error) setError(json.error);

        const incoming = Array.isArray(json.comments) ? json.comments : [];
        setComments((prev) => {
          if (!pageToken) return incoming;
          const seen = new Set(prev.map((c) => c.id));
          return [...prev, ...incoming.filter((c) => !seen.has(c.id))];
        });
        setNextPageToken(json.nextPageToken || null);
      } catch {
        setError("Network error while loading comments.");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [target],
  );

  useEffect(() => {
    if (target) {
      void fetchComments();
    }
  }, [target, fetchComments]);

  const handleLoadAllReplies = async (thread: UnifiedComment) => {
    if (!target || target.platform !== "youtube") {
      setExpandedThreads((prev) => ({ ...prev, [thread.id]: !prev[thread.id] }));
      return;
    }

    const parentId = thread.topCommentId || thread.id;
    // If we already loaded all replies locally, just toggle expand/collapse
    if (thread.replies.length >= thread.replyCount && thread.replies.length > 0) {
      setExpandedThreads((prev) => ({ ...prev, [thread.id]: !prev[thread.id] }));
      return;
    }

    setLoadingReplies((prev) => ({ ...prev, [thread.id]: true }));
    setExpandedThreads((prev) => ({ ...prev, [thread.id]: true }));

    try {
      const qs = new URLSearchParams({ parentId });
      if (target.channelId && target.channelId !== "all") {
        qs.set("channelId", target.channelId);
      }
      const res = await fetch(`/api/youtube/comments?${qs.toString()}`, { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as RepliesApiResponse;
      if (res.ok && Array.isArray(json.replies)) {
        setComments((prev) =>
          prev.map((c) =>
            c.id === thread.id
              ? {
                  ...c,
                  replies: json.replies || c.replies,
                }
              : c,
          ),
        );
      }
    } finally {
      setLoadingReplies((prev) => ({ ...prev, [thread.id]: false }));
    }
  };

  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      title={target ? `Comments · ${target.platform === "youtube" ? "YouTube" : "Facebook"}` : "Comments"}
      description={target?.videoTitle || ""}
      className="max-w-2xl"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {target?.videoUrl ? (
              <a
                href={target.videoUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
              >
                <span>Open on {target.platform === "youtube" ? "YouTube" : "Facebook"}</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={loading}
              onClick={() => void fetchComments()}
            >
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
              <span>Refresh</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        {/* Header Summary */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200/80 bg-zinc-50/70 px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-900/50">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-3.5 w-3.5 text-zinc-500" />
            <span className="font-medium text-zinc-800 dark:text-zinc-200">
              {comments.length} {comments.length === 1 ? "thread" : "threads"} loaded
              {typeof target?.commentCount === "number" && target.commentCount > comments.length
                ? ` · ${target.commentCount.toLocaleString()} total reported`
                : ""}
            </span>
          </div>
          <Badge variant={target?.platform === "youtube" ? "danger" : "info"}>
            {target?.platform === "youtube" ? "YouTube Data API v3" : "Meta Graph API"}
          </Badge>
        </div>

        {/* Loading State */}
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-12 text-xs text-zinc-500 dark:text-zinc-400">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span>Loading live comments...</span>
          </div>
        ) : commentsDisabled ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-200 px-4 py-10 text-center dark:border-zinc-800">
            <MessageSquareOff className="h-6 w-6 text-zinc-400" />
            <p className="mt-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">
              Comments are turned off
            </p>
            <p className="mt-1 max-w-sm text-xs text-zinc-500 dark:text-zinc-400">
              Comments are disabled for this video on YouTube (e.g. Made for Kids or creator setting).
            </p>
          </div>
        ) : scopeMissing ? (
          <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">Additional OAuth Permission Needed</p>
                <p className="mt-1 leading-relaxed">
                  {error ||
                    "Reconnect YouTube to grant the youtube.force-ssl scope so comments and replies can be loaded."}
                </p>
              </div>
            </div>
            <a href="/api/auth/youtube/connect" className="inline-block">
              <Button size="sm" variant="secondary">
                <Link2 className="h-3.5 w-3.5" />
                <span>Reconnect YouTube</span>
              </Button>
            </a>
          </div>
        ) : error ? (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : comments.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-200 px-4 py-10 text-center dark:border-zinc-800">
            <MessageSquare className="h-6 w-6 text-zinc-400" />
            <p className="mt-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">
              No comments yet
            </p>
            <p className="mt-1 max-w-sm text-xs text-zinc-500 dark:text-zinc-400">
              When viewers comment on this video, their threads and replies will appear here live.
            </p>
          </div>
        ) : (
          <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-1">
            {comments.map((c) => {
              const rtl = isRtlText(c.text);
              const isExpanded = Boolean(expandedThreads[c.id]);
              const isFetchingReplies = Boolean(loadingReplies[c.id]);
              const hasReplies = c.replyCount > 0 || c.replies.length > 0;
              const initials = (c.authorName || "?").slice(0, 1).toUpperCase();

              return (
                <div
                  key={c.id}
                  className="rounded-xl border border-zinc-200/80 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-950/60"
                >
                  <div className="flex items-start gap-3">
                    {c.authorAvatar ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={c.authorAvatar}
                        alt={c.authorName}
                        referrerPolicy="no-referrer"
                        className="h-8 w-8 shrink-0 rounded-full border border-zinc-200 object-cover dark:border-zinc-800"
                      />
                    ) : (
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                        {initials}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {c.authorChannelUrl ? (
                          <a
                            href={c.authorChannelUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="truncate text-xs font-semibold text-zinc-900 hover:underline dark:text-zinc-100"
                          >
                            {c.authorName}
                          </a>
                        ) : (
                          <span className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                            {c.authorName}
                          </span>
                        )}
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {c.publishedAt ? formatShortDate(c.publishedAt) : ""}
                        </span>
                      </div>

                      <p
                        dir={rtl ? "rtl" : "ltr"}
                        className={cn(
                          "mt-1.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-700 dark:text-zinc-300",
                          rtl && "font-urdu text-right text-sm",
                        )}
                      >
                        {c.text}
                      </p>

                      <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-zinc-500 dark:text-zinc-400">
                        <span className="inline-flex items-center gap-1">
                          <ThumbsUp className="h-3 w-3" />
                          {c.likeCount.toLocaleString()}
                        </span>

                        {hasReplies ? (
                          <button
                            type="button"
                            onClick={() => void handleLoadAllReplies(c)}
                            disabled={isFetchingReplies}
                            className="inline-flex items-center gap-1 font-medium text-sky-600 hover:underline dark:text-sky-400 cursor-pointer"
                          >
                            {isFetchingReplies ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <ChevronDown
                                className={cn(
                                  "h-3 w-3 transition-transform",
                                  isExpanded && "rotate-180",
                                )}
                              />
                            )}
                            <span>
                              {isExpanded
                                ? `Hide ${c.replyCount || c.replies.length} ${
                                    (c.replyCount || c.replies.length) === 1 ? "reply" : "replies"
                                  }`
                                : `View ${c.replyCount || c.replies.length} ${
                                    (c.replyCount || c.replies.length) === 1 ? "reply" : "replies"
                                  }`}
                            </span>
                          </button>
                        ) : null}
                      </div>

                      {/* Nested Replies */}
                      {isExpanded && c.replies.length > 0 ? (
                        <div className="mt-3 space-y-2.5 border-l-2 border-zinc-200 pl-3 dark:border-zinc-800">
                          {c.replies.map((r) => {
                            const rRtl = isRtlText(r.text);
                            return (
                              <div key={r.id} className="flex items-start gap-2.5">
                                {r.authorAvatar ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={r.authorAvatar}
                                    alt={r.authorName}
                                    referrerPolicy="no-referrer"
                                    className="h-6 w-6 shrink-0 rounded-full border border-zinc-200 object-cover dark:border-zinc-800"
                                  />
                                ) : (
                                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-[10px] font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                                    {(r.authorName || "?").slice(0, 1).toUpperCase()}
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="truncate text-[11px] font-semibold text-zinc-900 dark:text-zinc-100">
                                      {r.authorName}
                                    </span>
                                    <span className="text-[10px] text-zinc-500 dark:text-zinc-400">
                                      {r.publishedAt ? formatShortDate(r.publishedAt) : ""}
                                    </span>
                                  </div>
                                  <p
                                    dir={rRtl ? "rtl" : "ltr"}
                                    className={cn(
                                      "mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-700 dark:text-zinc-300",
                                      rRtl && "font-urdu text-right",
                                    )}
                                  >
                                    {r.text}
                                  </p>
                                  <span className="mt-1 inline-flex items-center gap-1 text-[10px] text-zinc-500">
                                    <ThumbsUp className="h-2.5 w-2.5" />
                                    {r.likeCount.toLocaleString()}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}

            {nextPageToken ? (
              <div className="flex justify-center pt-1">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={loadingMore}
                  onClick={() => void fetchComments(nextPageToken)}
                >
                  {loadingMore ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Loading more...</span>
                    </>
                  ) : (
                    <span>Load More Comments</span>
                  )}
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </Modal>
  );
}
