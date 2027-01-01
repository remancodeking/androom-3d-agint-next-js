import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { AdminSearchConsoleClient } from "@/components/search-console/AdminSearchConsoleClient";
import { UserSitemapStatusClient } from "@/components/search-console/UserSitemapStatusClient";
import { Button } from "@/components/ui";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { getGscConfigStatusAsync } from "@/lib/google-search-console";
import { User } from "@/models";

export const dynamic = "force-dynamic";

export default async function GoogleSearchConsolePage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;

  if (!session?.sub) {
    redirect("/login?from=/dashboard/search-console");
  }

  // Always check live DB role so role changes in MongoDB take effect immediately
  let isAdmin = session.role === "admin";
  if (isDatabaseConfigured()) {
    try {
      await connectDB();
      const user = await User.findById(session.sub).select("role accountStatus").lean();
      isAdmin = Boolean(user && user.accountStatus !== "suspended" && user.role === "admin");
    } catch {
      isAdmin = false;
    }
  }

  // Regular users ONLY see their own Video Sitemap Approval Status (zero admin controls/data)
  if (!isAdmin) {
    return <UserSitemapStatusClient />;
  }

  const initialConfig = await getGscConfigStatusAsync();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
          <ShieldCheck className="h-4 w-4 text-sky-500" />
          <span>
            Signed in as <strong>Administrator</strong>. Manage pending user video sitemap
            approvals, users, and system-wide analytics inside the dedicated Admin Console.
          </span>
        </div>
        <Link href="/admin">
          <Button size="sm" variant="secondary">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Open Admin Dashboard</span>
          </Button>
        </Link>
      </div>
      <AdminSearchConsoleClient initialConfig={initialConfig} />
    </div>
  );
}
