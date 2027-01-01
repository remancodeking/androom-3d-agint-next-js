"use client";

import { Menu, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { getPageTitle } from "./nav-items";
import type { SidebarUser } from "./Sidebar";
import { ThemeToggle } from "./ThemeToggle";

export interface TopbarProps {
  onOpenMobileMenu: () => void;
  user?: SidebarUser;
}

export function Topbar({ onOpenMobileMenu, user }: TopbarProps) {
  const pathname = usePathname();
  const title = getPageTitle(pathname);
  const isAdmin = user?.role === "admin";
  const onAdminPage = pathname.startsWith("/admin");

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
        {isAdmin ? (
          <Link
            href={onAdminPage ? "/dashboard" : "/admin"}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-sky-500" />
            <span>{onAdminPage ? "Creator Studio" : "Admin Dashboard"}</span>
          </Link>
        ) : null}
        <div className="md:hidden">
          <ThemeToggle compact />
        </div>
      </div>
    </header>
  );
}
