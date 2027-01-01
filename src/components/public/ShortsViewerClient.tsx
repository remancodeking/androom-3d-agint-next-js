"use client";

import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  CornerDownRight,
  Film,
  Heart,
  Loader2,
  MessageSquare,
  Send,
  Share2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Badge, Button, EmptyState, Modal } from "@/components/ui";
import { SITE_CONFIG } from "@/config/siteConfig";
import { cn, copyToClipboard, formatShortDate, isRtlText } from "@/lib/utils";
import type { PublicVideoCardData } from "./PublicHomeClient";
import { PublicNavbar, type NavbarUser } from "./PublicNavbar";
import { SubscribeButton } from "./SubscribeButton";
import { VideoPlayer } from "./VideoPlayer";

export interface ShortFeedItem extends PublicVideoCardData {
  likedByMe?: boolean;
  savedByMe?: boolean;
}

interface ShortCommentReply {
  id: string;
  parentCommentId: string;
  isCreatorReply: boolean;
  authorName: string;
  authorAvatar: string;
  text: string;
  createdAt: string;
}

interface ShortCommentRow {
  id: string;
  parentCommentId?: string | null;
  isCreatorReply?: boolean;
  authorName: string;
  authorAvatar: string;
  text: string;
  createdAt: string;
  replies?: ShortCommentReply[];
}

export interface ShortsViewerClientProps {
  initialUser: NavbarUser | null;
  initialShorts: ShortFeedItem[];
  initialSlug?: string;
  initialHasMore: boolean;
}

