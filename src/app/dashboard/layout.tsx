import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type React from "react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_COOKIE_NAME)?.value;
  const session = accessToken ? await verifyAccessToken(accessToken) : null;

  if (!session) {
    redirect("/");
  }

  return (
    <DashboardShell
      user={{
        name: session.name || "Studio Admin",
        email: session.email || "admin@agentstudio.local",
      }}
    >
      {children}
    </DashboardShell>
  );
}
