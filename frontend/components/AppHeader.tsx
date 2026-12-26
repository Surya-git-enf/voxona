"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BarChart3, Coins, Sparkles } from "lucide-react";
import { fetchWallet } from "@/lib/api";
import { getHasCompletedEval, getOrCreateTesterId } from "@/lib/tester";
import { VoxonaLogo } from "./VoxonaLogo";

type AppHeaderProps = {
  walletOverride?: number | null;
  unlockedOverride?: boolean;
};

export function AppHeader({ walletOverride, unlockedOverride }: AppHeaderProps) {
  const pathname = usePathname();
  const [wallet, setWallet] = useState(0);
  const [hasCompleted, setHasCompleted] = useState(false);

  useEffect(() => {
    setHasCompleted(getHasCompletedEval());
    const id = getOrCreateTesterId();
    if (id) {
      fetchWallet(id)
        .then((w) => setWallet(w.balance))
        .catch(() => {
          // ignore wake-up errors
        });
    }
  }, [pathname]);

  const displayWallet = typeof walletOverride === "number" ? walletOverride : wallet;
  const showResults = unlockedOverride ?? hasCompleted;

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur-sm">
      <div className="max-w-4xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-2 font-serif text-xl font-medium tracking-tight text-[var(--ink)] hover:opacity-80 transition-opacity"
        >
          <VoxonaLogo size={20} className="text-[var(--ink)] shrink-0" />
          <span>Voxona</span>
        </Link>

        <nav className="flex items-center gap-2">
          {displayWallet > 0 && (
            <span
              id="wallet-badge"
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--ink)] tabular-nums"
            >
              <Coins className="h-3.5 w-3.5 text-[var(--accent)]" />
              {displayWallet} cr
            </span>
          )}
          {pathname !== "/generate" && (
            <Link
              href="/generate"
              id="nav-generate-btn"
              className="inline-flex items-center gap-1 rounded-full bg-[var(--ink)] px-3 py-1 text-xs font-medium text-white hover:bg-[var(--accent)] transition-colors"
            >
              <Sparkles className="h-3 w-3" />
              Generate
            </Link>
          )}
          {showResults && pathname !== "/dashboard" && (
            <Link
              href="/dashboard"
              id="nav-dashboard-btn"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--ink)] hover:border-[var(--border-strong)] transition-colors"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Results
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
