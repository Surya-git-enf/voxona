"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, Check, Copy, RefreshCw, Sparkles, Trophy } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fetchBugReport, fetchDashboard } from "@/lib/api";
import { METRIC_META, type DashboardResponse } from "@/lib/types";
import { AudioPlayerCard } from "./AudioPlayerCard";
import { VoxonaLogo } from "./VoxonaLogo";

type DashboardViewProps = {
  onGenerateFree: () => void;
};

export function DashboardView({ onGenerateFree }: DashboardViewProps) {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeAudio, setActiveAudio] = useState("");
  const [listened, setListened] = useState<Record<string, boolean>>({});
  const [reportCopied, setReportCopied] = useState(false);
  const [selectedPair, setSelectedPair] = useState<{ anchor: string; challenger: string } | null>(
    null
  );

  async function handleCopyReport(anchor?: string, challenger?: string) {
    try {
      const res = await fetchBugReport(anchor, challenger);
      await navigator.clipboard.writeText(res.markdown);
      setReportCopied(true);
      window.setTimeout(() => setReportCopied(false), 2200);
    } catch {
      // ignore clipboard errors on restricted browsers
    }
  }

  async function load(challenger?: string, anchor?: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchDashboard(challenger, anchor);
      setData(res);
      if (res.active_pair?.anchor && res.active_pair?.challenger) {
        setSelectedPair(res.active_pair);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load dashboard.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center text-sm text-[var(--ink-muted)]">
        Loading aggregated results…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-xl mx-auto px-4 py-12 space-y-4">
        <p className="text-sm text-red-700">{error || "No data available."}</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => load(selectedPair?.challenger, selectedPair?.anchor)}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--ink)] px-4 py-2.5 text-sm font-medium text-white cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" /> Retry
          </button>
          <button
            type="button"
            onClick={onGenerateFree}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] cursor-pointer"
          >
            <Sparkles className="h-4 w-4 text-[var(--accent)]" /> Generate free
          </button>
        </div>
      </div>
    );
  }

  const modelNames = Object.keys(data.models);
  const modelA = data.active_pair?.anchor || modelNames[0] || "Model A";
  const modelB = data.active_pair?.challenger || modelNames[1] || "Model B";

  // Fallback client-side leader calculation if backend hasn't redeployed winner yet
  const aWr = data.models[modelA]?.win_rate || 0;
  const bWr = data.models[modelB]?.win_rate || 0;
  const aOv = data.models[modelA]?.overall || 0;
  const bOv = data.models[modelB]?.overall || 0;
  const leader =
    data.count === 0
      ? null
      : data.winner ||
        (aWr > bWr
          ? {
              model: modelA,
              runner_up: modelB,
              win_rate: aWr,
              runner_up_win_rate: bWr,
              avg_overall: aOv,
              runner_up_overall: bOv,
              tied: false,
              based_on: "win_rate" as const,
            }
          : bWr > aWr
            ? {
                model: modelB,
                runner_up: modelA,
                win_rate: bWr,
                runner_up_win_rate: aWr,
                avg_overall: bOv,
                runner_up_overall: aOv,
                tied: false,
                based_on: "win_rate" as const,
              }
            : aOv > bOv
              ? {
                  model: modelA,
                  runner_up: modelB,
                  win_rate: aWr,
                  runner_up_win_rate: bWr,
                  avg_overall: aOv,
                  runner_up_overall: bOv,
                  tied: false,
                  based_on: "overall" as const,
                }
              : bOv > aOv
                ? {
                    model: modelB,
                    runner_up: modelA,
                    win_rate: bWr,
                    runner_up_win_rate: aWr,
                    avg_overall: bOv,
                    runner_up_overall: aOv,
                    tied: false,
                    based_on: "overall" as const,
                  }
                : {
                    model: null,
                    runner_up: null,
                    win_rate: aWr,
                    runner_up_win_rate: bWr,
                    avg_overall: aOv,
                    runner_up_overall: bOv,
                    tied: true,
                    based_on: "tie" as const,
                  });

  const categoryData = Object.entries(data.categories).map(([cat, st]) => ({
    name: cat,
    [modelA]: Math.round((st.models[modelA]?.win_rate || 0) * 100),
    [modelB]: Math.round((st.models[modelB]?.win_rate || 0) * 100),
    count: st.count,
  }));

  const metricData = METRIC_META.map((m) => ({
    name: m.label,
    [modelA]: data.models[modelA]?.[m.key] || 0,
    [modelB]: data.models[modelB]?.[m.key] || 0,
  }));

  const allTags = Array.from(
    new Set([
      ...Object.keys(data.failures[modelA] || {}),
      ...Object.keys(data.failures[modelB] || {}),
    ])
  ).sort(
    (x, y) =>
      (data.failures[modelA]?.[y] || 0) +
      (data.failures[modelB]?.[y] || 0) -
      ((data.failures[modelA]?.[x] || 0) + (data.failures[modelB]?.[x] || 0))
  );

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 sm:py-10 space-y-8 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          id="dashboard-generate-btn"
          onClick={onGenerateFree}
          className="inline-flex items-center gap-2 rounded-full bg-[var(--ink)] px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-[var(--accent)] transition-colors cursor-pointer"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Generate free
          <ArrowRight className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          id="dashboard-refresh-btn"
          onClick={() => load(selectedPair?.challenger, selectedPair?.anchor)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-muted)] hover:border-[var(--border-strong)] cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {/* Model pair switcher (keeps comparisons strictly separate) */}
      {data.pairs && data.pairs.length > 1 && (
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Model pairs">
          {data.pairs.map((p) => {
            const active = p.anchor === modelA && p.challenger === modelB;
            return (
              <button
                key={`${p.anchor}__${p.challenger}`}
                type="button"
                role="tab"
                aria-selected={active}
                id={`pair-${p.anchor}-${p.challenger}`}
                onClick={() => load(p.challenger, p.anchor)}
                className={[
                  "rounded-full border px-3 py-1.5 font-mono text-xs transition-colors cursor-pointer",
                  active
                    ? "border-[var(--ink)] bg-[var(--ink)] text-white"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:border-[var(--border-strong)]",
                ].join(" ")}
              >
                {p.anchor} vs {p.challenger}{" "}
                <span className={active ? "text-white/70" : "text-[var(--ink-soft)]"}>
                  ({p.count})
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Voxona × Sarvam AI logo lockup */}
      <div className="space-y-4">
        <div
          id="voxona-sarvam-lockup"
          aria-label="Voxona × Sarvam AI"
          className="inline-flex items-center gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-5 py-3 shadow-xs"
        >
          <VoxonaLogo size={32} className="text-[var(--ink)] shrink-0" />
          <span
            className="text-base text-[var(--ink-soft)] font-light select-none"
            aria-hidden="true"
          >
            ×
          </span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/sarvam-logo.svg"
            alt="Sarvam AI"
            width={32}
            height={32}
            className="h-8 w-8 object-contain shrink-0"
          />
        </div>

        <div className="space-y-1.5">
          <h1 className="font-serif text-3xl sm:text-4xl font-medium tracking-tight text-[var(--ink)]">
            Aggregated Results
          </h1>
          <p className="text-sm text-[var(--ink-muted)]">
            Anonymized side-by-side results for{" "}
            <span className="font-mono text-xs bg-[var(--surface-muted)] px-1.5 py-0.5 rounded">
              {modelA}
            </span>{" "}
            vs{" "}
            <span className="font-mono text-xs bg-[var(--surface-muted)] px-1.5 py-0.5 rounded">
              {modelB}
            </span>
            . No tester IDs or private notes are shown.
          </p>
        </div>
      </div>

      {/* Prominent "Best model so far" hero banner */}
      {leader && (
        <div
          id="dashboard-leader-card"
          className="rounded-2xl border border-[var(--accent)]/30 bg-[var(--surface)] p-5 sm:p-6 shadow-xs space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
                <Trophy className="h-3.5 w-3.5" />
                {leader.tied
                  ? "Dead heat right now"
                  : data.preliminary
                    ? "Currently leading (preliminary)"
                    : "Best model by listener votes"}
              </div>
              <div className="font-mono text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--ink)]">
                {leader.tied ? `${modelA} & ${modelB}` : leader.model}
              </div>
              <p className="text-xs text-[var(--ink-muted)]">
                {leader.tied
                  ? `Tied at ${Math.round(leader.win_rate * 100)}% wins and ${leader.avg_overall.toFixed(2)}/5 overall across ${data.count} reviews.`
                  : leader.based_on === "overall"
                    ? `Win rates are tied (${Math.round(leader.win_rate * 100)}% each), leading on overall score (${leader.avg_overall.toFixed(2)} vs ${leader.runner_up_overall.toFixed(2)} out of 5).`
                    : `Ahead of ${leader.runner_up} with ${Math.round(leader.win_rate * 100)}% vs ${Math.round(leader.runner_up_win_rate * 100)}% wins and ${leader.avg_overall.toFixed(2)}/5 overall.`}
              </p>
            </div>

            {!leader.tied && (
              <div className="flex items-center gap-4 rounded-xl bg-[var(--accent-soft)] px-4 py-3 shrink-0">
                <div className="text-center">
                  <div className="font-mono text-2xl font-semibold tabular-nums text-[var(--accent)]">
                    {Math.round(leader.win_rate * 100)}%
                  </div>
                  <div className="text-[10px] uppercase tracking-wide text-[var(--ink-muted)]">
                    Win rate
                  </div>
                </div>
                <div className="h-8 w-px bg-[var(--accent)]/20" />
                <div className="text-center">
                  <div className="font-mono text-2xl font-semibold tabular-nums text-[var(--ink)]">
                    {leader.avg_overall.toFixed(1)}
                  </div>
                  <div className="text-[10px] uppercase tracking-wide text-[var(--ink-muted)]">
                    Avg / 5
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {data.preliminary && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-[#ebd7a7] bg-[var(--amber-soft)] px-4 py-3 text-sm text-[var(--amber)]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Preliminary results</span> — fewer than 30 completed
            comparisons ({data.count} so far). Treat trends as directional only, not statistically
            significant.
          </div>
        </div>
      )}

      {/* Key metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="text-xs text-[var(--ink-soft)]">Comparisons</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums">{data.count}</div>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="text-xs text-[var(--ink-soft)]">Unique testers</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums">{data.testers}</div>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="text-xs text-[var(--ink-soft)] truncate">{modelA} wins</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--accent)]">
            {Math.round((data.models[modelA]?.win_rate || 0) * 100)}%
          </div>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="text-xs text-[var(--ink-soft)] truncate">{modelB} wins</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--ink)]">
            {Math.round((data.models[modelB]?.win_rate || 0) * 100)}%
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] px-5 py-4 text-sm text-[var(--ink)] leading-relaxed">
        {data.insight}
      </div>

      {data.count === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-strong)] p-10 text-center space-y-4">
          <p className="text-sm text-[var(--ink-muted)]">
            No submitted comparisons for this model pair yet. Complete one voice review to see live
            charts here.
          </p>
          <button
            type="button"
            onClick={onGenerateFree}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--ink)] px-5 py-3 text-sm font-medium text-white hover:bg-[var(--accent)] transition-colors cursor-pointer"
          >
            <Sparkles className="h-4 w-4" /> Generate free <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <>
          {/* Metric averages chart (5 dimensions) */}
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[var(--ink)]">
                Average ratings by dimension (1–5)
              </h2>
              <p className="text-xs text-[var(--ink-soft)]">
                Quality, language, slang &amp; code-mix, pronunciation, and overall.
              </p>
            </div>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metricData} margin={{ top: 8, right: 8, left: -18, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e4ded3" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#59554d" }} interval={0} angle={-12} textAnchor="end" height={44} />
                  <YAxis domain={[0, 5]} tick={{ fontSize: 11, fill: "#59554d" }} />
                  <Tooltip contentStyle={{ background: "#fff", border: "1px solid #e4ded3", borderRadius: 12, fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey={modelA} fill="#c2410c" radius={[5, 5, 0, 0]} />
                  <Bar dataKey={modelB} fill="#181715" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Category win rates */}
          {categoryData.length > 0 && (
            <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--ink)]">Win rate by category (%)</h2>
                <p className="text-xs text-[var(--ink-soft)]">
                  Compare where each model leads and where it falls behind.
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={categoryData} margin={{ top: 8, right: 8, left: -18, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4ded3" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#59554d" }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#59554d" }} unit="%" />
                    <Tooltip contentStyle={{ background: "#fff", border: "1px solid #e4ded3", borderRadius: 12, fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey={modelA} fill="#c2410c" radius={[5, 5, 0, 0]} />
                    <Bar dataKey={modelB} fill="#181715" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          {/* Language & Voice tables */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
              <h2 className="text-base font-semibold">By language</h2>
              <div className="space-y-2.5">
                {Object.entries(data.languages).map(([lang, st]) => (
                  <div key={lang} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-mono uppercase font-medium text-[var(--ink)]">
                        {lang} <span className="text-[var(--ink-soft)]">({st.count})</span>
                      </span>
                      <span className="font-mono tabular-nums text-[var(--ink-muted)]">
                        {Math.round((st.models[modelA]?.win_rate || 0) * 100)}% vs{" "}
                        {Math.round((st.models[modelB]?.win_rate || 0) * 100)}%
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[var(--surface-muted)] overflow-hidden flex">
                      <div
                        className="bg-[var(--accent)] h-full"
                        style={{ width: `${(st.models[modelA]?.win_rate || 0) * 100}%` }}
                      />
                      <div
                        className="bg-[var(--ink)] h-full"
                        style={{ width: `${(st.models[modelB]?.win_rate || 0) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
              <h2 className="text-base font-semibold">By voice</h2>
              <div className="space-y-2.5">
                {Object.entries(data.voices).map(([voice, st]) => (
                  <div key={voice} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-mono font-medium text-[var(--ink)]">
                        {voice} <span className="text-[var(--ink-soft)]">({st.count})</span>
                      </span>
                      <span className="font-mono tabular-nums text-[var(--ink-muted)]">
                        {Math.round((st.models[modelA]?.win_rate || 0) * 100)}% vs{" "}
                        {Math.round((st.models[modelB]?.win_rate || 0) * 100)}%
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[var(--surface-muted)] overflow-hidden flex">
                      <div
                        className="bg-[var(--accent)] h-full"
                        style={{ width: `${(st.models[modelA]?.win_rate || 0) * 100}%` }}
                      />
                      <div
                        className="bg-[var(--ink)] h-full"
                        style={{ width: `${(st.models[modelB]?.win_rate || 0) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Failure tags */}
          {allTags.length > 0 && (
            <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
              <h2 className="text-base font-semibold">Failure tags reported</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-left text-xs text-[var(--ink-soft)]">
                      <th className="py-2 pr-4 font-medium">Tag</th>
                      <th className="py-2 pr-4 font-mono font-medium">{modelA}</th>
                      <th className="py-2 font-mono font-medium">{modelB}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allTags.map((tag) => (
                      <tr key={tag} className="border-b border-[var(--border)] last:border-0">
                        <td className="py-2 pr-4 font-medium text-[var(--ink)]">{tag}</td>
                        <td className="py-2 pr-4 font-mono tabular-nums text-[var(--accent)]">
                          {data.failures[modelA]?.[tag] || 0}
                        </td>
                        <td className="py-2 font-mono tabular-nums text-[var(--ink-muted)]">
                          {data.failures[modelB]?.[tag] || 0}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Real examples where MODEL_A lost */}
          {data.losses && data.losses.length > 0 && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-serif font-medium text-[var(--ink)]">
                    Where <span className="font-mono text-sm">{modelA}</span> lost
                  </h2>
                  <p className="text-xs text-[var(--ink-soft)]">
                    Up to 3 real anonymous examples where listeners preferred {modelB}.
                  </p>
                </div>
                <button
                  type="button"
                  id="copy-bug-report-btn"
                  onClick={() => handleCopyReport(modelA, modelB)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-muted)] hover:border-[var(--ink)] transition-colors cursor-pointer"
                >
                  {reportCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[var(--sage)]" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy report
                    </>
                  )}
                </button>
              </div>
              <div className="space-y-4">
                {data.losses.map((loss, idx) => (
                  <div
                    key={`${loss.submitted_at}-${idx}`}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-soft)]">
                      <span className="font-mono uppercase">
                        {loss.language} · {loss.category} · {loss.voice}
                      </span>
                      <span className="font-medium text-[var(--ink)]">
                        Preferred: <span className="font-mono">{loss.winner}</span>
                      </span>
                    </div>
                    <p className="text-base text-[var(--ink)] leading-relaxed">{loss.text}</p>
                    {loss.loser_tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {loss.loser_tags.map((t) => (
                          <span
                            key={t}
                            className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--accent)]"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {loss.model_a_url && (
                        <AudioPlayerCard
                          id={`loss-${idx}-a`}
                          label={modelA}
                          sublabel="Lost"
                          src={loss.model_a_url}
                          isActive={activeAudio === `loss-${idx}-a`}
                          listened={!!listened[`loss-${idx}-a`]}
                          compact
                          onPlayRequest={setActiveAudio}
                          onListened={() => setListened((p) => ({ ...p, [`loss-${idx}-a`]: true }))}
                        />
                      )}
                      {loss.model_b_url && (
                        <AudioPlayerCard
                          id={`loss-${idx}-b`}
                          label={modelB}
                          sublabel="Preferred"
                          src={loss.model_b_url}
                          isActive={activeAudio === `loss-${idx}-b`}
                          listened={!!listened[`loss-${idx}-b`]}
                          compact
                          highlight
                          onPlayRequest={setActiveAudio}
                          onListened={() => setListened((p) => ({ ...p, [`loss-${idx}-b`]: true }))}
                        />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {/* Bottom CTA so users can generate another pair right from the end of the dashboard */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <div className="text-base font-semibold text-[var(--ink)]">Want to test another line?</div>
          <p className="text-xs text-[var(--ink-muted)]">
            Generate two fresh voices in any of 11 Indian languages and download your favorite free.
          </p>
        </div>
        <button
          type="button"
          id="dashboard-bottom-generate-btn"
          onClick={onGenerateFree}
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--ink)] px-5 py-3 text-sm font-medium text-white hover:bg-[var(--accent)] transition-colors cursor-pointer shrink-0"
        >
          <Sparkles className="h-4 w-4" />
          Generate free
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
