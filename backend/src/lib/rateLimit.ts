import crypto from "crypto";
import type { Request, Response, NextFunction, RequestHandler } from "express";

/*
  Small in-memory fixed-window rate limiter. The API runs as a single Railway
  instance, so process memory is a fine store; counters reset on deploy.

  Client IP: browsers never call this API directly - the Next.js frontend
  proxies every request, so req.ip would be a Vercel server address shared by
  all visitors. The frontend therefore forwards the visitor's IP in
  X-TapAway-Client-IP. When INTERNAL_API_SECRET is set (on BOTH services), that
  header is only trusted if X-TapAway-Proxy-Secret matches, so callers hitting
  the API directly can't spoof it; they fall back to their real socket IP.
*/

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

// Drop expired buckets every minute so memory stays bounded.
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
}, 60_000).unref();

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

export function clientIp(req: Request): string {
  const forwarded = req.header("x-tapaway-client-ip")?.trim();
  if (forwarded) {
    const secret = process.env.INTERNAL_API_SECRET;
    const given = req.header("x-tapaway-proxy-secret") || "";
    if (!secret || safeEqual(given, secret)) return forwarded.slice(0, 64);
  }
  return req.ip || req.socket.remoteAddress || "unknown";
}

/** Consume one hit for `key`; returns seconds to wait if over the limit. */
export function hit(key: string, max: number, windowMs: number): number {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    b = { count: 0, resetAt: now + windowMs };
    buckets.set(key, b);
  }
  b.count += 1;
  return b.count > max ? Math.ceil((b.resetAt - now) / 1000) : 0;
}

/** Seconds to wait if `key` has already used `max` hits, without consuming one. */
export function peek(key: string, max: number): number {
  const b = buckets.get(key);
  if (!b || b.resetAt <= Date.now()) return 0;
  return b.count >= max ? Math.ceil((b.resetAt - Date.now()) / 1000) : 0;
}

export function clearKey(key: string) {
  buckets.delete(key);
}

export function tooMany(res: Response, retryAfterSec: number) {
  res.setHeader("Retry-After", String(retryAfterSec));
  return res
    .status(429)
    .json({ error: "Too many attempts. Please wait a few minutes and try again." });
}

/**
 * Per-client-IP limiter middleware. `keyExtra` optionally narrows the bucket
 * (e.g. by email) so people sharing an IP (offices, mobile carrier NAT) don't
 * lock each other out.
 */
export function rateLimit(opts: {
  name: string;
  max: number;
  windowMs: number;
  keyExtra?: (req: Request) => string | undefined;
}): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const extra = opts.keyExtra?.(req);
    const key = `${opts.name}:${clientIp(req)}${extra ? ":" + extra : ""}`;
    const wait = hit(key, opts.max, opts.windowMs);
    if (wait) return tooMany(res, wait);
    next();
  };
}

/** Lower-cased, trimmed email from the JSON body, for per-account buckets. */
export const bodyEmail = (req: Request) => {
  const e = (req.body && typeof req.body.email === "string" ? req.body.email : "")
    .trim()
    .toLowerCase();
  return e ? e.slice(0, 120) : undefined;
};

const MIN = 60_000;

// Failed logins per IP+account. Applied in the login handler (not as
// middleware) so only wrong passwords count, and a successful login clears it.
export const LOGIN_FAILS = { max: 10, windowMs: 15 * MIN };
export const loginFailKey = (req: Request, email: string) => `login-fail:${clientIp(req)}:${email}`;

// Failed logins per IP across all accounts (password spraying). Also counts
// failures only: many visitors can share one IP (mobile carrier NAT, offices),
// and people who type the right password must never be blocked by others.
export const LOGIN_IP_FAILS = { max: 50, windowMs: 15 * MIN };
export const loginIpFailKey = (req: Request) => `login-ip-fail:${clientIp(req)}`;
export const limits = {
  signup: rateLimit({ name: "signup", max: 20, windowMs: 60 * MIN }),
  forgot: rateLimit({ name: "forgot", max: 5, windowMs: 15 * MIN, keyExtra: bodyEmail }),
  forgotIp: rateLimit({ name: "forgot-ip", max: 30, windowMs: 60 * MIN }),
  reset: rateLimit({ name: "reset", max: 20, windowMs: 15 * MIN }),
  contact: rateLimit({ name: "contact", max: 8, windowMs: 15 * MIN }),
  createOrder: rateLimit({ name: "order", max: 20, windowMs: 60 * MIN }),
  coupon: rateLimit({ name: "coupon", max: 60, windowMs: 15 * MIN }),
  paymentProof: rateLimit({ name: "proof", max: 20, windowMs: 60 * MIN }),
  orderSummary: rateLimit({ name: "order-summary", max: 60, windowMs: 15 * MIN }),
};
