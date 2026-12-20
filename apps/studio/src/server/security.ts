import { randomBytes, timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

export const COOKIE = "intentos_session";

export interface SecurityOptions {
  port: number;
  token: string;
  runtimeHash: string;
}

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

function cookieValue(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function studioCsp(runtimeHash: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' ${runtimeHash}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "media-src 'self' blob: data:",
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export function sessionCookie(token: string): string {
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict`;
}

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function needsSession(req: FastifyRequest): boolean {
  // Use the matched route so URL encoding cannot bypass the check.
  const route = req.routeOptions.url ?? "";
  return MUTATING.has(req.method) || (route.startsWith("/api/") && route !== "/api/status");
}

export function installSecurity(app: FastifyInstance, opts: SecurityOptions): void {
  const hosts = new Set([`127.0.0.1:${opts.port}`, `localhost:${opts.port}`]);
  const origins = new Set([`http://127.0.0.1:${opts.port}`, `http://localhost:${opts.port}`]);
  const csp = studioCsp(opts.runtimeHash);
  const deny = (reply: FastifyReply, code: number, error: string) => reply.code(code).header("content-type", "application/json").send({ error });

  app.addHook("onRequest", async (req, reply) => {
    const host = req.headers.host ?? "";
    if (!hosts.has(host)) return deny(reply, 421, "unexpected host");
    const origin = req.headers.origin;
    if (origin !== undefined && (!origins.has(origin) || origin !== `http://${host}`)) return deny(reply, 403, "unexpected origin");
    if (needsSession(req)) {
      if (MUTATING.has(req.method) && origin === undefined && req.headers["sec-fetch-site"] !== "same-origin") return deny(reply, 403, "missing origin");
      const got = cookieValue(req.headers.cookie, COOKIE);
      if (!got || !same(got, opts.token)) return deny(reply, 401, "session expired; reload the page");
    }
  });

  app.addHook("onSend", async (_req, reply, payload) => {
    if (_req.routeOptions.url?.startsWith("/api/")) reply.header("cache-control", "no-store");
    reply.header("content-security-policy", csp);
    reply.header("x-content-type-options", "nosniff");
    reply.header("referrer-policy", "no-referrer");
    reply.header("cross-origin-opener-policy", "same-origin");
    reply.header("cross-origin-resource-policy", "same-origin");
    reply.header("x-frame-options", "DENY");
    reply.header("permissions-policy", "microphone=(self), camera=(), geolocation=()");
    reply.removeHeader("access-control-allow-origin");
    return payload;
  });
}

