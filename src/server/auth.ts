import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { clearLoginAttempts, recordLoginAttempt } from "./db";
import type { AppEnv, Env } from "./env";
import { problem } from "./http";

// There are no accounts. One passcode (SITE_PASSCODE) opens the whole site, and a
// signed cookie remembers it for 90 days.

const COOKIE = "session";
const MAX_AGE = 60 * 60 * 24 * 90;

const NOT_SET_UP = "This site isn't set up yet. Its owner needs to set SITE_PASSCODE.";

const encoder = new TextEncoder();

const passcode = (env: Env) => env.SITE_PASSCODE?.trim() || null;

export const passcodeConfigured = (env: Env) => passcode(env) !== null;

/** Compares digests, so the time taken says nothing about the text or its length. */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [x, y] = (await Promise.all([a, b].map((s) => crypto.subtle.digest("SHA-256", encoder.encode(s))))).map((d) => new Uint8Array(d));
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

/** Signs an expiry time. The passcode is part of what's signed, so changing it ends every session. */
async function sign(env: Env, pass: string, expires: string): Promise<string> {
  const secret = encoder.encode(env.SESSION_SECRET || pass);
  const key = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(`session:${expires}:${pass}`));
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function isSignedIn(c: Context<AppEnv>): Promise<boolean> {
  const pass = passcode(c.env);
  const [, expires, signature] = /^(\d{1,15})\.([0-9a-f]{64})$/.exec(getCookie(c, COOKIE) ?? "") ?? [];
  if (!pass || !expires || Number(expires) <= Date.now()) return false;
  return safeEqual(signature, await sign(c.env, pass, expires));
}

export const requirePasscode: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (await isSignedIn(c)) return next();
  return problem(c, passcodeConfigured(c.env) ? "Enter the passcode first." : NOT_SET_UP, 401);
};

/** Refuses writes sent by a page on another site. Programs that aren't browsers send no Origin. */
export const sameOriginWrites: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.req.method !== "GET" && c.req.method !== "HEAD") {
    const origin = c.req.header("origin");
    const site = c.req.header("sec-fetch-site");
    if ((origin && origin !== new URL(c.req.url).origin) || (site && site !== "same-origin" && site !== "none"))
      return problem(c, "That request came from another site, so it was refused.", 403);
  }
  return next();
};

/** Who is asking. A home IPv6 connection holds a whole /64, so those count as one address. */
export function clientAddress(ip: string | undefined): string {
  if (!ip) return "unknown";
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [head, tail] = ip.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const gap = tail === undefined ? [] : Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0");
  return [...left, ...gap, ...right].slice(0, 4).map((h) => h.replace(/^0+(?=.)/, "")).join(":");
}

export async function signIn(c: Context<AppEnv>, attempt: unknown): Promise<Response> {
  const pass = passcode(c.env);
  if (!pass) return problem(c, NOT_SET_UP, 503);
  const address = clientAddress(c.req.header("cf-connecting-ip"));
  // Counted before the check, so guesses sent at the same moment can't slip through.
  if (!(await recordLoginAttempt(c.env.DB, address))) return problem(c, "Too many wrong passcodes. Wait 15 minutes, then try again.", 429);
  if (typeof attempt !== "string" || !(await safeEqual(attempt.trim(), pass))) return problem(c, "That passcode isn't right.", 401);
  await clearLoginAttempts(c.env.DB, address);

  const expires = String(Date.now() + MAX_AGE * 1000);
  setCookie(c, COOKIE, `${expires}.${await sign(c.env, pass, expires)}`, { ...cookieOptions(c), maxAge: MAX_AGE });
  return c.json({ ok: true });
}

export function signOut(c: Context<AppEnv>): Response {
  deleteCookie(c, COOKIE, cookieOptions(c));
  return c.json({ ok: true });
}

function cookieOptions(c: Context<AppEnv>) {
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(new URL(c.req.url).hostname);
  return { httpOnly: true, sameSite: "Lax", secure: !local, path: "/" } as const;
}

/** True when the request carries the helper's password. */
export async function isHelper(c: Context<AppEnv>): Promise<boolean> {
  const token = c.env.HELPER_TOKEN;
  const header = c.req.header("authorization");
  return Boolean(token) && Boolean(header?.startsWith("Bearer ")) && safeEqual(header!.slice(7), token!);
}
