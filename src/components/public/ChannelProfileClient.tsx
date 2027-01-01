"use client";

import {
  ArrowRight,
  BookOpen,
  Eye,
  Film,
  ListVideo,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { VideoThumbnail } from "@/components/shared/VideoThumbnail";
import { Badge, Card, CardContent, EmptyState, Tabs } from "@/components/ui";
import { SITE_CONFIG } from "@/config/siteConfig";
import { cn, formatDuration, formatShortDate, isRtlText } from "@/lib/utils";
import type { PublicCreatorSummary, PublicVideoCardData } from "./PublicHomeClient";
import { PublicNavbar, type NavbarUser } from "./PublicNavbar";
import { SubscribeButton } from "./SubscribeButton";

type ChannelTab = "videos" | "playlists" | "articles";

export interface ChannelPlaylistItem {
  id: string;
  title: string;
  description: string;
  videoCount: number;
  coverThumbnail: string;
  firstVideoSlug: string | null;
}

export interface ChannelProfileClientProps {
  initialUser: NavbarUser | null;
  profile: PublicCreatorSummary;
  stats: {
    publicVideosCount: number;
    publicPlaylistsCount: number;
    totalViews: number;
    totalVisitors: number;
  };
  videos: PublicVideoCardData[];
  playlists: ChannelPlaylistItem[];
}

export function ChannelProfileClient({
  initialUser,
  profile,
  stats,
  videos,
  playlists,
}: ChannelProfileClientProps) {
  const [tab, setTab] = useState<ChannelTab>("videos");
  const [subscribersCount, setSubscribersCount] = useState(profile.subscribersCount || 0);

  // Record anonymous profile page visit once per mount
  useEffect(() => {
    fetch("/api/public/visit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pageType: "profile",
        profileHandle: profile.handle,
        referrer: typeof document !== "undefined" ? document.referrer || "direct" : "direct",
      }),
    }).catch(() => undefined);
  }, [profile.handle]);

  const articleVideos = videos.filter((v) => Boolean(v.articleSnippet));

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#09090b]">
      <PublicNavbar initialUser={initialUser} />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {/* Creator Channel Hero Card */}
        <Card className="overflow-hidden">
          {profile.bannerUrl ? (
            <div className="h-32 w-full overflow-hidden border-b border-zinc-200 bg-zinc-950 sm:h-48 dark:border-zinc-800">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={profile.bannerUrl}
                alt={`${profile.displayName} banner`}
                className="h-full w-full object-cover"
              />
            </div>
          ) : (
            <div className="h-24 w-full border-b border-zinc-200 bg-gradient-to-r from-zinc-900 via-slate-900 to-zinc-800 sm:h-36 dark:border-zinc-800" />
          )}

          <CardContent className="p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-4 min-w-0">
                {profile.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={profile.avatarUrl}
                    alt={profile.displayName}
                    className="h-16 w-16 shrink-0 rounded-full border-2 border-white object-cover shadow-sm sm:h-20 sm:w-20 dark:border-zinc-900"
                  />
                ) : (
                  <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-zinc-900 text-xl font-semibold text-white sm:h-20 sm:w-20 dark:border-zinc-800 dark:bg-zinc-100 dark:text-zinc-950">
                    {profile.displayName.slice(0, 1).toUpperCase()}
                  </span>
                )}

                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl font-semibold tracking-tight text-zinc-950 sm:text-2xl dark:text-zinc-50">
                      {profile.displayName}
                    </h1>
                    <Badge variant="neutral">
                      {SITE_CONFIG.handlePrefix}
                      {profile.handle}
                    </Badge>
                  </div>
                  <p className="max-w-2xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {profile.bio ||
                      `Official ${SITE_CONFIG.name} creator channel publishing video breakdowns and written essays.`}
                  </p>
                </div>
              </div>

              <div className="flex flex-col items-stretch gap-3 sm:items-end sm:shrink-0">
                <SubscribeButton
                  channelHandle={profile.handle}
                  initialCount={subscribersCount}
                  onCountChange={(nextCount) => setSubscribersCount(nextCount)}
                />
                <div className="grid grid-cols-3 gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-4 py-2.5 text-center dark:border-zinc-800 dark:bg-zinc-900/50">
                  <div>
                    <p className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                      {subscribersCount.toLocaleString()}
                    </p>
                    <p className="text-[11px] text-zinc-500">Subscribers</p>
                  </div>
                  <div>
                    <p className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                      {stats.publicVideosCount.toLocaleString()}
                    </p>
                    <p className="text-[11px] text-zinc-500">Videos</p>
                  </div>
                  <div>
                    <p className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                      {stats.totalViews.toLocaleString()}
                    </p>
                    <p className="text-[11px] text-zinc-500">Views</p>
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Channel Navigation Tabs: Videos, Playlists, Articles */}
        <Tabs<ChannelTab>
          value={tab}
          onChange={setTab}
          options={[
            {
              value: "videos",
              label: "Videos",
              icon: <Film className="h-4 w-4" />,
              count: videos.length,
            },
            {
              value: "playlists",
              label: "Playlists",
              icon: <ListVideo className="h-4 w-4" />,
              count: playlists.length,
            },
            {
              value: "articles",
              label: "Articles",
              icon: <BookOpen className="h-4 w-4" />,
              count: articleVideos.length,
            },
          ]}
        />

        {/* TAB 1: Videos */}
        {tab === "videos" ? (
          videos.length === 0 ? (
            <EmptyState
              icon={<Film className="h-5 w-5" />}
              title="No public videos yet"
              description="This creator hasn't published any public videos yet."
            />
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {videos.map((v) => {
                const rtl = isRtlText(v.title);
                return (
                  <Card
                    key={v.id}
                    className="group flex flex-col overflow-hidden transition-colors hover:border-zinc-300 dark:hover:border-zinc-700"
                  >
                    <Link
                      href={v.videoType === "short" ? `/shorts/${v.slug}` : `/watch/${v.slug}`}
                      className="relative aspect-video w-full overflow-hidden bg-zinc-950"
                    >
                      <VideoThumbnail
                        thumbnailUrl={v.thumbnailUrl}
                        videoUrl={v.videoUrl}
                        alt={v.title}
                        className="transition-transform duration-300 group-hover:scale-105"
                      />
                      {v.durationSec > 0 ? (
                        <span className="absolute right-2 bottom-2 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[11px] text-white">
                          {formatDuration(v.durationSec)}
                        </span>
                      ) : null}
                    </Link>
                    <CardContent className="flex flex-1 flex-col justify-between gap-2.5 p-4">
                      <div className="space-y-1.5">
                        <Link href={`/watch/${v.slug}`}>
                          <h3
                            dir={rtl ? "rtl" : "ltr"}
                            className={cn(
                              "line-clamp-2 text-sm font-semibold leading-snug text-zinc-950 group-hover:text-sky-600 dark:text-zinc-50 dark:group-hover:text-sky-400",
                              rtl && "font-urdu text-right",
                            )}
                          >
                            {v.title}
                          </h3>
                        </Link>
                        {v.articleSnippet ? (
                          <p className="line-clamp-2 text-xs text-zinc-500 dark:text-zinc-400">
                            {v.articleSnippet}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex items-center justify-between border-t border-zinc-100 pt-2.5 text-[11px] text-zinc-500 dark:border-zinc-800/80">
                        <span className="inline-flex items-center gap-1">
                          <Eye className="h-3 w-3" />
                          {v.viewsCount.toLocaleString()} views
                        </span>
                        <span>{formatShortDate(v.createdAt)}</span>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )
        ) : null}

        {/* TAB 2: Playlists */}
        {tab === "playlists" ? (
          playlists.length === 0 ? (
            <EmptyState
              icon={<ListVideo className="h-5 w-5" />}
              title="No public playlists yet"
              description="This creator hasn't organized public playlists yet."
            />
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {playlists.map((pl) => (
                <Card key={pl.id} className="flex flex-col overflow-hidden">
                  <div className="relative aspect-video w-full overflow-hidden border-b border-zinc-200 bg-zinc-950 dark:border-zinc-800">
                    {pl.coverThumbnail ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={pl.coverThumbnail}
                        alt={pl.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-zinc-400">
                        <ListVideo className="h-7 w-7" />
                      </div>
                    )}
                    <span className="absolute right-2.5 bottom-2.5 rounded-md bg-black/80 px-2 py-0.5 text-xs font-medium text-white">
                      {pl.videoCount} {pl.videoCount === 1 ? "video" : "videos"}
                    </span>
                  </div>
                  <CardContent className="flex flex-1 flex-col justify-between gap-3 p-4">
                    <div>
                      <h3 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                        {pl.title}
                      </h3>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                        {pl.description || "Curated video & article series."}
                      </p>
                    </div>
                    {pl.firstVideoSlug ? (
                      <Link
                        href={`/watch/${pl.firstVideoSlug}`}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 hover:underline dark:text-sky-400"
                      >
                        <span>Start Watching Series</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    ) : (
                      <span className="text-xs text-zinc-400">No published videos in playlist</span>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )
        ) : null}

        {/* TAB 3: Articles (Reading-first Editorial View) */}
        {tab === "articles" ? (
          articleVideos.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-5 w-5" />}
              title="No published articles yet"
              description="Companion written articles published with this creator's videos appear here."
            />
          ) : (
            <div className="space-y-3">
              {articleVideos.map((v) => (
                <Card
                  key={v.id}
                  className="transition-colors hover:border-zinc-300 dark:hover:border-zinc-700"
                >
                  <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                          <BookOpen className="h-3.5 w-3.5" />
                          {v.readingMinutes} min read
                        </span>
                        <span>·</span>
                        <span>{formatShortDate(v.createdAt)}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5" />
                          {v.viewsCount.toLocaleString()} views
                        </span>
                      </div>

                      <Link href={`/watch/${v.slug}`} className="block group">
                        <h3 className="text-base font-semibold text-zinc-950 group-hover:text-sky-600 dark:text-zinc-50 dark:group-hover:text-sky-400">
                          {v.title}
                        </h3>
                      </Link>

                      <p className="line-clamp-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                        {v.articleSnippet}
                      </p>
                    </div>

                    <Link
                      href={`/watch/${v.slug}`}
                      className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-sky-600 hover:underline dark:text-sky-400"
                    >
                      <span>Read &amp; Watch</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </CardContent>
                </Card>
              ))}
            </div>
          )
        ) : null}
      </main>
    </div>
  );
}
