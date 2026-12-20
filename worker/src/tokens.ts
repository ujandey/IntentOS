import { countTokens as cl100kCount } from "gpt-tokenizer/encoding/cl100k_base";
import type { TokenReport } from "../../shared/contract";

export function countTokens(text: string): number {
  return cl100kCount(text);
}

export function tokenReport(transcript: string, prompt: string, engineIn: number, engineOut: number): TokenReport {
  const raw = countTokens(transcript);
  const refined = countTokens(prompt);
  const saved = raw - refined;
  const savedPct = raw > 0 ? Math.round((saved / raw) * 1000) / 10 : 0;
  return { raw, refined, saved, savedPct, engineIn, engineOut, method: "estimate" };
}

