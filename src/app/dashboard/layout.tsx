import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type React from "react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { User } from "@/models";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_COOKIE_NAME)?.value;
  const session = accessToken ? await verifyAccessToken(accessToken) : null;

  if (!session) {
    redirect("/");
  }

  let role: "admin" | "user" = session.role === "admin" ? "admin" : "user";
  let name = session.name || "Creator";
  let email = session.email || "creator@vidbrix.com";

  if (isDatabaseConfigured()) {
    try {
      await connectDB();
      const dbUser = await User.findById(session.sub)
        .select("name email role accountStatus")
        .lean();
      if (dbUser) {
        if (dbUser.accountStatus === "suspended") {
          redirect("/login");
        }
        role = dbUser.role === "admin" ? "admin" : "user";
        name = dbUser.name;
        email = dbUser.email;
      }
    } catch {
      // Fallback to JWT session
    }
  }

  return (
    <DashboardShell
      user={{
        name,
        email,
        role,
      }}
    >
      {children}
    </DashboardShell>
  );
}
