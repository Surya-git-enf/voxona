"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { transcribeAudio } from "@/lib/api";

type VoiceMicButtonProps = {
  language: string;
  onTranscript: (text: string, detectedLanguage: string | null) => void;
  onError?: (message: string) => void;
  className?: string;
  id?: string;
};

const MAX_RECORD_MS = 25000;

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const b64 = result.includes(",") ? result.split(",", 2)[1] : result;
      resolve(b64);
    };
    reader.onerror = () => reject(new Error("Could not read recording."));
    reader.readAsDataURL(blob);
  });
}

/**
 * Compact blue-and-white inline SVG microphone button attached to the
 * top-right corner of a text box. Records up to 25s and transcribes via /api/transcribe.
 */
export function VoiceMicButton({
  language,
  onTranscript,
  onError,
  className = "",
  id = "voice-mic-btn",
}: VoiceMicButtonProps) {
  const [state, setState] = useState<"idle" | "recording" | "processing">("idle");
  const [seconds, setSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const autoStopRef = useRef<number | null>(null);

  function clearTimers() {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (autoStopRef.current !== null) {
      window.clearTimeout(autoStopRef.current);
      autoStopRef.current = null;
    }
  }

  function releaseStream() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }

  useEffect(() => {
    return () => {
      clearTimers();
      try {
        if (recorderRef.current && recorderRef.current.state !== "inactive") {
          recorderRef.current.stop();
        }
      } catch {
        // ignore cleanup errors
      }
      releaseStream();
    };
  }, []);

  async function startRecording() {
    if (
      typeof window === "undefined" ||
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      onError?.("Voice recording isn't supported on this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const candidates = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ];
      const preferredMime =
        candidates.find((m) => MediaRecorder.isTypeSupported?.(m)) || "";
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        clearTimers();
        releaseStream();
        const mimeType = recorder.mimeType || preferredMime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mimeType });
        chunksRef.current = [];

        if (blob.size < 300) {
          setState("idle");
          setSeconds(0);
          onError?.("Recording was too short — tap and speak for a second.");
          return;
        }

        setState("processing");
        try {
          const audio_base64 = await blobToBase64(blob);
          const res = await transcribeAudio({
            audio_base64,
            mime_type: mimeType,
            language: language || "auto",
          });
          onTranscript(res.transcript, res.language_code);
        } catch (err) {
          onError?.(
            err instanceof Error ? err.message : "Couldn't transcribe audio right now."
          );
        } finally {
          setState("idle");
          setSeconds(0);
        }
      };

      recorderRef.current = recorder;
      recorder.start();
      setState("recording");
      setSeconds(0);
      timerRef.current = window.setInterval(() => {
        setSeconds((s) => s + 1);
      }, 1000);
      autoStopRef.current = window.setTimeout(() => {
        if (recorderRef.current && recorderRef.current.state === "recording") {
          recorderRef.current.stop();
        }
      }, MAX_RECORD_MS);
    } catch {
      clearTimers();
      releaseStream();
      setState("idle");
      onError?.("Allow microphone access to speak your line.");
    }
  }

  function handleClick() {
    if (state === "processing") return;
    if (state === "recording") {
      try {
        if (recorderRef.current && recorderRef.current.state === "recording") {
          recorderRef.current.stop();
        }
      } catch {
        setState("idle");
      }
      return;
    }
    void startRecording();
  }

  const label =
    state === "recording"
      ? `Stop recording (${seconds}s)`
      : state === "processing"
        ? "Transcribing speech…"
        : "Speak your line";

  return (
    <div className={`inline-flex items-center gap-1.5 ${className}`}>
      {state === "recording" && (
        <span className="rounded-full bg-[#2563EB] px-2 py-0.5 font-mono text-[10px] font-semibold text-white tabular-nums shadow-sm">
          {seconds}s
        </span>
      )}
      <button
        type="button"
        id={id}
        onClick={handleClick}
        disabled={state === "processing"}
        aria-label={label}
        title={label}
        className={[
          "inline-flex h-9 w-9 items-center justify-center rounded-xl text-white shadow-sm transition-all cursor-pointer",
          state === "recording"
            ? "bg-[#1D4ED8] ring-4 ring-[#2563EB]/25 animate-pulse"
            : state === "processing"
              ? "bg-[#2563EB]/80 cursor-wait"
              : "bg-[#2563EB] hover:bg-[#1D4ED8] active:scale-95",
        ].join(" ")}
      >
        {state === "processing" ? (
          <Loader2 className="h-4 w-4 animate-spin text-white" />
        ) : state === "recording" ? (
          <svg
            viewBox="0 0 24 24"
            width="14"
            height="14"
            aria-hidden="true"
            className="fill-white"
          >
            <rect x="6" y="6" width="12" height="12" rx="2.5" />
          </svg>
        ) : (
          <svg
            viewBox="0 0 24 24"
            width="17"
            height="17"
            fill="none"
            stroke="white"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="9" y="3" width="6" height="11" rx="3" fill="white" stroke="white" />
            <path d="M5 11a7 7 0 0 0 14 0" />
            <line x1="12" y1="18" x2="12" y2="21" />
            <line x1="8.5" y1="21" x2="15.5" y2="21" />
          </svg>
        )}
      </button>
    </div>
  );
}
