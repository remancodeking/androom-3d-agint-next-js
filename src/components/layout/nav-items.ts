import {
  Activity,
  Film,
  LayoutDashboard,
  PlaySquare,
  Settings,
  Share2,
  Tv2,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

export const MAIN_NAV_ITEMS: readonly NavItem[] = [
  { label: "Overview", href: "/dashboard", icon: LayoutDashboard },
  { label: "Media Library", href: "/dashboard/library", icon: Film },
  { label: "YouTube", href: "/dashboard/youtube", icon: Tv2 },
  { label: "TikTok", href: "/dashboard/tiktok", icon: PlaySquare },
  { label: "Facebook", href: "/dashboard/facebook", icon: Share2 },
  { label: "Activity Logs", href: "/dashboard/logs", icon: Activity },
];

export const SETTINGS_NAV_ITEM: NavItem = {
  label: "Settings",
  href: "/dashboard/settings",
  icon: Settings,
};

export function getPageTitle(pathname: string): string {
  if (pathname === "/dashboard") return "Overview";
  if (pathname.startsWith("/dashboard/library")) return "Media Library";
  if (pathname.startsWith("/dashboard/youtube")) return "YouTube";
  if (pathname.startsWith("/dashboard/tiktok")) return "TikTok";
  if (pathname.startsWith("/dashboard/facebook")) return "Facebook";
  if (pathname.startsWith("/dashboard/logs")) return "Activity Logs";
  if (pathname.startsWith("/dashboard/settings")) return "Settings";
  return "Dashboard";
}
