import { ArrowLeft, Lock, ShieldAlert } from "lucide-react";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import type React from "react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Badge, Button, Card, CardContent } from "@/components/ui";
import { SITE_CONFIG } from "@/config/siteConfig";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { User } from "@/models";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_COOKIE_NAME)?.value;
  const session = accessToken ? await verifyAccessToken(accessToken) : null;

  if (!session?.sub) {
    redirect("/login?from=/admin");
  }

  // STRICT SERVER-SIDE RBAC CHECK (JWT + MongoDB)
  let isAdmin = session.role === "admin";
  let userName = session.name || "User";
  let userEmail = session.email || "";

  if (isDatabaseConfigured()) {
    try {
      await connectDB();
      const dbUser = await User.findById(session.sub)
        .select("name email role accountStatus")
        .lean();
      if (!dbUser || dbUser.accountStatus === "suspended") {
        redirect("/login");
      }
      isAdmin = dbUser.role === "admin";
      userName = dbUser.name;
      userEmail = dbUser.email;
    } catch {
      isAdmin = false;
    }
  }

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 dark:bg-[#09090b]">
        <Card className="w-full max-w-md">
          <CardContent className="flex flex-col items-center p-8 text-center">
            <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-red-200 bg-red-50 text-red-600 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">
              <Lock className="h-5 w-5" />
            </span>
            <Badge variant="danger" className="mb-3">
              <ShieldAlert className="h-3 w-3" />
              <span>403 Forbidden</span>
            </Badge>
            <h1 className="text-lg font-semibold text-zinc-950 dark:text-zinc-50">
              Administrator Access Required
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              Your {SITE_CONFIG.name} account does not have administrator privileges. Admin
              analytics, user management, and Google Search Console controls are strictly restricted.
            </p>
            <div className="mt-5 flex items-center gap-2">
              <Link href="/dashboard">
                <Button size="sm">
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Return to Dashboard</span>
                </Button>
              </Link>
              <Link href="/">
                <Button size="sm" variant="secondary">
                  Home
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <DashboardShell
      user={{
        name: userName,
        email: userEmail,
        role: "admin",
      }}
    >
      {children}
    </DashboardShell>
  );
}
