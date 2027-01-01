"use client";

import { LogOut, ShieldCheck, User as UserIcon, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { SITE_CONFIG } from "@/config/siteConfig";
import { cn } from "@/lib/utils";
import { MAIN_NAV_ITEMS, SETTINGS_NAV_ITEM } from "./nav-items";
import type { SidebarUser } from "./Sidebar";
import { ThemeToggle } from "./ThemeToggle";

export interface MobileDrawerProps {
  open: boolean;
  onClose: () => void;
  user: SidebarUser;
  onLogout: () => Promise<void>;
}

export function MobileDrawer({ open, onClose, user, onLogout }: MobileDrawerProps) {
  const pathname = usePathname();
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    onClose();
  }, [pathname, onClose]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const SettingsIcon = SETTINGS_NAV_ITEM.icon;
  const settingsActive = pathname.startsWith(SETTINGS_NAV_ITEM.href);

  return (
    <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
      <div className="fixed inset-0 bg-black/60 backdrop-blur-[2px]" onClick={onClose} />
      <div className="fixed inset-y-0 left-0 flex w-72 max-w-[82vw] flex-col border-r border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-[#0c0c0f]">
        <div className="flex h-14 items-center justify-between border-b border-zinc-200 px-4 dark:border-zinc-800">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={SITE_CONFIG.iconPath}
              alt={SITE_CONFIG.name}
              className="h-8 w-8 rounded-lg"
            />
            <div>
              <p className="text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                {SITE_CONFIG.name}
              </p>
              <p className="text-[10px] text-zinc-500 dark:text-zinc-400">Creator Studio</p>
            </div>
          </Link>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
          {MAIN_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/dashboard"
                ? pathname === "/dashboard"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
                  active
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                    : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}

          {user.role === "admin" ? (
            <Link
              href="/admin"
              className={cn(
                "mt-2 flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-semibold transition-colors",
                pathname.startsWith("/admin")
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                  : "text-sky-600 hover:bg-sky-50 dark:text-sky-400 dark:hover:bg-sky-500/10",
              )}
            >
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>Admin Dashboard</span>
            </Link>
          ) : null}
        </nav>

        <div className="space-y-1.5 border-t border-zinc-200 p-3 dark:border-zinc-800">
          <Link
            href={SETTINGS_NAV_ITEM.href}
            className={cn(
              "flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-xs font-medium transition-colors",
              settingsActive
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100",
            )}
          >
            <SettingsIcon className="h-4 w-4 shrink-0" />
            <span>Settings</span>
          </Link>

          <ThemeToggle />

          <div className="mt-2 rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 dark:border-zinc-800 dark:bg-zinc-900/60">
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                <UserIcon className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  {user.name}
                </p>
                <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">{user.email}</p>
              </div>
            </div>
            <button
              type="button"
              disabled={loggingOut}
              onClick={async () => {
                setLoggingOut(true);
                try {
                  await onLogout();
                } finally {
                  setLoggingOut(false);
                }
              }}
              className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-red-400 dark:hover:bg-red-500/10 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{loggingOut ? "Signing out..." : "Sign out"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
