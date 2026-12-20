export type Language = "en" | "hi" | "hinglish";

export type EngineId = "cloud" | "local" | "rules" | "gemini";

export interface EngineReport {
  id: EngineId;
  label: string;
  fellBack: boolean;
}

export interface Evidence {
  text: string;
  quote: string;
}

export interface XqcHit {
  id: string;
  phrase: string;
  count: number;
  meaning: string;
  meme: string;
}

export interface ClarifyQuestion {
  id: string;
  text: string;
  options: [string, string, string];
}

export interface ClarifyAnswer {
  questionId: string;
  question: string;
  answer: string;
}

export interface TokenReport {
  raw: number;
  refined: number;
  saved: number;
  savedPct: number;
  engineIn: number;
  engineOut: number;
  /** Tokens of the tailored website build plan, already included in `refined`. */
  plan?: number;
  method: "estimate";
}

export interface KitFile {
  path: string;
  content: string;
}

export interface IntentReport {
  runId: string;
  language: Language;
  transcript: string;
  goal: string;
  said: Evidence[];
  inferred: Evidence[];
  suggested: string[];
  unknowns: string[];
  question: ClarifyQuestion | null;
  prompt: string;
  xqc: { total: number; hits: XqcHit[] };
  tokens: TokenReport;
  kit: KitFile[];
  engine: EngineReport;
  /** Present when the request is to build a website: ranked design directions and the prompt before the tailored plan. */
  web?: WebTailor | null;
}

export interface RankedDirection {
  id: string;
  score: number;
  /** Keyword-match heuristic mapped to 12-96. Not a probability. */
  confidence: number;
  reasons: string[];
}

export interface WebTailor {
  basePrompt: string;
  subject: string;
  ranked: RankedDirection[];
  chosen: string;
}

export interface ReferenceRequest {
  url: string;
}

export interface ReferenceReport {
  kind: "url" | "figma";
  label: string;
  url: string;
  title?: string;
  description?: string;
  palette?: string[];
  luminance?: number;
  saturation?: number;
  hue?: number;
  warm?: boolean;
  tech?: string[];
  fonts?: string[];
  note?: string;
}

export interface RefineRequest {
  name: string;
  transcript: string;
  answers?: ClarifyAnswer[];
  engine?: EngineId;
}

export type VoiceProvider = "elevenlabs" | "workers-ai";

export interface TranscribeResponse {
  text: string;
  language: Language;
  provider?: VoiceProvider;
}

export interface SpeakRequest {
  text: string;
}

export interface EnginesResponse {
  cloud: { available: boolean; label: string };
  local: { available: boolean; label: string };
  gemini: { available: boolean; label: string; via: "ai-gateway" | "direct" | null };
  /** Speech-to-text and read-aloud: ElevenLabs when its key is set, else Workers AI when enabled. */
  voice?: { available: boolean; provider: "elevenlabs" | "workers-ai" | null };
}

export interface LeaderboardRow {
  name: string;
  runs: number;
  xqcTotal: number;
  tokensSaved: number;
}

export interface ApiError {
  error: string;
}

