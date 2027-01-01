"use client";

import {
  ChevronsLeft,
  ChevronsRight,
  LogOut,
  ShieldCheck,
  User as UserIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { SITE_CONFIG } from "@/config/siteConfig";
import { cn } from "@/lib/utils";
import { MAIN_NAV_ITEMS, SETTINGS_NAV_ITEM } from "./nav-items";
import { ThemeToggle } from "./ThemeToggle";

export interface SidebarUser {
  name: string;
  email: string;
  role?: "admin" | "user";
}

export interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  user: SidebarUser;
  onLogout: () => Promise<void>;
}

export function Sidebar({ collapsed, onToggleCollapse, user, onLogout }: SidebarProps) {
  const pathname = usePathname();
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await onLogout();
    } finally {
      setLoggingOut(false);
    }
  };

  const SettingsIcon = SETTINGS_NAV_ITEM.icon;
  const settingsActive = pathname.startsWith(SETTINGS_NAV_ITEM.href);

  return (
    <aside
      className={cn(
        "hidden md:sticky md:top-0 md:flex md:h-screen md:flex-col md:shrink-0 border-r border-zinc-200 bg-white transition-[width] duration-200 dark:border-zinc-800/90 dark:bg-[#0c0c0f]",
        collapsed ? "w-16" : "w-60",
      )}
    >
      {/* Brand Header */}
      <div
        className={cn(
          "flex h-14 items-center border-b border-zinc-200 dark:border-zinc-800/90",
          collapsed ? "justify-center px-2" : "justify-between px-4",
        )}
      >
        <Link
          href="/dashboard"
          className={cn("flex items-center gap-2.5 overflow-hidden", collapsed && "justify-center")}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={SITE_CONFIG.iconPath}
            alt={SITE_CONFIG.name}
            className="h-8 w-8 shrink-0 rounded-lg"
          />
          {!collapsed ? (
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                {SITE_CONFIG.name}
              </p>
              <p className="truncate text-[10px] text-zinc-500 dark:text-zinc-400">
                Creator Studio
              </p>
            </div>
          ) : null}
        </Link>

        {!collapsed ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
          >
            <ChevronsLeft className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {/* Expand button when collapsed */}
      {collapsed ? (
        <div className="flex justify-center border-b border-zinc-100 py-2 dark:border-zinc-800/70">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
          >
            <ChevronsRight className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* Main Navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3" aria-label="Primary navigation">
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
              title={collapsed ? item.label : undefined}
              className={cn(
                "flex h-9 items-center gap-2.5 rounded-lg text-xs font-medium transition-colors",
                collapsed ? "justify-center px-0" : "px-2.5",
                active
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                  : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100",
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {!collapsed ? <span className="truncate">{item.label}</span> : null}
            </Link>
          );
        })}

        {/* Admin-Only Sidebar Link (Strictly hidden for regular users) */}
        {user.role === "admin" ? (
          <div className="pt-2">
            {!collapsed ? (
              <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Administration
              </p>
            ) : null}
            <Link
              href="/admin"
              title={collapsed ? "Admin Dashboard" : undefined}
              className={cn(
                "flex h-9 items-center gap-2.5 rounded-lg text-xs font-medium transition-colors",
                collapsed ? "justify-center px-0" : "px-2.5",
                pathname.startsWith("/admin")
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                  : "text-sky-600 hover:bg-sky-50 dark:text-sky-400 dark:hover:bg-sky-500/10",
              )}
            >
              <ShieldCheck className="h-4 w-4 shrink-0" />
              {!collapsed ? <span className="truncate">Admin Dashboard</span> : null}
            </Link>
          </div>
        ) : null}
      </nav>

      {/* Bottom Footer Area: Settings, Theme Toggle, Profile & Logout */}
      <div className="relative border-t border-zinc-200 p-2.5 dark:border-zinc-800/90">
        <div className={cn("flex flex-col gap-1", collapsed && "items-center")}>
          <Link
            href={SETTINGS_NAV_ITEM.href}
            title={collapsed ? "Settings" : undefined}
            className={cn(
              "flex h-9 items-center gap-2.5 rounded-lg text-xs font-medium transition-colors",
              collapsed ? "w-9 justify-center px-0" : "w-full px-2.5",
              settingsActive
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100",
            )}
          >
            <SettingsIcon className="h-4 w-4 shrink-0" />
            {!collapsed ? <span>Settings</span> : null}
          </Link>

          <ThemeToggle compact={collapsed} />

          {/* Profile Trigger + Popover */}
          <div className="relative w-full pt-1">
            {profileMenuOpen ? (
              <div
                className={cn(
                  "absolute bottom-full z-40 mb-2 rounded-lg border border-zinc-200 bg-white p-1.5 shadow-lg dark:border-zinc-800 dark:bg-zinc-950",
                  collapsed ? "left-0 w-48" : "right-0 left-0",
                )}
              >
                <div className="border-b border-zinc-100 px-2.5 py-2 dark:border-zinc-800">
                  <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    {user.name}
                  </p>
                  <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                    {user.email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="mt-1 flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10 cursor-pointer"
                >
                  <LogOut className="h-4 w-4 shrink-0" />
                  <span>{loggingOut ? "Signing out..." : "Sign out"}</span>
                </button>
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => setProfileMenuOpen((v) => !v)}
              title={collapsed ? `${user.name} (${user.email})` : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-lg border border-zinc-200 bg-zinc-50/70 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:bg-zinc-800/80 cursor-pointer",
                collapsed ? "mx-auto h-9 w-9 justify-center p-0" : "w-full px-2.5 py-2",
              )}
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                <UserIcon className="h-3.5 w-3.5" />
              </span>
              {!collapsed ? (
                <div className="min-w-0 flex-1 text-left">
                  <p className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">
                    {user.name}
                  </p>
                  <p className="truncate text-[10px] text-zinc-500 dark:text-zinc-400">
                    {user.email}
                  </p>
                </div>
              ) : null}
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
