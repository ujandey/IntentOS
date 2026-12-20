import { describe, expect, it } from "vitest";
import { makeApp, HOST, ORIGIN } from "./helpers";

function stub(handler: (req: Request) => Promise<Response> | Response) {
  const calls: { url: string; bytes: number; type: string | null }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    const body = init.body as Uint8Array;
    calls.push({ url, bytes: body.byteLength, type: new Headers(init.headers).get("content-type") });
    return handler(new Request(url, init));
  }) as unknown as typeof fetch;
  return { f, calls };
}

async function app(handler: (req: Request) => Promise<Response> | Response) {
  const st = stub(handler);
  const s = await makeApp({ voice: { url: "https://voice.example/api/transcribe", fetch: st.f, timeoutMs: 100 } });
  const send = (bytes: Uint8Array, type = "audio/webm") =>
    s.app.inject({ method: "POST", url: "/api/voice", payload: Buffer.from(bytes), headers: { host: HOST, origin: ORIGIN, cookie: `intentos_session=${s.token}`, "content-type": type } });
  return { s, st, send };
}

describe("voice proxy", () => {
  it("refuses to send anything before consent", async () => {
    const { s, st, send } = await app(() => Response.json({ text: "hi", language: "en" }));
    const r = await send(new Uint8Array([1, 2, 3]));
    expect(r.statusCode).toBe(428);
    expect(st.calls).toHaveLength(0);
    expect((await s.call("GET", "/api/voice/consent")).json()).toEqual({ consented: false, destination: "voice.example" });
  });
  it("proxies only the recording after consent and returns the transcript", async () => {
    const { s, st, send } = await app(() => Response.json({ text: " bhai college badminton ke fixtures ", language: "hinglish" }));
    await s.call("POST", "/api/voice/consent", { allow: true });
    const r = await send(new Uint8Array(1000), "audio/webm;codecs=opus");
    expect(r.statusCode).toBe(200);
    expect(r.json().text).toBe("bhai college badminton ke fixtures");
    expect(r.json().language).toBe("hinglish");
    expect(r.json().receipt.decision.explanation).toMatch(/free_remote_quota/);
    expect(r.json().receipt.leftDevice[0]).toMatch(/1000 bytes/);
    expect(st.calls).toEqual([{ url: "https://voice.example/api/transcribe", bytes: 1000, type: "audio/webm" }]);
  });
  it("redacts upstream error bodies and handles timeouts", async () => {
    const { s, send } = await app(() => new Response("secret stack trace token=abc", { status: 500 }));
    await s.call("POST", "/api/voice/consent", { allow: true });
    const r = await send(new Uint8Array(10));
    expect(r.statusCode).toBe(502);
    expect(r.body).not.toContain("secret");
    expect(r.json().error).toMatch(/keep typing/);
    const slow = await app((req) => new Promise<Response>((_, rej) => req.signal.addEventListener("abort", () => rej(req.signal.reason), { once: true })));
    await slow.s.call("POST", "/api/voice/consent", { allow: true });
    const t = await slow.send(new Uint8Array(10));
    expect(t.statusCode).toBe(502);
    expect(t.json().error).toMatch(/did not answer/);
  });
  it("rejects non-audio, oversized and cookieless uploads", async () => {
    const { s, send } = await app(() => Response.json({ text: "x", language: "en" }));
    await s.call("POST", "/api/voice/consent", { allow: true });
    expect((await send(new Uint8Array(10), "text/plain")).statusCode).toBe(415);
    expect((await send(new Uint8Array(8 * 1024 * 1024 + 1))).statusCode).toBe(413);
    const noCookie = await s.app.inject({ method: "POST", url: "/api/voice", payload: Buffer.from([1]), headers: { host: HOST, origin: ORIGIN, "content-type": "audio/webm" } });
    expect(noCookie.statusCode).toBe(401);
  });
});

