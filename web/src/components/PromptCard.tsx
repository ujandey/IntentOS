import { useEffect, useState } from "react";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

export function PromptCard({ prompt }: { prompt: string }) {
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(null), 2500);
    return () => window.clearTimeout(t);
  }, [copied]);

  return (
    <section className="card prompt-card" aria-labelledby="prompt-h">
      <div className="card-head">
        <h3 id="prompt-h">Paste this into your coding agent.</h3>
        <button type="button" className={copied === "ok" ? "btn primary is-copied" : "btn primary"} onClick={async () => setCopied((await copyText(prompt)) ? "ok" : "fail")}>
          {copied === "ok" ? "Copied" : "Copy prompt"}
        </button>
      </div>
      <pre className="prompt-text" tabIndex={0} aria-label="Refined prompt">{prompt}</pre>
      <p className="sr-only" role="status" aria-live="polite">
        {copied === "ok" ? "Prompt copied to clipboard" : copied === "fail" ? "Copy failed. Select the text and copy it manually." : ""}
      </p>
      {copied === "fail" && <p className="inline-error">Copy failed. Select the text and copy it manually.</p>}
    </section>
  );
}

