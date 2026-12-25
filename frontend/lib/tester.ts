const TESTER_KEY = "voxora_tester_id";
const DONE_KEY = "voxora_has_completed_eval";
const CONSENT_KEY = "voxora_consented";

export function getOrCreateTesterId(): string {
  if (typeof window === "undefined") return "";
  let id = window.localStorage.getItem(TESTER_KEY);
  if (!id) {
    id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`;
    window.localStorage.setItem(TESTER_KEY, id);
  }
  return id;
}

export function getHasCompletedEval(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(DONE_KEY) === "true";
}

export function setHasCompletedEval(): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(DONE_KEY, "true");
}

export function getHasConsented(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(CONSENT_KEY) === "true";
}

export function setHasConsented(): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(CONSENT_KEY, "true");
}
