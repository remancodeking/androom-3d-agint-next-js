"use client";

import {
  BookOpen,
  CloudUpload,
  Eye,
  Film,
  ListVideo,
  Loader2,
  Search,
  Smartphone,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { VideoThumbnail } from "@/components/shared/VideoThumbnail";
import { Button, EmptyState } from "@/components/ui";
import { SITE_CONFIG } from "@/config/siteConfig";
import { cn, formatDuration, formatShortDate, isRtlText } from "@/lib/utils";
import { PublicNavbar, type NavbarUser } from "./PublicNavbar";
import { SubscribeButton } from "./SubscribeButton";

export interface PublicCreatorSummary {
  id: string;
  handle: string;
  displayName: string;
  bio: string;
  category?: string;
  avatarUrl: string;
  bannerUrl: string;
  subscribersCount?: number;
}

interface SearchSuggestionChannel {
  id: string;
  handle: string;
  displayName: string;
  bio: string;
  avatarUrl: string;
  subscribersCount: number;
}

interface SearchSuggestionItem {
  id: string;
  slug: string;
  title: string;
  videoType: "video" | "short";
  videoUrl: string;
  thumbnailUrl: string;
  viewsCount: number;
  creatorName: string;
  creatorHandle: string;
}

export interface PublicVideoCardData {
  id: string;
  slug: string;
  title: string;
  articleSnippet: string;
  readingMinutes: number;
  videoType?: "video" | "short";
  aspectRatio?: "16:9" | "9:16" | "1:1";
  videoUrl: string;
  thumbnailUrl: string;
  durationSec: number;
  playlistId: string | null;
  playlistTitle: string | null;
  viewsCount: number;
  likesCount: number;
  commentsCount?: number;
  createdAt: string;
  creator: PublicCreatorSummary | null;
}

export interface PublicHomeClientProps {
  initialUser: NavbarUser | null;
  initialVideos: PublicVideoCardData[];
  initialVideosHasMore: boolean;
  initialShorts: PublicVideoCardData[];
  initialShortsHasMore: boolean;
}

export function PublicHomeClient({
  initialUser,
  initialVideos,
  initialVideosHasMore,
  initialShorts,
  initialShortsHasMore,
}: PublicHomeClientProps) {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  // Main Videos feed state (Infinite Scroll)
  const [videos, setVideos] = useState<PublicVideoCardData[]>(initialVideos);
  const [videoPage, setVideoPage] = useState(1);
  const [videoHasMore, setVideoHasMore] = useState(initialVideosHasMore);
  const [loadingVideos, setLoadingVideos] = useState(false);

  // Shorts feed state (Infinite Load More)
  const [shorts, setShorts] = useState<PublicVideoCardData[]>(initialShorts);
  const [shortsPage, setShortsPage] = useState(1);
  const [shortsHasMore, setShortsHasMore] = useState(initialShortsHasMore);
  const [loadingShorts, setLoadingShorts] = useState(false);

  const [searching, setSearching] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [suggestChannels, setSuggestChannels] = useState<SearchSuggestionChannel[]>([]);
  const [suggestItems, setSuggestItems] = useState<SearchSuggestionItem[]>([]);
  const [suggestQueries, setSuggestQueries] = useState<string[]>([]);
  const [matchedChannels, setMatchedChannels] = useState<SearchSuggestionChannel[]>([]);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const isFirstSearchEffect = useRef(true);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    window.addEventListener("mousedown", onOutside);
    return () => window.removeEventListener("mousedown", onOutside);
  }, []);

  // Debounce top search bar input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 260);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Instant search suggestions as the user types
  useEffect(() => {
    const q = searchInput.trim();
    if (!q) {
      setSuggestChannels([]);
      setSuggestItems([]);
      setSuggestQueries([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      fetch(`/api/public/search/suggest?q=${encodeURIComponent(q)}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then(
          (
            json: {
              channels?: SearchSuggestionChannel[];
              items?: SearchSuggestionItem[];
              queries?: string[];
            } | null,
          ) => {
            if (cancelled || !json) return;
            setSuggestChannels(json.channels || []);
            setSuggestItems(json.items || []);
            setSuggestQueries(json.queries || []);
          },
        )
        .catch(() => undefined);
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchInput]);

  // Refetch Videos, Shorts, and matching Channels when search query changes
  useEffect(() => {
    if (isFirstSearchEffect.current) {
      isFirstSearchEffect.current = false;
      return;
    }

    let cancelled = false;
    setSearching(true);
    const qsBase = debouncedSearch ? `&search=${encodeURIComponent(debouncedSearch)}` : "";

    Promise.all([
      fetch(`/api/public/videos?type=video&page=1&limit=12${qsBase}`, { cache: "no-store" }).then(
        (r) => (r.ok ? r.json() : null),
      ),
      fetch(`/api/public/videos?type=short&page=1&limit=10${qsBase}`, { cache: "no-store" }).then(
        (r) => (r.ok ? r.json() : null),
      ),
      debouncedSearch
        ? fetch(`/api/public/search/suggest?q=${encodeURIComponent(debouncedSearch)}`, {
            cache: "no-store",
          }).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve({ channels: [] }),
    ])
      .then(([vJson, sJson, cJson]) => {
        if (cancelled) return;
        if (vJson) {
          setVideos(vJson.items || []);
          setVideoPage(1);
          setVideoHasMore(Boolean(vJson.hasMore));
        }
        if (sJson) {
          setShorts(sJson.items || []);
          setShortsPage(1);
          setShortsHasMore(Boolean(sJson.hasMore));
        }
        setMatchedChannels((cJson?.channels as SearchSuggestionChannel[]) || []);
      })
      .finally(() => {
        if (!cancelled) setSearching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedSearch]);

  const loadMoreVideos = useCallback(async () => {
    if (loadingVideos || !videoHasMore) return;
    setLoadingVideos(true);
    try {
      const next = videoPage + 1;
      const qs = new URLSearchParams({
        type: "video",
        page: String(next),
        limit: "12",
      });
      if (debouncedSearch) qs.set("search", debouncedSearch);

      const res = await fetch(`/api/public/videos?${qs.toString()}`, { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as { items?: PublicVideoCardData[]; hasMore?: boolean };
      const incoming = json.items || [];
      setVideos((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...incoming.filter((x) => !seen.has(x.id))];
      });
      setVideoPage(next);
      setVideoHasMore(Boolean(json.hasMore));
    } finally {
      setLoadingVideos(false);
    }
  }, [loadingVideos, videoHasMore, videoPage, debouncedSearch]);

  const loadMoreShorts = useCallback(async () => {
    if (loadingShorts || !shortsHasMore) return;
    setLoadingShorts(true);
    try {
      const next = shortsPage + 1;
      const qs = new URLSearchParams({
        type: "short",
        page: String(next),
        limit: "10",
      });
      if (debouncedSearch) qs.set("search", debouncedSearch);

      const res = await fetch(`/api/public/videos?${qs.toString()}`, { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as { items?: PublicVideoCardData[]; hasMore?: boolean };
      const incoming = json.items || [];
      setShorts((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...incoming.filter((x) => !seen.has(x.id))];
      });
      setShortsPage(next);
      setShortsHasMore(Boolean(json.hasMore));
    } finally {
      setLoadingShorts(false);
    }
  }, [loadingShorts, shortsHasMore, shortsPage, debouncedSearch]);

  // IntersectionObserver for smooth Infinite Scroll on the main Videos feed
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !videoHasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadMoreVideos();
        }
      },
      { rootMargin: "260px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [videoHasMore, loadMoreVideos]);

  const hasAnyContent = videos.length > 0 || shorts.length > 0 || matchedChannels.length > 0;
  const showSuggestDropdown =
    searchFocused &&
    searchInput.trim().length > 0 &&
    (suggestChannels.length > 0 || suggestItems.length > 0 || suggestQueries.length > 0);

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#09090b]">
      <PublicNavbar initialUser={initialUser} />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-5 sm:px-6 sm:py-6">
        {/* Clean YouTube-Style Top Search Bar + Live Suggestions Dropdown */}
        <div ref={searchBoxRef} className="relative mx-auto w-full max-w-2xl">
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-zinc-400" />
            <input
              type="search"
              value={searchInput}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setSearchFocused(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape" || e.key === "Enter") {
                  setSearchFocused(false);
                }
              }}
              placeholder={`Search videos, Shorts, articles, or channels on ${SITE_CONFIG.name}...`}
              aria-label="Search videos and channels"
              className="h-11 w-full rounded-full border border-zinc-200 bg-white pr-10 pl-10 text-sm text-zinc-900 shadow-xs placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-zinc-600"
            />
            {searching ? (
              <Loader2 className="absolute right-3.5 h-4 w-4 animate-spin text-zinc-400" />
            ) : searchInput ? (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setSearchFocused(false);
                }}
                aria-label="Clear search"
                className="absolute right-3 rounded-full p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>

          {showSuggestDropdown ? (
            <div className="absolute top-full right-0 left-0 z-30 mt-2 overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-950">
              {suggestQueries.length > 0 ? (
                <div className="border-b border-zinc-100 p-1.5 dark:border-zinc-800/80">
                  {suggestQueries.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => {
                        setSearchInput(q);
                        setSearchFocused(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-900 cursor-pointer"
                    >
                      <Search className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                      <span className="truncate">{q}</span>
                    </button>
                  ))}
                </div>
              ) : null}

              {suggestChannels.length > 0 ? (
                <div className="border-b border-zinc-100 p-2 dark:border-zinc-800/80">
                  <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Channels
                  </p>
                  {suggestChannels.map((ch) => (
                    <Link
                      key={ch.id}
                      href={`/channel/${ch.handle}`}
                      onClick={() => setSearchFocused(false)}
                      className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                    >
                      {ch.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={ch.avatarUrl}
                          alt={ch.displayName}
                          className="h-7 w-7 rounded-full object-cover"
                        />
                      ) : (
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-zinc-200 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                          {ch.displayName.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          {ch.displayName}
                        </p>
                        <p className="truncate text-[10px] text-zinc-500">
                          @{ch.handle} · {ch.subscribersCount.toLocaleString()} subscribers
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : null}

              {suggestItems.length > 0 ? (
                <div className="p-2">
                  <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Videos &amp; Shorts
                  </p>
                  {suggestItems.slice(0, 4).map((item) => (
                    <Link
                      key={item.id}
                      href={item.videoType === "short" ? `/shorts/${item.slug}` : `/watch/${item.slug}`}
                      onClick={() => setSearchFocused(false)}
                      className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                    >
                      <div className="h-9 w-16 shrink-0 overflow-hidden rounded border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
                        <VideoThumbnail
                          thumbnailUrl={item.thumbnailUrl}
                          videoUrl={item.videoUrl}
                          alt={item.title}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">
                          {item.title}
                        </p>
                        <p className="truncate text-[10px] text-zinc-500">
                          {item.videoType === "short" ? "Short" : "Video"}
                          {item.creatorName ? ` · ${item.creatorName}` : ""}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Minimal Empty State when ZERO real published videos or Shorts exist */}
        {!hasAnyContent && !searching ? (
          <div className="py-10">
            <EmptyState
              icon={<Film className="h-5 w-5" />}
              title={debouncedSearch ? "No matching videos found" : "No videos published yet"}
              description={
                debouncedSearch
                  ? `No published videos, Shorts, or channels matched "${debouncedSearch}".`
                  : "Uploaded videos marked Published by creators will appear here automatically."
              }
              action={
                debouncedSearch ? (
                  <Button variant="secondary" size="sm" onClick={() => setSearchInput("")}>
                    Clear Search
                  </Button>
                ) : initialUser ? (
                  <Link href="/dashboard/public-videos">
                    <Button size="sm">
                      <CloudUpload className="h-4 w-4" />
                      <span>Upload Your First Video</span>
                    </Button>
                  </Link>
                ) : (
                  <div className="flex items-center gap-2">
                    <Link href="/login">
                      <Button variant="secondary" size="sm">
                        Sign In
                      </Button>
                    </Link>
                    <Link href="/signup">
                      <Button size="sm">Create Creator Account</Button>
                    </Link>
                  </div>
                )
              }
            />
          </div>
        ) : (
          <>
            {/* MATCHING CHANNELS (Shown when searching) */}
            {debouncedSearch && matchedChannels.length > 0 ? (
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-sky-500" />
                  <h2 className="text-base font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                    Channels
                  </h2>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {matchedChannels.map((ch) => (
                    <div
                      key={ch.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/60"
                    >
                      <Link
                        href={`/channel/${ch.handle}`}
                        className="flex min-w-0 flex-1 items-center gap-3"
                      >
                        {ch.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={ch.avatarUrl}
                            alt={ch.displayName}
                            className="h-11 w-11 shrink-0 rounded-full object-cover"
                          />
                        ) : (
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-sm font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                            {ch.displayName.slice(0, 1).toUpperCase()}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-zinc-950 hover:underline dark:text-zinc-50">
                            {ch.displayName}
                          </p>
                          <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                            @{ch.handle} · {ch.subscribersCount.toLocaleString()} subscribers
                          </p>
                        </div>
                      </Link>
                      <SubscribeButton
                        channelHandle={ch.handle}
                        initialCount={ch.subscribersCount}
                        compact
                      />
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {/* SHORTS SECTION (Dedicated 9:16 Vertical Cards directly below Search) */}
            {shorts.length > 0 ? (
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Smartphone className="h-4 w-4 text-rose-500" />
                    <h2 className="text-base font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                      Shorts
                    </h2>
                  </div>
                  <Link
                    href="/shorts"
                    className="text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                  >
                    Watch Feed →
                  </Link>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                  {shorts.map((s) => {
                    const rtl = isRtlText(s.title);
                    return (
                      <Link
                        key={s.id}
                        href={`/shorts/${s.slug}`}
                        className="group flex flex-col gap-2"
                      >
                        <div className="relative aspect-[9/16] w-full overflow-hidden rounded-xl border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
                          <VideoThumbnail
                            thumbnailUrl={s.thumbnailUrl}
                            videoUrl={s.videoUrl}
                            alt={s.title}
                            className="transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                          <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 text-[11px] font-medium text-white drop-shadow">
                            <Eye className="h-3 w-3" />
                            {s.viewsCount.toLocaleString()}
                          </span>
                          {s.durationSec > 0 ? (
                            <span className="absolute right-2 bottom-2 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] text-white">
                              {formatDuration(s.durationSec)}
                            </span>
                          ) : null}
                        </div>

                        <div className="min-w-0 px-0.5">
                          <h3
                            dir={rtl ? "rtl" : "ltr"}
                            className={cn(
                              "line-clamp-2 text-xs font-semibold leading-snug text-zinc-900 group-hover:text-sky-600 dark:text-zinc-100 dark:group-hover:text-sky-400",
                              rtl && "font-urdu text-right",
                            )}
                          >
                            {s.title}
                          </h3>
                          {s.creator ? (
                            <p className="mt-0.5 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                              {s.creator.displayName}
                            </p>
                          ) : null}
                        </div>
                      </Link>
                    );
                  })}
                </div>

                {shortsHasMore ? (
                  <div className="flex justify-center pt-1">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={loadingShorts}
                      onClick={() => void loadMoreShorts()}
                    >
                      {loadingShorts ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Loading more Shorts...</span>
                        </>
                      ) : (
                        <span>Load More Shorts</span>
                      )}
                    </Button>
                  </div>
                ) : null}
              </section>
            ) : null}

            {/* MAIN VIDEOS FEED (YouTube-Style Grid + Infinite Scroll) */}
            {videos.length > 0 ? (
              <section className="space-y-4">
                {shorts.length > 0 ? (
                  <div className="border-t border-zinc-200/80 pt-5 dark:border-zinc-800/80">
                    <h2 className="text-base font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                      Videos
                    </h2>
                  </div>
                ) : null}

                <div className="grid grid-cols-1 gap-x-5 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
                  {videos.map((v) => {
                    const rtl = isRtlText(v.title);
                    return (
                      <div key={v.id} className="group flex flex-col gap-3">
                        {/* 16:9 Real Thumbnail or Automatic 2.5s Video Frame */}
                        <Link
                          href={`/watch/${v.slug}`}
                          className="relative aspect-video w-full overflow-hidden rounded-xl border border-zinc-200 bg-zinc-950 dark:border-zinc-800"
                        >
                          <VideoThumbnail
                            thumbnailUrl={v.thumbnailUrl}
                            videoUrl={v.videoUrl}
                            alt={v.title}
                            className="transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                          {v.playlistTitle ? (
                            <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
                              <ListVideo className="h-3 w-3" />
                              <span className="max-w-[160px] truncate">{v.playlistTitle}</span>
                            </span>
                          ) : null}
                          {v.durationSec > 0 ? (
                            <span className="absolute right-2 bottom-2 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[11px] font-medium text-white">
                              {formatDuration(v.durationSec)}
                            </span>
                          ) : null}
                        </Link>

                        {/* YouTube-Style Avatar + Title + Channel + Views/Time Row */}
                        <div className="flex items-start gap-3 px-0.5">
                          {v.creator ? (
                            <Link
                              href={`/channel/${v.creator.handle}`}
                              className="mt-0.5 shrink-0"
                              title={v.creator.displayName}
                            >
                              {v.creator.avatarUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={v.creator.avatarUrl}
                                  alt={v.creator.displayName}
                                  className="h-9 w-9 rounded-full border border-zinc-200 object-cover dark:border-zinc-800"
                                />
                              ) : (
                                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-200 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                                  {v.creator.displayName.slice(0, 1).toUpperCase()}
                                </span>
                              )}
                            </Link>
                          ) : null}

                          <div className="min-w-0 flex-1 space-y-1">
                            <Link href={`/watch/${v.slug}`} className="block">
                              <h3
                                dir={rtl ? "rtl" : "ltr"}
                                className={cn(
                                  "line-clamp-2 text-sm font-semibold leading-snug text-zinc-950 transition-colors group-hover:text-sky-600 dark:text-zinc-50 dark:group-hover:text-sky-400",
                                  rtl && "font-urdu text-right",
                                )}
                              >
                                {v.title}
                              </h3>
                            </Link>

                            {v.creator ? (
                              <Link
                                href={`/channel/${v.creator.handle}`}
                                className="block truncate text-xs text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                              >
                                {v.creator.displayName}
                              </Link>
                            ) : null}

                            <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                              <span>{v.viewsCount.toLocaleString()} views</span>
                              <span>·</span>
                              <span>{formatShortDate(v.createdAt)}</span>
                              {v.readingMinutes > 0 ? (
                                <>
                                  <span>·</span>
                                  <span className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400">
                                    <BookOpen className="h-3 w-3" />
                                    {v.readingMinutes}m article
                                  </span>
                                </>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Infinite Scroll Sentinel */}
                <div ref={sentinelRef} className="flex justify-center py-6">
                  {loadingVideos ? (
                    <span className="inline-flex items-center gap-2 text-xs text-zinc-500">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Loading more videos...</span>
                    </span>
                  ) : videoHasMore ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void loadMoreVideos()}
                    >
                      Load More Videos
                    </Button>
                  ) : null}
                </div>
              </section>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}
