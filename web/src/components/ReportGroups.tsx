import type { Evidence, IntentReport } from "../../../shared/contract";

function EvidenceList({ items }: { items: Evidence[] }) {
  if (!items.length) return <p className="muted small">Nothing here.</p>;
  return (
    <ul className="items">
      {items.map((e, i) => (
        <li key={i}>
          <span>{e.text}</span>
          <blockquote dir="auto" className="quote">
            <span className="sr-only">You said: </span>“{e.quote}”
          </blockquote>
        </li>
      ))}
    </ul>
  );
}

function PlainList({ items }: { items: string[] }) {
  if (!items.length) return <p className="muted small">Nothing here.</p>;
  return (
    <ul className="items">
      {items.map((s, i) => (
        <li key={i}>{s}</li>
      ))}
    </ul>
  );
}

export function ReportGroups({ report }: { report: IntentReport }) {
  if (!report.said.length && !report.inferred.length && !report.suggested.length && !report.unknowns.length) {
    return (
      <section className="report card" aria-labelledby="report-h">
        <h3 id="report-h" className="sub-title">What it understood</h3>
        <p className="muted">
          No model ran for this request, so nothing was extracted or guessed. Your words go to the agent verbatim.
          {report.engine.id === "rules" ? " Choose Cloud or the operator tunnel for a quote-backed report." : ""}
        </p>
      </section>
    );
  }
  return (
    <section className="report card" aria-labelledby="report-h">
      <h3 id="report-h" className="sub-title">What it understood</h3>
      <div className="groups">
        <article className="group g-said" aria-labelledby="g-said">
          <h4 id="g-said"><span className="g-icon" aria-hidden="true">“</span>What you said</h4>
          <p className="g-note">Stated directly, with your words.</p>
          <EvidenceList items={report.said} />
        </article>
        <article className="group g-inferred" aria-labelledby="g-inferred">
          <h4 id="g-inferred"><span className="g-icon" aria-hidden="true">→</span>What I inferred</h4>
          <p className="g-note">Read between the lines. Check these.</p>
          <EvidenceList items={report.inferred} />
        </article>
        <article className="group g-suggested" aria-labelledby="g-suggested">
          <h4 id="g-suggested"><span className="g-icon" aria-hidden="true">+</span>What I suggest</h4>
          <p className="g-note">Suggestions, not requirements.</p>
          <PlainList items={report.suggested} />
        </article>
        <article className="group g-unknown" aria-labelledby="g-unknown">
          <h4 id="g-unknown"><span className="g-icon" aria-hidden="true">?</span>What I don't know</h4>
          <p className="g-note">Not guessed. Tell your agent if they matter.</p>
          <PlainList items={report.unknowns} />
        </article>
      </div>
    </section>
  );
}

