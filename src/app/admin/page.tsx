import { AdminDashboardClient } from "@/components/admin/AdminDashboardClient";
import { getGscConfigStatusAsync } from "@/lib/google-search-console";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const initialGscConfig = await getGscConfigStatusAsync();
  return <AdminDashboardClient initialGscConfig={initialGscConfig} />;
}
