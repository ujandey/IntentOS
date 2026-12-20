import type { XqcHit } from "../../shared/contract";

export type LexiconId =
  | "swarm"
  | "git_thing"
  | "not_sam_altman"
  | "optimus_prime"
  | "gauntlet_loop"
  | "maximum_tokens"
  | "zerg";

interface LexiconEntry {
  id: LexiconId;
  phrase: string;
  pattern: RegExp;
  meaning: string;
  meme: string;
}

const APOS = "['’`]";

export const LEXICON: readonly LexiconEntry[] = [
  {
    id: "swarm",
    phrase: "swarm",
    pattern: /\bswarm(?:s|ed|ing)?\b/giu,
    meaning: "Split the work across parallel subagents",
    meme: "SWARM. Not a drop left in the local pond.",
  },
  {
    id: "git_thing",
    phrase: "the git thing",
    pattern: /\bgit\s+thing\b/giu,
    meaning: "Initialise a git repository and commit work in small steps",
    meme: "He doesn't know what git is. He knows it's better for the load.",
  },
  {
    id: "not_sam_altman",
    phrase: "I'm not Sam Altman",
    pattern: new RegExp(`\\b(?:i${APOS}?m|i\\s+am)\\s+not\\s+(?:sam\\s+)?altman\\b`, "giu"),
    meaning: "The user is not technical. Make the changes yourself, do not ask the user to edit code",
    meme: "Not Sam Altman. Do your job, he'll do his.",
  },
  {
    id: "optimus_prime",
    phrase: "we want Optimus Prime",
    pattern: /\boptimus\s+prime\b/giu,
    meaning: "Aim for the highest quality bar, not a minimal version",
    meme: "Roll out. Bumblebee is not acceptable.",
  },
  {
    id: "gauntlet_loop",
    phrase: "gauntlet loop",
    pattern: /\bgauntlet[\s-]*loop(?:s|ed|ing)?\b/giu,
    meaning: "Iterate against the reference and verify each pass until it matches",
    meme: "Gauntlet loop until it's one to one.",
  },
  {
    id: "maximum_tokens",
    phrase: "maximum tokens",
    pattern: /\bmax(?:imum)?\s+tokens?\b/giu,
    meaning: "No effort cap. Keep going until the acceptance check passes",
    meme: "Maximum tokens. The meter has left the building.",
  },
  {
    id: "zerg",
    phrase: "zerg everything",
    pattern: /\bzerg(?:s|ed|ing)?\b/giu,
    meaning: "Parallelise every independent task",
    meme: "ZERG RUSH. Every task at once.",
  },
];

export interface LexiconResult {
  total: number;
  hits: XqcHit[];
}

export function detectLexicon(text: string): LexiconResult {
  const hits: XqcHit[] = [];
  for (const entry of LEXICON) {
    const count = text.match(entry.pattern)?.length ?? 0;
    if (count > 0) {
      hits.push({ id: entry.id, phrase: entry.phrase, count, meaning: entry.meaning, meme: entry.meme });
    }
  }
  return { total: hits.reduce((n, h) => n + h.count, 0), hits };
}

