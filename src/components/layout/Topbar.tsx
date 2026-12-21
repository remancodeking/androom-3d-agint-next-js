"use client";

import { Menu, Settings } from "lucide-react";
import { usePathname } from "next/navigation";
import { useChannelContext } from "@/components/channels/ChannelContext";
import { Badge } from "@/components/ui";
import { getPageTitle } from "./nav-items";
import { ThemeToggle } from "./ThemeToggle";

export interface TopbarProps {
  onOpenMobileMenu: () => void;
}

export function Topbar({ onOpenMobileMenu }: TopbarProps) {
  const pathname = usePathname();
  const title = getPageTitle(pathname);
  const { activeChannel, openChannelSettings } = useChannelContext();

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-zinc-200 bg-white/85 px-4 backdrop-blur-md dark:border-zinc-800/90 dark:bg-[#09090b]/85 md:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open menu"
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 md:hidden cursor-pointer"
        >
          <Menu className="h-4 w-4" />
        </button>
        <h1 className="truncate text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-50 md:text-base">
          {title}
        </h1>
      </div>

      <div className="flex items-center gap-2">
        {activeChannel ? (
          <div className="hidden items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50/80 py-1 pr-1.5 pl-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-900/70 sm:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            <span className="max-w-[140px] truncate font-medium text-zinc-800 dark:text-zinc-200">
              {activeChannel.accountName}
            </span>
            <span className="rounded bg-zinc-200/80 px-1 text-[10px] font-semibold uppercase text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
              {activeChannel.language}
            </span>
            <button
              type="button"
              onClick={() => openChannelSettings(activeChannel)}
              title={`Settings for ${activeChannel.accountName}`}
              aria-label={`Settings for ${activeChannel.accountName}`}
              className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <Badge variant="neutral" className="hidden sm:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Workspace Ready
          </Badge>
        )}
        <div className="md:hidden">
          <ThemeToggle compact />
        </div>
      </div>
    </header>
  );
}
