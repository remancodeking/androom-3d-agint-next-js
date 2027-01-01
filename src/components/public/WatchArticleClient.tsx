"use client";

import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Calendar,
  Check,
  CornerDownRight,
  Eye,
  Heart,
  ListVideo,
  Loader2,
  MessageSquare,
  Play,
  Send,
  Share2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { VideoThumbnail } from "@/components/shared/VideoThumbnail";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Modal } from "@/components/ui";
import { SITE_CONFIG } from "@/config/siteConfig";
import { cn, copyToClipboard, formatDuration, formatShortDate, isRtlText } from "@/lib/utils";
import { ArticleRenderer } from "./ArticleRenderer";
import type { PublicVideoCardData } from "./PublicHomeClient";
import { PublicNavbar, type NavbarUser } from "./PublicNavbar";
import { SubscribeButton } from "./SubscribeButton";
import { VideoPlayer } from "./VideoPlayer";

interface WatchCommentReply {
  id: string;
  parentCommentId: string;
  isCreatorReply: boolean;
  authorName: string;
  authorAvatar: string;
  text: string;
  createdAt: string;
}

interface WatchCommentRow {
  id: string;
  parentCommentId: string | null;
  isCreatorReply: boolean;
  authorName: string;
  authorAvatar: string;
  text: string;
  createdAt: string;
  replies: WatchCommentReply[];
}

export interface WatchVideoDetail extends PublicVideoCardData {
  articleContent: string;
  status: "draft" | "published" | "unlisted";
}

export interface WatchPlaylistQueue {
  id: string;
  title: string;
  description: string;
  videos: PublicVideoCardData[];
}

export interface WatchArticleClientProps {
  initialUser: NavbarUser | null;
  video: WatchVideoDetail;
  playlist: WatchPlaylistQueue | null;
  recommended: PublicVideoCardData[];
}

