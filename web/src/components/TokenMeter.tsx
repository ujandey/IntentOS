import type { TokenReport } from "../../../shared/contract";

const fmt = (n: number) => n.toLocaleString();

export function TokenMeter({ tokens }: { tokens: TokenReport }) {
  const { raw, refined, engineIn, engineOut } = tokens;
  const plan = tokens.plan ?? 0;
  const core = refined - plan;
  const max = Math.max(raw, refined, 1);
  const smaller = refined < raw;
  const diff = Math.abs(raw - refined);
  const pct = raw > 0 ? Math.round((diff / raw) * 100) : 0;
  const ratio = pct >= 1000 ? `about ${Math.round(refined / Math.max(raw, 1))}x` : `${pct}%`;
  const engine = engineIn + engineOut;

  return (
    <section className="card meter" aria-labelledby="meter-h">
      <div className="card-head">
        <div><p className="kicker">Token meter</p><h3 id="meter-h">How long it got, in tokens <span className="muted small">(estimates)</span></h3></div>
      </div>
      <dl className="bars">
        <div className="bar-row">
          <dt>Your words</dt>
          <dd>
            <span className="bar raw" style={{ width: `${(raw / max) * 100}%` }} />
            <span className="bar-num">{fmt(raw)}</span>
          </dd>
        </div>
        <div className="bar-row">
          <dt>Refined prompt</dt>
          <dd>
            <span className="bar refined" style={{ width: `${(refined / max) * 100}%` }} />
            <span className="bar-num">{fmt(refined)}</span>
          </dd>
        </div>
      </dl>
      <p className="meter-verdict">
        {plan > 0 ? (
          <>
            <strong>{fmt(plan)}</strong> of these tokens are the tailored build plan, added on purpose. Without it the prompt is {fmt(core)} tokens
            {core < raw ? <>, about <strong>{fmt(raw - core)}</strong> fewer than what you said.</> : <> against your {fmt(raw)}.</>}
          </>
        ) : smaller ? (
          <>Saved about <strong>{fmt(diff)}</strong> tokens ({pct}%) per send.</>
        ) : refined === raw ? (
          <>Same length as what you said. No tokens saved.</>
        ) : (
          <>The prompt is <strong>{fmt(diff)}</strong> tokens ({ratio}) <strong>longer</strong> than what you said. It added structure rather than cutting words.</>
        )}
      </p>
      <p className="muted small">
        Intentos itself spent about {fmt(engine)} tokens to do this ({fmt(engineIn)} in, {fmt(engineOut)} out).
      </p>
    </section>
  );
}

