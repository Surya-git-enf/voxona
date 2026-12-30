import { AppHeader } from "@/components/AppHeader";
import { DashboardShimmer } from "@/components/DashboardShimmer";

export default function DashboardLoading() {
  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader />
      <main className="flex-1">
        <DashboardShimmer />
      </main>
    </div>
  );
}
