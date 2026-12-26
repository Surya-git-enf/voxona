"use client";

import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { DashboardView } from "@/components/DashboardView";

export default function DashboardPage() {
  const router = useRouter();
  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader />
      <main className="flex-1">
        <DashboardView onGenerateFree={() => router.push("/generate")} />
      </main>
    </div>
  );
}
