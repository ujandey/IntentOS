import { useEffect, useRef, useState } from "react";
import { speak } from "../api";

const MAX_CHARS = 300;

/** Speaks a short summary through the Worker's voice (ElevenLabs when configured, else Aura-2). Escape stops it. */
export function ReadAloud({ text, label = "Read aloud" }: { text: string; label?: string }) {
  const [state, setState] = useState<"idle" | "loading" | "playing">("idle");
  const [note, setNote] = useState("");
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stop = () => {
    audioRef.current?.pause();
    audioRef.current = null;
    setState("idle");
  };

  useEffect(() => {
    if (state === "idle") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        stop();
        setNote("Stopped reading.");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state]);

  useEffect(() => () => audioRef.current?.pause(), []);

  async function play() {
    setState("loading");
    setNote("Preparing audio.");
    try {
      const url = URL.createObjectURL(await speak({ text: text.slice(0, MAX_CHARS) }));
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => {
        URL.revokeObjectURL(url);
        setState("idle");
        setNote("");
      };
      setState("playing");
      setNote("Reading aloud. Press Escape to stop.");
      await audio.play();
    } catch (e) {
      setState("idle");
      setNote(`Could not read aloud: ${(e as Error).message}`);
    }
  }

  return (
    <span className="read-aloud">
      <button type="button" className="btn ghost" aria-pressed={state !== "idle"} onClick={state === "idle" ? play : stop}>
        {state === "idle" ? label : state === "loading" ? "Preparing…" : "Stop reading"}
      </button>
      <span className="sr-only" role="status" aria-live="polite">{note}</span>
    </span>
  );
}

