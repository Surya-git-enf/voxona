"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  Coins,
  Download,
  Share2,
  Sparkles,
} from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { AudioPlayerCard } from "@/components/AudioPlayerCard";
import { SnowOverlay } from "@/components/SnowOverlay";
import { SnowScratchReveal } from "@/components/SnowScratchReveal";
import { resolveDownloadUrl } from "@/lib/api";
import { loadActiveReveal, type ActiveRevealSession } from "@/lib/session";

export default function RevealPage() {
  const [data, setData] = useState<ActiveRevealSession | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [activeAudio, setActiveAudio] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setData(loadActiveReveal());
    setHydrated(true);
  }, []);

  async function handleShare() {
    if (!data) return;
    const pickedModel =
      data.preferred === "left"
        ? data.reveal.left_model
        : data.preferred === "right"
          ? data.reveal.right_model
          : null;
    const line = pickedModel
      ? `Just ran a blind A/B voice test on Voxona (${data.reveal.left_model} vs ${data.reveal.right_model}) — my ears picked ${pickedModel}! Try it free across 11 Indian languages:`
      : `Just ran a blind A/B voice test on Voxona (${data.reveal.left_model} vs ${data.reveal.right_model}) — it was a tie! Try it free across 11 Indian languages:`;
    const shareText = `${line}\nhttps://voxona-five.vercel.app\n@SarvamAI @SarvamForDevs`;

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "Voxona — Blind AI Voice Test",
          text: shareText,
        });
        return;
      } catch {
        // User cancelled or share failed — fall through to clipboard copy
      }
    }

    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore clipboard errors on restricted browsers
    }
  }

  const hasElevenLabs =
    data?.reveal.left_provider === "elevenlabs" ||
    data?.reveal.right_provider === "elevenlabs" ||
    data?.reveal.left_model.startsWith("eleven_") ||
    data?.reveal.right_model.startsWith("eleven_");

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader
        walletOverride={data?.reveal.credit_balance ?? null}
        unlockedOverride={data ? true : undefined}
      />

      <main className="flex-1">
        {!hydrated ? (
          <div className="max-w-xl mx-auto px-4 py-16 text-center text-sm text-[var(--ink-muted)]">
            Loading reveal…
          </div>
        ) : !data ? (
          <section className="max-w-md mx-auto px-4 py-16 text-center space-y-4">
            <h1 className="font-serif text-2xl font-medium text-[var(--ink)]">
              Nothing to reveal yet
            </h1>
            <p className="text-sm text-[var(--ink-muted)]">
              Complete a quick voice evaluation to wipe the snow, reveal both models, and unlock
              downloads.
            </p>
            <Link
              href="/generate"
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--ink)] px-5 py-3 text-sm font-medium text-white hover:bg-[var(--accent)] transition-colors"
            >
              <Sparkles className="h-4 w-4" />
              Generate free
              <ArrowRight className="h-4 w-4" />
            </Link>
          </section>
        ) : (
          <>
            <SnowOverlay />
            <section className="relative z-20 max-w-2xl mx-auto px-4 py-10 sm:py-12 space-y-7 animate-fade-in">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#cce3da] bg-[var(--sage-soft)]/95 backdrop-blur-[2px] px-5 py-4">
                <div className="flex items-center gap-2.5 text-[var(--sage)]">
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold">
                      Review saved · Wipe snow to reveal models
                    </div>
                    <div className="text-xs opacity-85">
                      Thanks for your honest review. Downloads are unlocked below.
                    </div>
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 font-mono text-xs font-semibold text-[var(--ink)] tabular-nums border border-[#cce3da]">
                  <Coins className="h-3.5 w-3.5 text-[var(--accent)]" />
                  +{data.reveal.credits_awarded} cr · {data.reveal.credit_balance} total
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {(
                  [
                    {
                      side: "left" as const,
                      label: "Voice A",
                      model: data.reveal.left_model,
                      url: data.leftUrl,
                      format: (data.reveal.left_format ||
                        (data.reveal.left_model.startsWith("eleven_") ? "mp3" : "wav")
                      ).toUpperCase(),
                      downloadUrl: resolveDownloadUrl(data.reveal.left_download_url),
                      allowed: data.reveal.left_download_allowed,
                      picked: data.preferred === "left",
                    },
                    {
                      side: "right" as const,
                      label: "Voice B",
                      model: data.reveal.right_model,
                      url: data.rightUrl,
                      format: (data.reveal.right_format ||
                        (data.reveal.right_model.startsWith("eleven_") ? "mp3" : "wav")
                      ).toUpperCase(),
                      downloadUrl: resolveDownloadUrl(data.reveal.right_download_url),
                      allowed: data.reveal.right_download_allowed,
                      picked: data.preferred === "right",
                    },
                  ]
                ).map((item) => (
                  <div
                    key={item.side}
                    className={[
                      "rounded-2xl border p-4 space-y-3 bg-[var(--surface)]/95 backdrop-blur-[2px] shadow-xs",
                      item.picked ? "border-[var(--accent)]" : "border-[var(--border)]",
                    ].join(" ")}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase text-[var(--ink-soft)]">
                        {item.label}
                      </span>
                      {item.picked && (
                        <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]">
                          Your pick
                        </span>
                      )}
                    </div>

                    <SnowScratchReveal id={`snow-reveal-${item.side}`} text={item.model} />

                    <AudioPlayerCard
                      id={`reveal-${item.side}`}
                      label={item.label}
                      src={item.url}
                      isActive={activeAudio === `reveal-${item.side}`}
                      listened={true}
                      compact
                      onPlayRequest={setActiveAudio}
                      onListened={() => {}}
                    />
                    {item.allowed && item.downloadUrl ? (
                      <a
                        id={`download-${item.side}`}
                        href={item.downloadUrl}
                        className={[
                          "w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-medium transition-colors",
                          item.picked
                            ? "bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]"
                            : "bg-[var(--ink)] text-white hover:bg-[var(--accent)]",
                        ].join(" ")}
                      >
                        <Download className="h-4 w-4" /> Download {item.format}
                      </a>
                    ) : (
                      <p className="text-xs text-[var(--ink-soft)] text-center py-2">
                        Download disabled under model preview terms.
                      </p>
                    )}
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/95 px-4 py-3 text-xs text-[var(--ink-muted)] leading-relaxed space-y-1.5">
                <p>
                  <strong className="text-[var(--ink)]">Credit model:</strong> When companies fund
                  voice evaluations on Voxona, 50% of the evaluation value returns to reviewers as
                  free TTS credits. Payouts are not active in this preview.
                </p>
                {hasElevenLabs && (
                  <p className="text-[11px] text-[var(--ink-soft)]">
                    Note: ElevenLabs free-tier audio is for personal/non-commercial evaluation with
                    attribution required.
                  </p>
                )}
              </div>

              <div className="space-y-3">
                <button
                  type="button"
                  id="reveal-share-btn"
                  onClick={handleShare}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] px-5 py-3.5 text-sm font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white transition-colors cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4" /> Copied post for X / WhatsApp
                    </>
                  ) : (
                    <>
                      <Share2 className="h-4 w-4" /> Share result
                    </>
                  )}
                </button>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Link
                    href="/generate"
                    id="reveal-another-btn"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--ink)] px-5 py-3.5 text-sm font-medium text-white hover:bg-[var(--accent)] transition-colors"
                  >
                    Generate free again
                  </Link>
                  <Link
                    href="/dashboard"
                    id="reveal-dashboard-btn"
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-5 py-3.5 text-sm font-medium text-[var(--ink)] hover:border-[var(--ink)] transition-colors"
                  >
                    <BarChart3 className="h-4 w-4" /> View live dashboard
                  </Link>
                </div>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
