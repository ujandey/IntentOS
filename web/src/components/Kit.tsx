import { useState } from "react";
import type { KitFile } from "../../../shared/contract";

function download(file: KitFile) {
  const type = file.path.endsWith(".json") ? "application/json" : file.path.endsWith(".md") ? "text/markdown" : "text/plain";
  const url = URL.createObjectURL(new Blob([file.content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = file.path.split("/").pop() || "file.txt";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Kit({ files }: { files: KitFile[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section className="card kit" aria-labelledby="kit-h">
      <h3 id="kit-h">Files for your project</h3>
      <p className="muted small">Review drafts before use. Check for private information and unintended instructions. Nothing here runs until you run it.</p>
      {files.length === 0 ? (
        <p className="muted small">No kit files for this request.</p>
      ) : (
        <ul className="kit-list">
          {files.map((f) => {
            const isOpen = open === f.path;
            const panel = `kit-${f.path.replace(/\W/g, "-")}`;
            return (
              <li key={f.path}>
                <div className="kit-row">
                  <code className="kit-path">{f.path}</code>
                  <button type="button" className="btn small" aria-expanded={isOpen} aria-controls={panel} onClick={() => setOpen(isOpen ? null : f.path)}>
                    {isOpen ? "Hide" : "View"}<span className="sr-only"> {f.path}</span>
                  </button>
                  <button type="button" className="btn small" onClick={() => download(f)}>
                    Download<span className="sr-only"> {f.path}</span>
                  </button>
                </div>
                {f.path.startsWith(".") && <p className="muted small">Browsers save this as <code>{f.path.slice(1)}</code>. Rename it to <code>{f.path}</code> in your project root.</p>}
                {isOpen && <pre id={panel} className="kit-content" tabIndex={0}>{f.content}</pre>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

