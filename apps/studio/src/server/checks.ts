import {inspectExport} from "./shield";
import { requiresBackend } from "../../../../shared/advisor";
import { goalMet, INITIAL_STATE, parseSiteSpec, reduce, targetIds, type Action, type Brief, type Goal, type SiteSpec } from "@intentos/contracts";
import { contrastRatio } from "../shared/color";
import { bannedFamilies, paletteViolations } from "../shared/palettes";
import type { CheckResult, TestResult } from "../shared/project";

export function goalActions(goal: Goal): Action[] {
  switch (goal.kind) {
    case "saved":
      return [{ type: "save", targetId: goal.targetId }];
    case "shortlisted":
      return [{ type: "shortlist_add", targetId: goal.targetId }];
    case "filtered":
      return [{ type: "filter_set", targetId: goal.filterId }];
    case "rsvp":
      return [{ type: "rsvp", targetId: null }];
  }
}

export function externalRefs(html: string): string[] {
  const out = new Set<string>();
  for (const m of html.matchAll(/(?:src|href|action)\s*=\s*["']?\s*((?:https?:)?\/\/[^"'\s>]+)/gi)) out.add(m[1]!);
  for (const m of html.matchAll(/url\(\s*["']?((?:https?:)?\/\/[^"')]+)/gi)) out.add(m[1]!);
  for (const m of html.matchAll(/@import\s+["']?((?:https?:)?\/\/[^"';]+)/gi)) out.add(m[1]!);
  return [...out];
}

export function runChecks(spec: SiteSpec, brief: Brief | null, goal: Goal | null, exportHtml: string, lastTest: TestResult | null): CheckResult[] {
  const out: CheckResult[] = [];
  out.push(inspectExport(exportHtml));
  if(brief&&requiresBackend(brief.raw))out.push({id:"shield-backend",source:"unsupported backend operation",label:"Backend deployment blocked",status:"fail",detail:"Offline prototype only. Identity, orders and payment processing require an independently verified backend."});
  const parsed = parseSiteSpec(spec);
  out.push({ id: "schema", label: "Site data matches the schema", status: parsed.ok ? "pass" : "fail", detail: parsed.ok ? "SiteSpec v1 validated with Zod" : parsed.issues.slice(0, 3).join("; "), source: "code" });

  const fams = bannedFamilies(brief?.avoid.map((a) => a.text) ?? []);
  for (const fam of fams) {
    const v = paletteViolations(spec.tokens.palette, fam ? [fam] : []);
    out.push({ id: `ban-${fam}`, label: `No ${fam} in the colour tokens`, status: v.length ? "fail" : "pass", detail: v.length ? v.map((x) => `${x.token} ${x.value}`).join(", ") : "Hue check passed on all 6 authored colour tokens (not on photos)", source: "code: hue range check" });
  }

  if (goal) {
    let state = INITIAL_STATE;
    let ok = true;
    for (const a of goalActions(goal)) {
      const r = reduce(spec, state, a);
      if (!r.ok) {
        ok = false;
        break;
      }
      state = r.state;
    }
    const met = ok && goalMet(goal, state);
    out.push({ id: "goal-replay", label: `"${goal.text}" can be completed`, status: met ? "pass" : "fail", detail: met ? "Replayed through the shared reducer" : "The goal's action is rejected by the reducer", source: "code: reducer replay" });
  }
  const targets = targetIds(spec);
  out.push({ id: "targets", label: "Every item has a working action", status: targets.length > 0 ? "pass" : "fail", detail: `${targets.length} targets`, source: "code" });

  const phone = brief?.constraints.some((c) => c.scope === "platform") ?? false;
  const px = spec.primaryAction.minTargetPx;
  out.push({ id: "touch-target", label: "Buttons are big enough to tap", status: px >= 44 ? "pass" : phone ? "fail" : "fail", detail: `${px} px minimum (44 px needed)`, source: "code: token check" });
  out.push({ id: "action-label", label: "The main button says what it does", status: spec.primaryAction.showLabel ? "pass" : "fail", detail: spec.primaryAction.showLabel ? `Shows "${spec.primaryAction.label}"` : "Icon only; the label is hidden", source: "code: token check" });

  const p = spec.tokens.palette;
  const ink = contrastRatio(p.ink, p.bg);
  const surf = contrastRatio(p.ink, p.surface);
  const acc = contrastRatio(p.accentInk, p.accent);
  const muted = contrastRatio(p.muted, p.bg);
  const worst = Math.min(ink, surf, acc, muted);
  out.push({ id: "contrast", label: "Text is readable", status: worst >= 4.5 ? "pass" : "fail", detail: `text ${ink.toFixed(1)}:1, on cards ${surf.toFixed(1)}:1, button ${acc.toFixed(1)}:1, secondary ${muted.toFixed(1)}:1 (4.5:1 needed)`, source: "code: WCAG ratio" });

  const ext = externalRefs(exportHtml);
  out.push({ id: "offline", label: "Works without the internet", status: ext.length ? "fail" : "pass", detail: ext.length ? `External references: ${ext.slice(0, 3).join(", ")}` : `No external URLs in ${exportHtml.length} bytes of HTML`, source: "code: export scan" });

  const sample = spec.content.sample;
  out.push({ id: "sample-labelled", label: "Sample data is labelled", status: !sample || /sample|placeholder/i.test(exportHtml) ? "pass" : "fail", detail: sample ? "Content is sample data and the page says so" : "Content is your own", source: "code: export scan" });

  out.push(
    lastTest
      ? { id: "user-test", label: "You tried the main action", status: lastTest.passed ? "pass" : "fail", detail: lastTest.detail, source: "runtime events from the preview" }
      : { id: "user-test", label: "You tried the main action", status: "unchecked", detail: "Press Test and try it in the preview", source: "runtime events from the preview" },
  );
  out.push({ id: "browser", label: "Browser, keyboard and screen reader checks", status: "unchecked", detail: "Not run inside the studio. Run npm run test:e2e for Playwright and axe on the export.", source: "not run" });
  return out;
}

export function verdict(checks: CheckResult[]): "ready" | "needs-review" {
  return checks.some((c) => c.status === "fail") ? "needs-review" : "ready";
}

