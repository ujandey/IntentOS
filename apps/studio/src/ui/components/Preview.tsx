import { useEffect, useMemo, useRef } from "react";
import { HOST_MESSAGE, RUNTIME_MESSAGE, type Goal, type HostCommand, type RuntimeMessage, type SiteSpec } from "@intentos/contracts";
import { courtSvg, renderSiteHTML } from "../../shared/render";

export interface PreviewHandle {
  send(cmd: HostCommand): void;
}

interface Props {
  spec: SiteSpec;
  goal: Goal | null;
  title: string;
  onMessage?: (m: RuntimeMessage) => void;
  handleRef?: (h: PreviewHandle | null) => void;
  className?: string;
  thumbnail?: boolean;
}

export function Preview({ spec, goal, title, onMessage, handleRef, className, thumbnail }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const nonce = useMemo(() => crypto.randomUUID(), []);
  const html = useMemo(() => {
    let court: string | null = null;
    if (spec.tokens.imagery === "court") {
      try {
        court = courtSvg(spec.tokens.palette, { title: "Badminton court lines" });
      } catch {
        court = null;
      }
    }
    return renderSiteHTML(spec, { mode: "preview", nonce, goal, assets: { courtSvg: court } });
  }, [spec, goal, nonce]);
  const cb = useRef(onMessage);
  cb.current = onMessage;

  useEffect(() => {
    const listener = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const m = e.data as RuntimeMessage;
      if (!m || typeof m !== "object" || m.source !== RUNTIME_MESSAGE || m.nonce !== nonce) return;
      cb.current?.(m);
    };
    window.addEventListener("message", listener);
    return () => window.removeEventListener("message", listener);
  }, [nonce]);

  useEffect(() => {
    handleRef?.({
      send(command) {
        frame.current?.contentWindow?.postMessage({ source: HOST_MESSAGE, nonce, command }, "*");
      },
    });
    return () => handleRef?.(null);
  }, [handleRef, nonce]);

  return <iframe ref={frame} className={className ?? "preview-frame"} title={title} sandbox="allow-scripts" srcDoc={html} referrerPolicy="no-referrer" tabIndex={thumbnail ? -1 : undefined} aria-hidden={thumbnail ? true : undefined} />;
}