export function WatchArticleClient({
  initialUser,
  video,
  playlist,
  recommended,
}: WatchArticleClientProps) {
  const [viewsCount, setViewsCount] = useState(video.viewsCount);
  const [likesCount, setLikesCount] = useState(video.likesCount);
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [comments, setComments] = useState<WatchCommentRow[]>([]);
  const [commentsTotal, setCommentsTotal] = useState(video.commentsCount ?? 0);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [postingComment, setPostingComment] = useState(false);
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [postingReply, setPostingReply] = useState(false);

  // Load persisted comments + nested replies
  useEffect(() => {
    if (video.status === "draft") return;
    let cancelled = false;
    setLoadingComments(true);
    fetch(`/api/public/videos/${encodeURIComponent(video.slug)}/comments`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { comments?: WatchCommentRow[]; total?: number } | null) => {
        if (cancelled || !json) return;
        setComments(json.comments || []);
        if (typeof json.total === "number") setCommentsTotal(json.total);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoadingComments(false);
      });
    return () => {
      cancelled = true;
    };
  }, [video.slug, video.status]);

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!initialUser) {
      setAuthModalOpen(true);
      return;
    }
    if (!commentText.trim() || postingComment) return;
    setPostingComment(true);
    try {
      const res = await fetch(`/api/public/videos/${encodeURIComponent(video.slug)}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: commentText.trim() }),
      });
      if (res.status === 401) {
        setAuthModalOpen(true);
        return;
      }
      if (res.ok) {
        const json = (await res.json()) as { comment: WatchCommentRow; commentsCount: number };
        setComments((prev) => [{ ...json.comment, replies: [] }, ...prev]);
        setCommentsTotal(json.commentsCount);
        setCommentText("");
      }
    } finally {
      setPostingComment(false);
    }
  };

  const handlePostReply = async (parentId: string) => {
    if (!initialUser) {
      setAuthModalOpen(true);
      return;
    }
    if (!replyText.trim() || postingReply) return;
    setPostingReply(true);
    try {
      const res = await fetch(`/api/public/videos/${encodeURIComponent(video.slug)}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: replyText.trim(), parentCommentId: parentId }),
      });
      if (res.status === 401) {
        setAuthModalOpen(true);
        return;
      }
      if (res.ok) {
        const json = (await res.json()) as { comment: WatchCommentReply; commentsCount: number };
        setComments((prev) =>
          prev.map((c) =>
            c.id === parentId ? { ...c, replies: [...c.replies, json.comment] } : c,
          ),
        );
        setCommentsTotal(json.commentsCount);
        setReplyText("");
        setReplyingToId(null);
      }
    } finally {
      setPostingReply(false);
    }
  };

  // Load persisted like/save state for current user
  useEffect(() => {
    if (video.status === "draft") return;
    fetch(`/api/public/videos/${encodeURIComponent(video.slug)}/interactions`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { liked?: boolean; saved?: boolean; likesCount?: number } | null) => {
        if (!json) return;
        setLiked(Boolean(json.liked));
        setSaved(Boolean(json.saved));
        if (typeof json.likesCount === "number") setLikesCount(json.likesCount);
      })
      .catch(() => undefined);
  }, [video.slug, video.status]);

  // Record anonymous video visit once per mount
  useEffect(() => {
    if (video.status === "draft") return;
    let cancelled = false;
    fetch("/api/public/visit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pageType: "video",
        videoSlug: video.slug,
        referrer: typeof document !== "undefined" ? document.referrer || "direct" : "direct",
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { viewsCount?: number } | null) => {
        if (!cancelled && typeof json?.viewsCount === "number") {
          setViewsCount(json.viewsCount);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [video.slug, video.status]);

  const handleInteraction = async (action: "like" | "save") => {
    if (!initialUser) {
      setAuthModalOpen(true);
      return;
    }
    if (likeBusy) return;
    setLikeBusy(true);
    try {
      const res = await fetch(
        `/api/public/videos/${encodeURIComponent(video.slug)}/interactions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        },
      );
      if (res.status === 401) {
        setAuthModalOpen(true);
        return;
      }
      if (res.ok) {
        const json = (await res.json()) as {
          liked: boolean;
          saved: boolean;
          likesCount: number;
        };
        setLiked(json.liked);
        setSaved(json.saved);
        setLikesCount(json.likesCount);
      }
    } finally {
      setLikeBusy(false);
    }
  };

  const handleShare = async () => {
    const shareUrl = typeof window !== "undefined" ? window.location.href : `/watch/${video.slug}`;
    const ok = await copyToClipboard(shareUrl);
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const rtl = isRtlText(video.title);
  const currentPlaylistIndex = playlist
    ? playlist.videos.findIndex((pv) => pv.slug === video.slug)
    : -1;

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#09090b]">
      <PublicNavbar initialUser={initialUser} />

      <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-7">
        {/* Back Breadcrumb */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to {SITE_CONFIG.name}</span>
          </Link>

          {video.status !== "published" ? (
            <Badge variant={video.status === "draft" ? "warning" : "info"} className="capitalize">
              {video.status === "draft" ? "Private Draft Preview (Only You)" : "Unlisted Video"}
            </Badge>
          ) : null}
        </div>

        {/* Responsive 2-Column Layout: Main (Left/Top) + Side Queue/Recommended (Right/Bottom) */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* MAIN COLUMN: Video Player + Metadata + Full Editorial Article */}
          <div className="space-y-5 lg:col-span-8">
            {/* Upgraded YouTube-Like Cloudflare R2 Video Player */}
            <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-black shadow-sm dark:border-zinc-800">
              <VideoPlayer
                src={video.videoUrl}
                poster={video.thumbnailUrl}
                title={video.title}
                variant="standard"
              />
            </div>

            {/* Video Title, Creator Badge, Stats & Like/Share */}
            <Card>
              <CardContent className="space-y-4 p-5">
                <div className="space-y-2">
                  {video.playlistTitle ? (
                    <Badge variant="info">
                      <ListVideo className="h-3 w-3" />
                      <span>Series: {video.playlistTitle}</span>
                    </Badge>
                  ) : null}

                  <h1
                    dir={rtl ? "rtl" : "ltr"}
                    className={cn(
                      "text-xl font-semibold leading-snug tracking-tight text-zinc-950 sm:text-2xl dark:text-zinc-50",
                      rtl && "font-urdu text-right",
                    )}
                  >
                    {video.title}
                  </h1>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                    <span className="inline-flex items-center gap-1.5">
                      <Eye className="h-3.5 w-3.5" />
                      <span>{viewsCount.toLocaleString()} views</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5" />
                      <span>{formatShortDate(video.createdAt)}</span>
                    </span>
                    {video.readingMinutes > 0 ? (
                      <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                        <BookOpen className="h-3.5 w-3.5" />
                        <span>{video.readingMinutes} min article read</span>
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Creator Profile Row + Like/Share */}
                <div className="flex flex-col gap-3 border-t border-zinc-100 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800/80">
                  {video.creator ? (
                    <div className="flex flex-wrap items-center gap-3 min-w-0">
                      <Link
                        href={`/channel/${video.creator.handle}`}
                        className="group flex items-center gap-3 min-w-0"
                      >
                        {video.creator.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={video.creator.avatarUrl}
                            alt={video.creator.displayName}
                            className="h-10 w-10 shrink-0 rounded-full border border-zinc-200 object-cover dark:border-zinc-800"
                          />
                        ) : (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-sm font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                            {video.creator.displayName.slice(0, 1).toUpperCase()}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-zinc-950 group-hover:underline dark:text-zinc-50">
                            {video.creator.displayName}
                          </p>
                          <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                            {SITE_CONFIG.handlePrefix}
                            {video.creator.handle}
                          </p>
                        </div>
                      </Link>
                      <SubscribeButton
                        channelHandle={video.creator.handle}
                        initialCount={video.creator.subscribersCount || 0}
                        onAuthRequired={() => setAuthModalOpen(true)}
                      />
                    </div>
                  ) : (
                    <span className="text-xs text-zinc-500">Creator</span>
                  )}

                  <div className="flex items-center gap-2">
                    <Button
                      variant={liked ? "primary" : "secondary"}
                      size="sm"
                      disabled={likeBusy}
                      onClick={() => void handleInteraction("like")}
                    >
                      <Heart className={cn("h-4 w-4", liked && "fill-current")} />
                      <span>{likesCount.toLocaleString()}</span>
                    </Button>
                    <Button
                      variant={saved ? "primary" : "secondary"}
                      size="sm"
                      disabled={likeBusy}
                      onClick={() => void handleInteraction("save")}
                    >
                      <Bookmark className={cn("h-4 w-4", saved && "fill-current")} />
                      <span>{saved ? "Saved" : "Save"}</span>
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => void handleShare()}>
                      {copiedLink ? (
                        <>
                          <Check className="h-4 w-4 text-emerald-500" />
                          <span>Link Copied</span>
                        </>
                      ) : (
                        <>
                          <Share2 className="h-4 w-4" />
                          <span>Share</span>
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Editorial Companion Article directly below the video */}
            <ArticleRenderer
              content={video.articleContent}
              readingMinutes={video.readingMinutes}
            />

            {/* Public Comments & Nested Replies Section */}
            {video.status !== "draft" ? (
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="h-4 w-4 text-zinc-500" />
                    <CardTitle className="text-sm">
                      Comments ({commentsTotal.toLocaleString()})
                    </CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <form onSubmit={handlePostComment} className="flex items-center gap-2">
                    <input
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      placeholder={
                        initialUser ? "Add a public comment..." : "Sign in to join the discussion..."
                      }
                      disabled={postingComment}
                      className="h-9 flex-1 rounded-lg border border-zinc-200 bg-white px-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                    <Button size="sm" type="submit" disabled={postingComment || !commentText.trim()}>
                      {postingComment ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      <span>Comment</span>
                    </Button>
                  </form>

                  {loadingComments ? (
                    <div className="flex items-center justify-center gap-2 py-6 text-xs text-zinc-500">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Loading comments...</span>
                    </div>
                  ) : comments.length === 0 ? (
                    <p className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
                      No comments yet. Be the first to share your thoughts.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {comments.map((c) => (
                        <div
                          key={c.id}
                          className="rounded-xl border border-zinc-100 bg-zinc-50/70 p-3.5 dark:border-zinc-800/80 dark:bg-zinc-900/40"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                {c.authorName}
                              </span>
                              {c.isCreatorReply ? (
                                <Badge variant="info" className="px-1.5 py-0 text-[10px]">
                                  Creator
                                </Badge>
                              ) : null}
                            </div>
                            <span className="text-[11px] text-zinc-500">
                              {formatShortDate(c.createdAt)}
                            </span>
                          </div>
                          <p className="mt-1.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                            {c.text}
                          </p>
                          <div className="mt-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (!initialUser) {
                                  setAuthModalOpen(true);
                                  return;
                                }
                                setReplyingToId(replyingToId === c.id ? null : c.id);
                                setReplyText("");
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                            >
                              <CornerDownRight className="h-3 w-3" />
                              <span>Reply</span>
                            </button>
                          </div>

                          {replyingToId === c.id ? (
                            <div className="mt-2.5 flex items-center gap-2">
                              <input
                                value={replyText}
                                onChange={(e) => setReplyText(e.target.value)}
                                placeholder={`Reply to ${c.authorName}...`}
                                disabled={postingReply}
                                className="h-8 flex-1 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs text-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                              />
                              <Button
                                size="sm"
                                disabled={postingReply || !replyText.trim()}
                                onClick={() => void handlePostReply(c.id)}
                              >
                                {postingReply ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  "Send"
                                )}
                              </Button>
                            </div>
                          ) : null}

                          {c.replies.length > 0 ? (
                            <div className="mt-3 space-y-2 border-l-2 border-zinc-200 pl-3 dark:border-zinc-700">
                              {c.replies.map((r) => (
                                <div key={r.id} className="space-y-0.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-[11px] font-semibold text-zinc-900 dark:text-zinc-100">
                                        {r.authorName}
                                      </span>
                                      {r.isCreatorReply ? (
                                        <Badge variant="info" className="px-1.5 py-0 text-[9px]">
                                          Creator
                                        </Badge>
                                      ) : null}
                                    </div>
                                    <span className="text-[10px] text-zinc-500">
                                      {formatShortDate(r.createdAt)}
                                    </span>
                                  </div>
                                  <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                                    {r.text}
                                  </p>
                                </div>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            ) : null}
          </div>

          {/* SIDE COLUMN: Playlist Queue at TOP (if applicable) + Standalone/More Videos at BOTTOM */}
          <aside className="space-y-5 lg:col-span-4">
            {/* Playlist Queue Card (Only when video belongs to a public Playlist) */}
            {playlist && playlist.videos.length > 0 ? (
              <Card className="overflow-hidden border-zinc-200 dark:border-zinc-800">
                <CardHeader className="border-b border-zinc-100 bg-zinc-50/70 pb-3 dark:border-zinc-800/80 dark:bg-zinc-900/50">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <ListVideo className="h-4 w-4 shrink-0 text-sky-500" />
                      <CardTitle className="truncate text-sm">{playlist.title}</CardTitle>
                    </div>
                    <Badge variant="info">
                      {currentPlaylistIndex >= 0
                        ? `${currentPlaylistIndex + 1} / ${playlist.videos.length}`
                        : `${playlist.videos.length} videos`}
                    </Badge>
                  </div>
                  {playlist.description ? (
                    <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                      {playlist.description}
                    </p>
                  ) : null}
                </CardHeader>

                <CardContent className="max-h-[380px] divide-y divide-zinc-100 overflow-y-auto p-0 dark:divide-zinc-800/80">
                  {playlist.videos.map((pv, idx) => {
                    const isCurrent = pv.slug === video.slug;
                    return (
                      <Link
                        key={pv.id}
                        href={`/watch/${pv.slug}`}
                        className={cn(
                          "flex items-center gap-3 p-3 transition-colors",
                          isCurrent
                            ? "bg-zinc-100/90 dark:bg-zinc-800/70"
                            : "hover:bg-zinc-50 dark:hover:bg-zinc-900/60",
                        )}
                      >
                        <span className="w-5 shrink-0 text-center font-mono text-[11px] font-semibold text-zinc-500">
                          {isCurrent ? <Play className="mx-auto h-3.5 w-3.5 fill-current text-sky-500" /> : idx + 1}
                        </span>
                        <div className="relative h-12 w-20 shrink-0 overflow-hidden rounded-md border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
                          <VideoThumbnail
                            thumbnailUrl={pv.thumbnailUrl}
                            videoUrl={pv.videoUrl}
                            alt={pv.title}
                          />
                          {pv.durationSec > 0 ? (
                            <span className="absolute right-1 bottom-0.5 rounded bg-black/80 px-1 font-mono text-[9px] text-white">
                              {formatDuration(pv.durationSec)}
                            </span>
                          ) : null}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p
                            className={cn(
                              "line-clamp-2 text-xs font-medium leading-snug",
                              isCurrent
                                ? "text-zinc-950 font-semibold dark:text-zinc-50"
                                : "text-zinc-800 dark:text-zinc-200",
                            )}
                          >
                            {pv.title}
                          </p>
                          <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                            {pv.viewsCount.toLocaleString()} views
                            {pv.readingMinutes > 0 ? ` · ${pv.readingMinutes}m read` : ""}
                          </p>
                        </div>
                      </Link>
                    );
                  })}
                </CardContent>
              </Card>
            ) : null}

            {/* Standalone / Recommended Videos at Bottom of Side Column */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">More Videos</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 pt-1">
                {recommended.length === 0 ? (
                  <p className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
                    No additional public videos yet.
                  </p>
                ) : (
                  recommended.map((rv) => (
                    <Link
                      key={rv.id}
                      href={`/watch/${rv.slug}`}
                      className="group flex items-start gap-3 rounded-lg p-1.5 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900/70"
                    >
                      <div className="relative h-16 w-28 shrink-0 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
                        <VideoThumbnail
                          thumbnailUrl={rv.thumbnailUrl}
                          videoUrl={rv.videoUrl}
                          alt={rv.title}
                          className="transition-transform duration-300 group-hover:scale-105"
                        />
                        {rv.durationSec > 0 ? (
                          <span className="absolute right-1 bottom-1 rounded bg-black/80 px-1 py-0.5 font-mono text-[10px] text-white">
                            {formatDuration(rv.durationSec)}
                          </span>
                        ) : null}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="line-clamp-2 text-xs font-semibold leading-snug text-zinc-900 group-hover:text-sky-600 dark:text-zinc-100 dark:group-hover:text-sky-400">
                          {rv.title}
                        </p>
                        {rv.creator ? (
                          <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                            {rv.creator.displayName}
                          </p>
                        ) : null}
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {rv.viewsCount.toLocaleString()} views
                          {rv.readingMinutes > 0 ? ` · ${rv.readingMinutes}m read` : ""}
                        </p>
                      </div>
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>
          </aside>
        </div>
      </main>

      <Modal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        title="Sign in required"
        description={`Sign in to your ${SITE_CONFIG.name} account to like or save videos.`}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setAuthModalOpen(false)}>
              Cancel
            </Button>
            <Link href="/login">
              <Button size="sm">Sign In</Button>
            </Link>
          </>
        }
      >
        <p className="text-xs text-zinc-600 dark:text-zinc-400">
          Likes and saved bookmarks are persisted to your account.
        </p>
      </Modal>
    </div>
  );
}