export function ShortsViewerClient({
  initialUser,
  initialShorts,
  initialSlug,
  initialHasMore,
}: ShortsViewerClientProps) {
  const [shorts, setShorts] = useState<ShortFeedItem[]>(initialShorts);
  const [activeIndex, setActiveIndex] = useState(() => {
    if (!initialSlug) return 0;
    const idx = initialShorts.findIndex((s) => s.slug === initialSlug);
    return idx >= 0 ? idx : 0;
  });
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loadingMore, setLoadingMore] = useState(false);

  // Comments Drawer state
  const [commentsOpenFor, setCommentsOpenFor] = useState<ShortFeedItem | null>(null);
  const [comments, setComments] = useState<ShortCommentRow[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [postingComment, setPostingComment] = useState(false);
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [postingReply, setPostingReply] = useState(false);

  // Auth prompt + Share toast
  const [authPromptOpen, setAuthPromptOpen] = useState(false);
  const [authPromptAction, setAuthPromptAction] = useState("interact with this Short");
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<Array<HTMLDivElement | null>>([]);
  const visitedSlugsRef = useRef<Set<string>>(new Set());

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2600);
  }, []);

  // Scroll to initialSlug slide cleanly on first load
  useEffect(() => {
    if (activeIndex > 0 && slideRefs.current[activeIndex]) {
      slideRefs.current[activeIndex]?.scrollIntoView({ behavior: "instant" as ScrollBehavior });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Record anonymous video view when active Short changes
  useEffect(() => {
    const active = shorts[activeIndex];
    if (!active) return;

    if (typeof window !== "undefined") {
      const nextPath = `/shorts/${active.slug}`;
      if (window.location.pathname !== nextPath) {
        window.history.replaceState(null, "", nextPath);
      }
    }

    if (!visitedSlugsRef.current.has(active.slug)) {
      visitedSlugsRef.current.add(active.slug);
      fetch("/api/public/visit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pageType: "video",
          videoSlug: active.slug,
          referrer: typeof document !== "undefined" ? document.referrer || "direct" : "direct",
        }),
      }).catch(() => undefined);
    }
  }, [activeIndex, shorts]);

  // Infinite load more Shorts when nearing the end
  const loadMoreShorts = useCallback(async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const next = page + 1;
      const res = await fetch(`/api/public/videos?type=short&page=${next}&limit=10`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = (await res.json()) as { items?: ShortFeedItem[]; hasMore?: boolean };
      const incoming = json.items || [];
      setShorts((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...incoming.filter((x) => !seen.has(x.id))];
      });
      setPage(next);
      setHasMore(Boolean(json.hasMore));
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, hasMore, page]);

  useEffect(() => {
    if (activeIndex >= shorts.length - 2 && hasMore) {
      void loadMoreShorts();
    }
  }, [activeIndex, shorts.length, hasMore, loadMoreShorts]);

  // IntersectionObserver to track which vertical Short slide is centered
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const idx = Number((entry.target as HTMLElement).dataset.index);
            if (!Number.isNaN(idx)) setActiveIndex(idx);
          }
        }
      },
      { root, threshold: 0.6 },
    );
    slideRefs.current.forEach((node) => {
      if (node) observer.observe(node);
    });
    return () => observer.disconnect();
  }, [shorts.length]);

  const scrollToSlide = useCallback(
    (idx: number) => {
      const bounded = Math.max(0, Math.min(shorts.length - 1, idx));
      slideRefs.current[bounded]?.scrollIntoView({ behavior: "smooth" });
      setActiveIndex(bounded);
    },
    [shorts.length],
  );

  // Keyboard navigation (ArrowUp / ArrowDown)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (commentsOpenFor) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        scrollToSlide(activeIndex + 1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        scrollToSlide(activeIndex - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeIndex, commentsOpenFor, scrollToSlide]);

  const handleInteraction = async (item: ShortFeedItem, action: "like" | "save") => {
    if (!initialUser) {
      setAuthPromptAction(action === "like" ? "like this Short" : "save this Short");
      setAuthPromptOpen(true);
      return;
    }

    const res = await fetch(`/api/public/videos/${encodeURIComponent(item.slug)}/interactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });

    if (res.status === 401) {
      setAuthPromptAction(action === "like" ? "like this Short" : "save this Short");
      setAuthPromptOpen(true);
      return;
    }

    if (res.ok) {
      const json = (await res.json()) as { liked: boolean; saved: boolean; likesCount: number };
      setShorts((prev) =>
        prev.map((s) =>
          s.id === item.id
            ? { ...s, likedByMe: json.liked, savedByMe: json.saved, likesCount: json.likesCount }
            : s,
        ),
      );
      if (action === "save") {
        showToast(json.saved ? "Saved to your bookmarks" : "Removed from saved");
      }
    }
  };

  const openCommentsDrawer = async (item: ShortFeedItem) => {
    setCommentsOpenFor(item);
    setComments([]);
    setLoadingComments(true);
    try {
      const res = await fetch(`/api/public/videos/${encodeURIComponent(item.slug)}/comments`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as { comments?: ShortCommentRow[] };
        setComments(json.comments || []);
      }
    } finally {
      setLoadingComments(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentsOpenFor) return;
    if (!initialUser) {
      setAuthPromptAction("post a comment");
      setAuthPromptOpen(true);
      return;
    }
    if (!commentText.trim()) return;

    setPostingComment(true);
    try {
      const res = await fetch(
        `/api/public/videos/${encodeURIComponent(commentsOpenFor.slug)}/comments`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: commentText.trim() }),
        },
      );
      if (res.status === 401) {
        setAuthPromptAction("post a comment");
        setAuthPromptOpen(true);
        return;
      }
      if (res.ok) {
        const json = (await res.json()) as { comment: ShortCommentRow; commentsCount: number };
        setComments((prev) => [{ ...json.comment, replies: [] }, ...prev]);
        setCommentText("");
        setShorts((prev) =>
          prev.map((s) =>
            s.id === commentsOpenFor.id ? { ...s, commentsCount: json.commentsCount } : s,
          ),
        );
      }
    } finally {
      setPostingComment(false);
    }
  };

  const handlePostReply = async (parentId: string) => {
    if (!commentsOpenFor) return;
    if (!initialUser) {
      setAuthPromptAction("reply to this comment");
      setAuthPromptOpen(true);
      return;
    }
    if (!replyText.trim() || postingReply) return;
    setPostingReply(true);
    try {
      const res = await fetch(
        `/api/public/videos/${encodeURIComponent(commentsOpenFor.slug)}/comments`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: replyText.trim(), parentCommentId: parentId }),
        },
      );
      if (res.status === 401) {
        setAuthPromptAction("reply to this comment");
        setAuthPromptOpen(true);
        return;
      }
      if (res.ok) {
        const json = (await res.json()) as { comment: ShortCommentReply; commentsCount: number };
        setComments((prev) =>
          prev.map((c) =>
            c.id === parentId
              ? { ...c, replies: [...(c.replies || []), json.comment] }
              : c,
          ),
        );
        setShorts((prev) =>
          prev.map((s) =>
            s.id === commentsOpenFor.id ? { ...s, commentsCount: json.commentsCount } : s,
          ),
        );
        setReplyText("");
        setReplyingToId(null);
      }
    } finally {
      setPostingReply(false);
    }
  };

  const handleShare = async (item: ShortFeedItem) => {
    const shareUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/shorts/${item.slug}`
        : `/shorts/${item.slug}`;

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: item.title, url: shareUrl });
        return;
      } catch {
        // User canceled or unsupported — fall back to clipboard copy
      }
    }
    const ok = await copyToClipboard(shareUrl);
    if (ok) showToast("Short link copied to clipboard");
  };

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-black sm:bg-zinc-50 dark:sm:bg-[#09090b]">
      {shorts.length === 0 ? (
        <>
          <PublicNavbar initialUser={initialUser} />
          <main className="mx-auto flex w-full max-w-2xl flex-1 items-center justify-center px-4">
            <EmptyState
              icon={<Film className="h-5 w-5" />}
              title="No Shorts published yet"
              description="Vertical 9:16 Shorts published by creators will appear in this swipeable feed."
              action={
                <Link href="/">
                  <Button variant="secondary" size="sm">
                    <ArrowLeft className="h-4 w-4" />
                    <span>Back to Home</span>
                  </Button>
                </Link>
              }
            />
          </main>
        </>
      ) : (
        <div className="relative flex flex-1 overflow-hidden">
          {/* Desktop Up / Down Navigation Controls */}
          <div className="pointer-events-none fixed right-6 bottom-6 z-30 hidden flex-col gap-2 md:flex">
            <button
              type="button"
              disabled={activeIndex === 0}
              onClick={() => scrollToSlide(activeIndex - 1)}
              aria-label="Previous Short"
              className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full border border-zinc-200 bg-white/90 text-zinc-800 shadow-md backdrop-blur hover:bg-white disabled:opacity-35 dark:border-zinc-800 dark:bg-zinc-900/90 dark:text-zinc-100 cursor-pointer"
            >
              <ChevronUp className="h-5 w-5" />
            </button>
            <button
              type="button"
              disabled={activeIndex >= shorts.length - 1}
              onClick={() => scrollToSlide(activeIndex + 1)}
              aria-label="Next Short"
              className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full border border-zinc-200 bg-white/90 text-zinc-800 shadow-md backdrop-blur hover:bg-white disabled:opacity-35 dark:border-zinc-800 dark:bg-zinc-900/90 dark:text-zinc-100 cursor-pointer"
            >
              <ChevronDown className="h-5 w-5" />
            </button>
          </div>

          {/* Vertical Snap-Scroll Feed */}
          <div
            ref={containerRef}
            className="h-full w-full snap-y snap-mandatory overflow-y-scroll scroll-smooth"
          >
            {shorts.map((item, idx) => {
              const isActive = idx === activeIndex;
              const rtl = isRtlText(item.title);
              return (
                <div
                  key={item.id}
                  data-index={idx}
                  ref={(el) => {
                    slideRefs.current[idx] = el;
                  }}
                  className="flex h-[100dvh] w-full snap-start items-center justify-center p-0 sm:px-4 sm:py-4"
                >
                  {/* Full-bleed 100dvh on mobile (no top navbar), centered 9:16 card on tablet/desktop */}
                  <div className="relative h-full w-full overflow-hidden bg-black sm:aspect-[9/16] sm:w-auto sm:max-h-[900px] sm:rounded-2xl sm:border sm:border-zinc-200 sm:shadow-2xl dark:sm:border-zinc-800">
                    {/* Floating Top-Left Back Button */}
                    <Link
                      href="/"
                      aria-label="Back to Home"
                      className="absolute top-3 left-3 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-md transition-colors hover:bg-black/65"
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </Link>

                    <VideoPlayer
                      src={item.videoUrl}
                      poster={item.thumbnailUrl}
                      title={item.title}
                      variant="short"
                      autoPlay={isActive}
                      loop
                    />

                    {/* Subtle Bottom Scrim for Clean Readability */}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-36 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />

                    {/* Bottom-Left Creator Badge & Title (Clears right-side floating buttons & video subtitles) */}
                    <div className="pointer-events-none absolute right-20 bottom-4 left-3.5 z-20 space-y-1.5 text-white">
                      {item.creator ? (
                        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
                          <Link
                            href={`/channel/${item.creator.handle}`}
                            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/45 py-1 pr-3 pl-1 backdrop-blur-md transition-colors hover:bg-black/65"
                          >
                            {item.creator.avatarUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={item.creator.avatarUrl}
                                alt={item.creator.displayName}
                                className="h-6 w-6 rounded-full object-cover"
                              />
                            ) : (
                              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-zinc-700 text-[10px] font-semibold">
                                {item.creator.displayName.slice(0, 1).toUpperCase()}
                              </span>
                            )}
                            <span className="text-xs font-semibold drop-shadow">
                              {SITE_CONFIG.handlePrefix}
                              {item.creator.handle}
                            </span>
                          </Link>
                          <SubscribeButton
                            channelHandle={item.creator.handle}
                            initialCount={item.creator.subscribersCount || 0}
                            compact
                            onAuthRequired={() => {
                              setAuthPromptAction("subscribe to this channel");
                              setAuthPromptOpen(true);
                            }}
                          />
                        </div>
                      ) : null}

                      <h2
                        dir={rtl ? "rtl" : "ltr"}
                        className={cn(
                          "line-clamp-2 text-xs font-semibold leading-snug text-white/95 drop-shadow sm:text-sm",
                          rtl && "font-urdu text-right",
                        )}
                      >
                        {item.title}
                      </h2>
                    </div>

                    {/* Floating Right-Side Action Buttons ON the Video (Like, Comment, Save, Share, Article) */}
                    <div className="absolute right-3 bottom-5 z-20 flex flex-col items-center gap-3.5">
                      <button
                        type="button"
                        onClick={() => void handleInteraction(item, "like")}
                        className="flex flex-col items-center gap-1 text-white cursor-pointer"
                        aria-label="Like Short"
                      >
                        <span
                          className={cn(
                            "flex h-11 w-11 items-center justify-center rounded-full border backdrop-blur-md shadow-md transition-transform active:scale-95",
                            item.likedByMe
                              ? "border-rose-400/60 bg-rose-500 text-white"
                              : "border-white/20 bg-black/45 text-white hover:bg-black/65",
                          )}
                        >
                          <Heart className={cn("h-5 w-5", item.likedByMe && "fill-current")} />
                        </span>
                        <span className="font-mono text-[11px] font-semibold drop-shadow">
                          {item.likesCount.toLocaleString()}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void openCommentsDrawer(item)}
                        className="flex flex-col items-center gap-1 text-white cursor-pointer"
                        aria-label="Open Comments"
                      >
                        <span className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/45 text-white shadow-md backdrop-blur-md transition-transform hover:bg-black/65 active:scale-95">
                          <MessageSquare className="h-5 w-5" />
                        </span>
                        <span className="font-mono text-[11px] font-semibold drop-shadow">
                          {(item.commentsCount ?? 0).toLocaleString()}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleInteraction(item, "save")}
                        className="flex flex-col items-center gap-1 text-white cursor-pointer"
                        aria-label="Save Short"
                      >
                        <span
                          className={cn(
                            "flex h-11 w-11 items-center justify-center rounded-full border backdrop-blur-md shadow-md transition-transform active:scale-95",
                            item.savedByMe
                              ? "border-amber-400/60 bg-amber-500 text-white"
                              : "border-white/20 bg-black/45 text-white hover:bg-black/65",
                          )}
                        >
                          <Bookmark className={cn("h-5 w-5", item.savedByMe && "fill-current")} />
                        </span>
                        <span className="text-[11px] font-semibold drop-shadow">
                          {item.savedByMe ? "Saved" : "Save"}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleShare(item)}
                        className="flex flex-col items-center gap-1 text-white cursor-pointer"
                        aria-label="Share Short"
                      >
                        <span className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/45 text-white shadow-md backdrop-blur-md transition-transform hover:bg-black/65 active:scale-95">
                          <Share2 className="h-5 w-5" />
                        </span>
                        <span className="text-[11px] font-semibold drop-shadow">Share</span>
                      </button>

                      {item.readingMinutes > 0 ? (
                        <Link
                          href={`/watch/${item.slug}`}
                          className="flex flex-col items-center gap-1 text-white"
                          title="Read full companion article"
                        >
                          <span className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/45 text-emerald-400 shadow-md backdrop-blur-md transition-transform hover:bg-black/65 active:scale-95">
                            <BookOpen className="h-5 w-5" />
                          </span>
                          <span className="text-[11px] font-semibold drop-shadow">Article</span>
                        </Link>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Slide-Up / Side Comments Drawer */}
          {commentsOpenFor ? (
            <div className="fixed inset-0 z-50 flex items-end justify-end bg-black/50 backdrop-blur-xs md:items-stretch">
              <div className="flex h-[72vh] w-full flex-col rounded-t-2xl border-t border-zinc-200 bg-white shadow-2xl md:h-full md:w-96 md:rounded-none md:border-t-0 md:border-l dark:border-zinc-800 dark:bg-zinc-950">
                <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                      Comments ({comments.length})
                    </h3>
                    <p className="truncate text-[11px] text-zinc-500">{commentsOpenFor.title}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCommentsOpenFor(null)}
                    aria-label="Close comments"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto p-4">
                  {loadingComments ? (
                    <div className="flex items-center justify-center gap-2 py-10 text-xs text-zinc-500">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Loading comments...</span>
                    </div>
                  ) : comments.length === 0 ? (
                    <p className="py-10 text-center text-xs text-zinc-500">
                      No comments yet. Be the first to comment!
                    </p>
                  ) : (
                    comments.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-xl border border-zinc-100 bg-zinc-50/70 p-3 dark:border-zinc-800/80 dark:bg-zinc-900/50"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                              {c.authorName}
                            </span>
                            {c.isCreatorReply ? (
                              <Badge variant="info" className="px-1.5 py-0 text-[9px]">
                                Creator
                              </Badge>
                            ) : null}
                          </div>
                          <span className="text-[10px] text-zinc-500">
                            {formatShortDate(c.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                          {c.text}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            if (!initialUser) {
                              setAuthPromptAction("reply to this comment");
                              setAuthPromptOpen(true);
                              return;
                            }
                            setReplyingToId(replyingToId === c.id ? null : c.id);
                            setReplyText("");
                          }}
                          className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                        >
                          <CornerDownRight className="h-3 w-3" />
                          <span>Reply</span>
                        </button>

                        {replyingToId === c.id ? (
                          <div className="mt-2 flex items-center gap-1.5">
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

                        {c.replies && c.replies.length > 0 ? (
                          <div className="mt-2.5 space-y-2 border-l-2 border-zinc-200 pl-2.5 dark:border-zinc-700">
                            {c.replies.map((r) => (
                              <div key={r.id}>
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
                                <p className="mt-0.5 whitespace-pre-wrap break-words text-xs text-zinc-700 dark:text-zinc-300">
                                  {r.text}
                                </p>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ))
                  )}
                </div>

                <form
                  onSubmit={handlePostComment}
                  className="flex items-center gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800"
                >
                  <input
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder={
                      initialUser ? "Add a public comment..." : "Sign in to post a comment..."
                    }
                    disabled={postingComment}
                    className="h-9 flex-1 rounded-lg border border-zinc-200 bg-white px-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  <Button size="sm" type="submit" disabled={postingComment || !commentText.trim()}>
                    {postingComment ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                  </Button>
                </form>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* Graceful Login Prompt Modal for Signed-Out Visitors */}
      <Modal
        open={authPromptOpen}
        onClose={() => setAuthPromptOpen(false)}
        title="Sign in required"
        description={`Sign in to your ${SITE_CONFIG.name} account to ${authPromptAction}.`}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setAuthPromptOpen(false)}>
              Cancel
            </Button>
            <Link href="/login">
              <Button size="sm">Sign In</Button>
            </Link>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
          Your likes, saved Shorts, and comments are saved securely to your account.
        </p>
      </Modal>

      {/* Share / Save Toast */}
      {toastMsg ? (
        <div className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-medium text-white shadow-lg">
          <Check className="h-3.5 w-3.5 text-emerald-400" />
          <span>{toastMsg}</span>
        </div>
      ) : null}
    </div>
  );
}
