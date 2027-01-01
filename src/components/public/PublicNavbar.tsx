"use client";

import {
  ChevronDown,
  LayoutDashboard,
  LogOut,
  ShieldCheck,
  User as UserIcon,
  Video,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { Button } from "@/components/ui";
import { SITE_CONFIG } from "@/config/siteConfig";

export interface NavbarUser {
  id: string;
  name: string;
  email: string;
  role?: "admin" | "user";
  avatarUrl?: string;
}

export interface PublicNavbarProps {
  initialUser?: NavbarUser | null;
}

export function PublicNavbar({ initialUser }: PublicNavbarProps) {
  const router = useRouter();
  const menuRef = useRef<HTMLDivElement>(null);
  const [user, setUser] = useState<NavbarUser | null | undefined>(initialUser);
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (initialUser !== undefined) return;
    let cancelled = false;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { user?: NavbarUser } | null) => {
        if (!cancelled) setUser(json?.user || null);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      });
    return () => {
      cancelled = true;
    };
  }, [initialUser]);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onOutside);
    return () => window.removeEventListener("mousedown", onOutside);
  }, [menuOpen]);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      setUser(null);
      setMenuOpen(false);
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200/90 bg-white/90 backdrop-blur-md dark:border-zinc-800/90 dark:bg-[#09090b]/90">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        {/* Left: Editorial Brand Mark */}
        <div className="flex items-center gap-6 min-w-0">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={SITE_CONFIG.iconPath}
              alt={SITE_CONFIG.name}
              className="h-8 w-8 rounded-lg shadow-xs"
            />
            <div className="leading-tight">
              <span className="block text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                {SITE_CONFIG.name}
              </span>
              <span className="hidden text-[10px] text-zinc-500 sm:block dark:text-zinc-400">
                {SITE_CONFIG.domain}
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Public navigation">
            <Link
              href="/"
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100"
            >
              Explore
            </Link>
            <Link
              href="/shorts"
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100"
            >
              Shorts
            </Link>
            <Link
              href="/subscriptions"
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100"
            >
              Subscriptions
            </Link>
          </nav>
        </div>

        {/* Right: Theme Toggle + Auth Controls */}
        <div className="flex items-center gap-2">
          <ThemeToggle compact />

          {user === undefined ? (
            <div className="h-8 w-28 animate-pulse rounded-lg bg-zinc-100 dark:bg-zinc-800" />
          ) : user ? (
            <div className="flex items-center gap-2" ref={menuRef}>
              {user.role === "admin" ? (
                <Link href="/admin">
                  <Button size="sm" variant="secondary">
                    <ShieldCheck className="h-3.5 w-3.5 text-sky-500" />
                    <span className="hidden sm:inline">Admin Dashboard</span>
                    <span className="sm:hidden">Admin</span>
                  </Button>
                </Link>
              ) : null}
              <Link href="/dashboard">
                <Button size="sm">
                  <LayoutDashboard className="h-3.5 w-3.5" />
                  <span>Dashboard</span>
                </Button>
              </Link>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((v) => !v)}
                  aria-label="Account menu"
                  aria-expanded={menuOpen}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  {user.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={user.avatarUrl}
                      alt={user.name}
                      className="h-5 w-5 rounded-full object-cover"
                    />
                  ) : (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-zinc-200 text-[10px] font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                      {(user.name || "U").slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
                </button>

                {menuOpen ? (
                  <div className="absolute top-full right-0 z-50 mt-2 w-56 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-lg dark:border-zinc-800 dark:bg-zinc-950">
                    <div className="border-b border-zinc-100 px-2.5 py-2 dark:border-zinc-800">
                      <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {user.name}
                      </p>
                      <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                        {user.email}
                      </p>
                    </div>
                    <div className="mt-1 space-y-0.5">
                      {user.role === "admin" ? (
                        <Link
                          href="/admin"
                          onClick={() => setMenuOpen(false)}
                          className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-sky-600 hover:bg-sky-50 dark:text-sky-400 dark:hover:bg-sky-500/10"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          <span>Admin Dashboard</span>
                        </Link>
                      ) : null}
                      <Link
                        href="/dashboard"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900"
                      >
                        <LayoutDashboard className="h-3.5 w-3.5" />
                        <span>Studio Overview</span>
                      </Link>
                      <Link
                        href="/dashboard/public-videos"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900"
                      >
                        <Video className="h-3.5 w-3.5" />
                        <span>Public Video Studio</span>
                      </Link>
                      <Link
                        href="/dashboard/settings"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900"
                      >
                        <UserIcon className="h-3.5 w-3.5" />
                        <span>Account Settings</span>
                      </Link>
                      <button
                        type="button"
                        disabled={signingOut}
                        onClick={() => void handleSignOut()}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10 cursor-pointer"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>{signingOut ? "Signing out..." : "Sign Out"}</span>
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link href="/login">
                <Button variant="ghost" size="sm">
                  Sign In
                </Button>
              </Link>
              <Link href="/signup">
                <Button size="sm">Sign Up</Button>
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
