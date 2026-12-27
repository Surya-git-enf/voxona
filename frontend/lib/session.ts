import type { PromptItem, SubmitResponse } from "./types";

const ACTIVE_PAIR_KEY = "voxona_active_pair";
const ACTIVE_REVEAL_KEY = "voxona_active_reveal";

export type ActivePairSession = {
  comparisonId: string;
  prompt: PromptItem;
  progress: { current: number; total: number } | null;
  leftUrl: string;
  rightUrl: string;
  voiceName: string;
  voiceId: string;
  remainingToday: number | null;
};

export type ActiveRevealSession = {
  comparisonId?: string;
  reveal: SubmitResponse;
  leftUrl: string;
  rightUrl: string;
  preferred: "left" | "right" | "none";
};

export function saveActivePair(session: ActivePairSession): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(ACTIVE_PAIR_KEY, JSON.stringify(session));
  } catch {
    // ignore quota errors
  }
}

export function loadActivePair(): ActivePairSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(ACTIVE_PAIR_KEY);
    return raw ? (JSON.parse(raw) as ActivePairSession) : null;
  } catch {
    return null;
  }
}

export function clearActivePair(): void {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(ACTIVE_PAIR_KEY);
}

export function saveActiveReveal(session: ActiveRevealSession): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(ACTIVE_REVEAL_KEY, JSON.stringify(session));
  } catch {
    // ignore quota errors
  }
}

export function loadActiveReveal(): ActiveRevealSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(ACTIVE_REVEAL_KEY);
    return raw ? (JSON.parse(raw) as ActiveRevealSession) : null;
  } catch {
    return null;
  }
}
