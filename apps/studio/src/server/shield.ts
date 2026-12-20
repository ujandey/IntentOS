import { parse, type DefaultTreeAdapterMap } from "parse5";
import { RUNTIME_SOURCE, runtimeScriptHash } from "@intentos/renderer";
import { createHash } from "node:crypto";
import type { CheckResult } from "../shared/project";

// Only accepts the studio's offline HTML format. This is not a general HTML sanitizer.
export function inspectExport(html: string): CheckResult {
  const issues = new Set<string>();
  const stack: DefaultTreeAdapterMap["node"][] = [parse(html)];
  let scripts = 0,
    styles = 0,
    policy = 0,
    styleHash = "",
    directives: string[] = [];
  while (stack.length) {
    const n = stack.pop()!;
    if ("childNodes" in n) for (let i = n.childNodes.length - 1; i >= 0; i--) stack.push(n.childNodes[i]!);
    if (!("tagName" in n)) continue;
    if (!policy && !["html", "head", "meta", "title"].includes(n.tagName)) issues.add("content before policy");
    const attrs = new Map(n.attrs.map((a) => [a.name, a.value]));
    const attr = (k: string) => attrs.get(k) ?? "";
    const body = n.childNodes.map((c) => ("value" in c ? c.value : "")).join("");
    if (n.tagName === "script") {
      if (attr("type") === "application/json") {
        try {
          JSON.parse(body);
        } catch {
          issues.add("invalid configuration");
        }
      } else if (body !== RUNTIME_SOURCE) issues.add("untrusted script");
      else scripts++;
    }
    if (n.tagName === "style") {
      styles++;
      styleHash = "'sha256-" + createHash("sha256").update(body).digest("base64") + "'";
    }
    if (n.tagName === "meta" && attr("http-equiv")) {
      if (attr("http-equiv").toLowerCase() !== "content-security-policy") issues.add("unexpected HTTP directive");
      else {
        policy++;
        if (n.parentNode?.nodeName !== "head") issues.add("policy outside head");
        directives = attr("content")
          .split(";")
          .map((v) => v.trim());
      }
    }
    if (["base", "form", "iframe", "object", "embed", "link", "template"].includes(n.tagName))
      issues.add("active or embedded content");
    for (const [k, v] of attrs) {
      if (k.startsWith("on") || ["srcdoc", "formaction", "srcset", "action"].includes(k)) issues.add("active attribute");
      if (k === "href" && !v.startsWith("#")) issues.add("outbound navigation");
      if (k === "src" && !(n.tagName === "img" && /^data:image\//i.test(v))) issues.add("external resource");
    }
  }
  const required = [
    "default-src 'none'",
    "script-src " + runtimeScriptHash(),
    "style-src " + styleHash,
    "img-src data:",
    "font-src data:",
    "media-src 'none'",
    "worker-src 'none'",
    "manifest-src 'none'",
    "connect-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-src 'none'",
  ];
  if (
    policy !== 1 ||
    styles !== 1 ||
    directives.length !== required.length ||
    required.some((rule) => !directives.includes(rule))
  )
    issues.add("unexpected content security policy");
  if (scripts !== 1) issues.add("unexpected runtime count");
  return {
    id: "shield-export",
    source: "parsed offline HTML and pinned runtime",
    label: "Offline document policy",
    status: issues.size ? "fail" : "pass",
    detail: issues.size
      ? [...issues].join(", ")
      : "Approved runtime and style hashes, no external scripts, forms or connections. Only the offline page was checked.",
  };
}

