"use client";

import { Bell, BookOpen, Eye, Film, Smartphone } from "lucide-react";
import Link from "next/link";
import { VideoThumbnail } from "@/components/shared/VideoThumbnail";
import { Button, EmptyState } from "@/components/ui";
import { SITE_CONFIG } from "@/config/siteConfig";
import { cn, formatDuration, formatShortDate, isRtlText } from "@/lib/utils";
import type { PublicCreatorSummary, PublicVideoCardData } from "./PublicHomeClient";
import { PublicNavbar, type NavbarUser } from "./PublicNavbar";

export interface SubscriptionsClientProps {
  initialUser: NavbarUser | null;
  channels: Array<PublicCreatorSummary & { subscribersCount?: number }>;
  shorts: PublicVideoCardData[];
  videos: PublicVideoCardData[];
}

export function SubscriptionsClient({
  initialUser,
  channels,
  shorts,
  videos,
}: SubscriptionsClientProps) {
  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#09090b]">
      <PublicNavbar initialUser={initialUser} />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              Subscriptions
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Latest videos, Shorts, and essays from {SITE_CONFIG.name} channels you follow.
            </p>
          </div>
          <Link href="/">
            <Button variant="secondary" size="sm">
              Explore All Channels
            </Button>
          </Link>
        </div>

        {!initialUser ? (
          <div className="py-10">
            <EmptyState
              icon={<Bell className="h-5 w-5" />}
              title="Sign in to view your subscriptions"
              description={`Follow your favorite creators on ${SITE_CONFIG.name} to see their newest videos and Shorts in one feed.`}
              action={
                <div className="flex items-center gap-2">
                  <Link href="/login?from=/subscriptions">
                    <Button size="sm">Sign In</Button>
                  </Link>
                  <Link href="/signup">
                    <Button variant="secondary" size="sm">
                      Create Account
                    </Button>
                  </Link>
                </div>
              }
            />
          </div>
        ) : channels.length === 0 ? (
          <div className="py-10">
            <EmptyState
              icon={<Bell className="h-5 w-5" />}
              title="No channel subscriptions yet"
              description="Click Subscribe on any creator's channel or video page to build your personal feed."
              action={
                <Link href="/">
                  <Button size="sm">Browse {SITE_CONFIG.name}</Button>
                </Link>
              }
            />
          </div>
        ) : (
          <>
            {/* Subscribed Channels Strip */}
            <section className="space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Subscribed Channels ({channels.length})
              </h2>
              <div className="flex gap-3 overflow-x-auto pb-2">
                {channels.map((ch) => (
                  <Link
                    key={ch.id}
                    href={`/channel/${ch.handle}`}
                    className="flex shrink-0 items-center gap-2.5 rounded-full border border-zinc-200 bg-white py-1.5 pr-4 pl-1.5 transition-colors hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600"
                  >
                    {ch.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={ch.avatarUrl}
                        alt={ch.displayName}
                        className="h-8 w-8 rounded-full object-cover"
                      />
                    ) : (
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-200 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                        {ch.displayName.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <div className="leading-tight">
                      <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {ch.displayName}
                      </p>
                      <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
                        @{ch.handle} · {(ch.subscribersCount || 0).toLocaleString()} subs
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>

            {/* Subscribed Shorts */}
            {shorts.length > 0 ? (
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-rose-500" />
                  <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                    Latest Shorts
                  </h2>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                  {shorts.map((s) => (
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
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 to-transparent" />
                        <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 text-[11px] font-medium text-white">
                          <Eye className="h-3 w-3" />
                          {s.viewsCount.toLocaleString()}
                        </span>
                      </div>
                      <div className="min-w-0 px-0.5">
                        <h3 className="line-clamp-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          {s.title}
                        </h3>
                        {s.creator ? (
                          <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                            {s.creator.displayName}
                          </p>
                        ) : null}
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            ) : null}

            {/* Subscribed Videos */}
            {videos.length > 0 ? (
              <section className="space-y-4">
                <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                  Latest Videos
                </h2>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {videos.map((v) => {
                    const rtl = isRtlText(v.title);
                    return (
                      <div key={v.id} className="group flex flex-col gap-3">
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
                          {v.durationSec > 0 ? (
                            <span className="absolute right-2 bottom-2 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[11px] text-white">
                              {formatDuration(v.durationSec)}
                            </span>
                          ) : null}
                        </Link>
                        <div className="min-w-0 space-y-1">
                          <Link href={`/watch/${v.slug}`}>
                            <h3
                              dir={rtl ? "rtl" : "ltr"}
                              className={cn(
                                "line-clamp-2 text-sm font-semibold text-zinc-950 group-hover:text-sky-600 dark:text-zinc-50 dark:group-hover:text-sky-400",
                                rtl && "font-urdu text-right",
                              )}
                            >
                              {v.title}
                            </h3>
                          </Link>
                          {v.creator ? (
                            <Link
                              href={`/channel/${v.creator.handle}`}
                              className="block truncate text-xs text-zinc-600 dark:text-zinc-400"
                            >
                              {v.creator.displayName}
                            </Link>
                          ) : null}
                          <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                            <span>{v.viewsCount.toLocaleString()} views</span>
                            <span>·</span>
                            <span>{formatShortDate(v.createdAt)}</span>
                            {v.readingMinutes > 0 ? (
                              <>
                                <span>·</span>
                                <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                                  <BookOpen className="h-3 w-3" />
                                  {v.readingMinutes}m
                                </span>
                              </>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : shorts.length === 0 ? (
              <EmptyState
                icon={<Film className="h-5 w-5" />}
                title="No new uploads yet"
                description="Channels you follow haven't published any public videos or Shorts yet."
              />
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}
