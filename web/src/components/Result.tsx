import type { ReactNode, Ref } from "react";
import type { ClarifyAnswer, EngineId, IntentReport } from "../../../shared/contract";
import { PromptCard } from "./PromptCard";
import { ReadAloud } from "./ReadAloud";
import { Question } from "./Question";
import { ReportGroups } from "./ReportGroups";
import { TokenMeter } from "./TokenMeter";
import { XqcCounter } from "./XqcCounter";
import { Kit } from "./Kit";
import { LANGUAGE_NAMES } from "./labels";
import { CanvasNode } from "../canvas/Canvas";

interface Props {
  ref?: Ref<HTMLElement>;
  report: IntentReport;
  requested: EngineId;
  answering: boolean;
  onAnswer: (a: ClarifyAnswer) => void;
  tailor?: ReactNode;
}

function readBack(report: IntentReport): string {
  const parts = [report.goal ? `Goal: ${report.goal}` : "Your prompt is ready."];
  if (report.question) parts.push(`One question first: ${report.question.text}`);
  else parts.push("The prompt is ready. Use Copy prompt to paste it into your coding agent.");
  return parts.join(" ");
}

const ENGINE_NAMES: Record<EngineId, string> = { rules: "Rules", cloud: "Cloud", local: "The operator tunnel", gemini: "Gemini" };

/**
 * The result, split into frames on the canvas: the header (goal, read aloud, the clarifying question),
 * the looks for a website request, the prompt, what was understood, the kit and the original transcript.
 * `ref` lands on the header frame so focus can be moved to the result when it arrives.
 */
export function Result({ ref, report, requested, answering, onAnswer, tailor }: Props) {
  // Columns left to right. The looks column only exists for website requests.
  const promptCol = tailor ? 2 : 1;
  return (
    <>
      <CanvasNode ref={ref} id="result" title="Result" col={0} row={0} width={460} tabIndex={-1} busy={answering} className="result">
        <header className="card result-head">
          <h2 id="result-h" className="result-title">Result</h2>
          <p className="result-meta">
            <span>Input: {LANGUAGE_NAMES[report.language] ?? report.language}</span>
            <span>Review before use</span>
          </p>
          {report.goal && (
            <p className="goal">
              <span className="goal-label">Goal</span> {report.goal}
            </p>
          )}
          <div className="result-foot">
            <ReadAloud text={readBack(report)} label="Read result aloud" />
            <p className="engine-used muted small">
              {report.engine.fellBack ? `${ENGINE_NAMES[requested]} was unreachable, so this was answered by ${report.engine.label}.` : `Answered by ${report.engine.label}.`}
            </p>
          </div>
        </header>
        {report.question && (
          <Question key={report.question.id + report.runId} question={report.question} busy={answering} onAnswer={onAnswer} />
        )}
      </CanvasNode>

      {tailor && (
        <CanvasNode id="looks" title="Pick a look" col={1} row={0} width={920}>
          {tailor}
        </CanvasNode>
      )}

      <CanvasNode id="prompt" title="The prompt" col={promptCol} row={0} width={640} dim={answering}>
        <PromptCard prompt={report.prompt} />
        <XqcCounter key={report.runId} xqc={report.xqc} />
        <TokenMeter tokens={report.tokens} />
      </CanvasNode>

      <CanvasNode id="report" title="Intent report" col={promptCol + 1} row={0} width={680} dim={answering}>
        <ReportGroups report={report} />
      </CanvasNode>

      <CanvasNode id="kit" title="Kit files" col={promptCol + 1} row={1} width={680} dim={answering}>
        <Kit files={report.kit} />
      </CanvasNode>

      <CanvasNode id="transcript" title="Original transcript" col={0} row={1} width={460} dim={answering}>
        <section className="card transcript-card" aria-labelledby="transcript-h">
          <h3 id="transcript-h" className="transcript-title">Original transcript <span className="muted small">(unchanged)</span></h3>
          <p dir="auto" className="transcript-text">{report.transcript}</p>
        </section>
      </CanvasNode>
    </>
  );
}

