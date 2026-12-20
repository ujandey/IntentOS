import { useEffect, useRef, useState } from "react";
import type { ClarifyAnswer, ClarifyQuestion } from "../../../shared/contract";
import { speak, transcribe } from "../api";
import { useRecorder } from "../useRecorder";
import { meterLevel } from "../audioLevel";
import SignalOrb from "../vendor/reactbits/SignalOrb";
import { Thinking } from "./Thinking";

interface Props {
  question: ClarifyQuestion;
  busy: boolean;
  onAnswer: (a: ClarifyAnswer) => void;
}

type Voice = "idle" | "loading" | "playing" | "recording" | "transcribing";

const LETTERS = ["A", "B", "C"] as const;

export function Question({ question, busy, onAnswer }: Props) {
  const [voice, setVoice] = useState<Voice>("idle");
  const [note, setNote] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const speakLevel = useRef(0);

  const submit = (answer: string) => {
    setChosen(answer);
    onAnswer({ questionId: question.id, question: question.text, answer });
  };

  const rec = useRecorder(async (blob) => {
    setVoice("transcribing");
    try {
      const r = await transcribe(blob);
      const text = r.text.trim();
      if (!text) {
        setVoice("idle");
        setNote("I did not catch an answer. Press D to try again, or pick A, B or C.");
        return;
      }
      setVoice("idle");
      submit(text);
    } catch (e) {
      setVoice("idle");
      setNote(`Could not transcribe your answer: ${(e as Error).message}`);
    }
  }, 20_000);

  useEffect(() => {
    if (rec.state === "recording") setVoice("recording");
    else if (rec.state === "denied") {
      setVoice("idle");
      setNote("Microphone access is blocked, so I cannot hear your answer. Pick A, B or C instead.");
    } else if (rec.state === "error" || rec.state === "unsupported") {
      setVoice("idle");
      setNote("No microphone available. Pick A, B or C instead.");
    }
  }, [rec.state]);

  useEffect(() => () => audioRef.current?.pause(), []);

  async function startVoice() {
    setNote(null);
    setVoice("loading");
    let url: string | null = null;
    try {
      url = URL.createObjectURL(await speak({ text: question.text }));
    } catch (e) {
      setNote(`Could not read the question aloud (${(e as Error).message}). Recording your answer now.`);
    }
    if (url) {
      setVoice("playing");
      const audio = new Audio(url);
      audioRef.current = audio;
      let unmeter = () => {};
      const finished = new Promise<void>((resolve) => {
        audio.onended = () => resolve();
        audio.onerror = () => resolve();
      });
      try {
        await audio.play();
        // Chrome and Firefox can tap the playing audio without rerouting it; elsewhere the orb just shows "speaking".
        const tap = (audio as HTMLAudioElement & { captureStream?: () => MediaStream }).captureStream?.();
        if (tap) unmeter = meterLevel(tap, speakLevel);
        await finished;
      } catch {
        setNote("Playback was blocked. Answer now.");
      }
      unmeter();
      URL.revokeObjectURL(url);
    }
    await rec.start();
  }

  const voiceBusy = voice !== "idle";
  const disabled = busy || voiceBusy;
  const voiceStatus =
    voice === "loading"
      ? "Preparing the question audio."
      : voice === "playing"
        ? "Reading the question aloud."
        : voice === "recording"
          ? "Recording your answer. Press Done when finished."
          : voice === "transcribing"
            ? "Transcribing your answer."
            : busy
              ? "Updating the report with your answer."
              : "";

  // The orb mirrors the real voice pipeline: fetching audio, reading aloud, listening, transcribing.
  const phase = voice === "playing" ? "speaking" : voice === "recording" ? "listening" : "thinking";
  const orb = voiceBusy ? (
    <SignalOrb
      decorative
      size="100%"
      state={phase}
      levelRef={phase === "speaking" ? speakLevel : phase === "listening" ? rec.levelRef : undefined}
      color="#c2410c"
      highlight="#ffc58a"
      followPointer={false}
    />
  ) : null;

  return (
    <section className="card question" aria-labelledby="q-h">
      <p className="kicker">One question before you send</p>
      <h3 id="q-h" className="q-text" dir="auto">{question.text}</h3>
      <div className="options" role="group" aria-labelledby="q-h">
        {question.options.map((opt, i) => (
          <button
            key={i}
            type="button"
            className={`option ${chosen === opt ? "chosen" : ""}`}
            disabled={disabled}
            onClick={() => submit(opt)}
          >
            <span className="opt-letter" aria-hidden="true">{LETTERS[i]}</span>
            <span className="opt-text"><span className="sr-only">Option {LETTERS[i]}: </span>{opt}</span>
          </button>
        ))}
        {voice === "recording" ? (
          <button type="button" className="option speak on" onClick={rec.stop}>
            <span className="opt-letter orb-slot" aria-hidden="true">{orb}</span>
            <span className="opt-text">Done, send my answer</span>
          </button>
        ) : (
          <button type="button" className="option speak" disabled={disabled} onClick={startVoice} aria-describedby="speak-hint">
            <span className={`opt-letter${voiceBusy ? " orb-slot" : ""}`} aria-hidden="true">{voiceBusy ? orb : "D"}</span>
            <span className="opt-text">
              <span className="sr-only">Option D: </span>Speak
              <span id="speak-hint" className="opt-hint">Hear the question, then answer out loud</span>
            </span>
          </button>
        )}
      </div>
      {(voiceBusy || busy) && voice !== "recording" ? (
        <p className="q-status"><Thinking compact label={voiceStatus} /></p>
      ) : (
        <p className="q-status" role="status" aria-live="polite">
          {voice === "recording" && <span className="rec-dot" aria-hidden="true" />}
          {voiceStatus}
        </p>
      )}
      {note && <p className="inline-error" role="alert">{note}</p>}
    </section>
  );
}

