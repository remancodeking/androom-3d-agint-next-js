"use client";

import { useRouter } from "next/navigation";
import type React from "react";
import { useCallback, useState } from "react";
import { ChannelProvider } from "@/components/channels/ChannelContext";
import { ChannelSettingsModal } from "@/components/channels/ChannelSettingsModal";
import { MobileDrawer } from "./MobileDrawer";
import { Sidebar, type SidebarUser } from "./Sidebar";
import { Topbar } from "./Topbar";

export interface DashboardShellProps {
  user: SidebarUser;
  children: React.ReactNode;
}

export function DashboardShell({ user, children }: DashboardShellProps) {
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleCloseMobile = useCallback(() => {
    setMobileOpen(false);
  }, []);

  const handleLogout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/");
    router.refresh();
  }, [router]);

  return (
    <ChannelProvider>
      <div className="flex min-h-screen w-full bg-zinc-50 dark:bg-[#09090b]">
        <Sidebar
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((c) => !c)}
          user={user}
          onLogout={handleLogout}
        />

        <MobileDrawer
          open={mobileOpen}
          onClose={handleCloseMobile}
          user={user}
          onLogout={handleLogout}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar onOpenMobileMenu={() => setMobileOpen(true)} user={user} />
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 md:px-6 md:py-6">
            {children}
          </main>
        </div>

        <ChannelSettingsModal />
      </div>
    </ChannelProvider>
  );
}
