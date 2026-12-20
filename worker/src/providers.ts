export type Provider = "google-ai-studio" | "elevenlabs";
export type Via = "ai-gateway" | "direct";

export interface ProviderEnv {
  CF_ACCOUNT_ID?: string;
  AI_GATEWAY_ID?: string;
  AI_GATEWAY_TOKEN?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  ELEVENLABS_API_KEY?: string;
  ELEVENLABS_VOICE_ID?: string;
  ELEVENLABS_TTS_MODEL?: string;
  ELEVENLABS_STT_MODEL?: string;
}

const DIRECT_BASE: Record<Provider, string> = {
  "google-ai-studio": "https://generativelanguage.googleapis.com",
  elevenlabs: "https://api.elevenlabs.io",
};

const KEY_HEADER: Record<Provider, string> = {
  "google-ai-studio": "x-goog-api-key",
  elevenlabs: "xi-api-key",
};

export interface ProviderRoute {
  url: string;
  headers: Record<string, string>;
  via: Via;
}

const clean = (v: string | undefined) => v?.trim() || undefined;

export function gatewayConfigured(env: ProviderEnv): boolean {
  return Boolean(clean(env.CF_ACCOUNT_ID) && clean(env.AI_GATEWAY_ID));
}

/** Sends provider calls through Cloudflare AI Gateway when it is configured, so they are logged, rate limited and cacheable there. */
export function providerRoute(env: ProviderEnv, provider: Provider, key: string, path: string): ProviderRoute {
  const headers: Record<string, string> = { [KEY_HEADER[provider]]: key };
  const account = clean(env.CF_ACCOUNT_ID);
  const gateway = clean(env.AI_GATEWAY_ID);
  if (account && gateway) {
    const token = clean(env.AI_GATEWAY_TOKEN);
    if (token) headers["cf-aig-authorization"] = `Bearer ${token}`;
    return { url: `https://gateway.ai.cloudflare.com/v1/${account}/${gateway}/${provider}${path}`, headers, via: "ai-gateway" };
  }
  return { url: `${DIRECT_BASE[provider]}${path}`, headers, via: "direct" };
}

export const PROVIDER_TIMEOUT_MS = 20000;

