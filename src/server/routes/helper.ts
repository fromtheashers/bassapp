// The home helper: whether it is there, and the short signed passes the browser
// takes to it. HELPER_TOKEN signs the pass and never leaves the Worker.
import { Hono } from "hono";
import { getHelperStatus } from "../db";
import type { AppEnv } from "../env";
import { maxBody, problem, readJson } from "../http";

/** The helper reports once a minute, so three missed reports mean it is off. */
const ONLINE_MS = 3 * 60_000;
const PASS_SECONDS = 120;

export const helper = new Hono<AppEnv>();

helper.get("/helper", async (c) => {
  const s = await getHelperStatus(c.env.DB);
  return c.json({ online: Boolean(s) && Date.now() - s!.seenAt.getTime() < ONLINE_MS, seenAt: s?.seenAt.toISOString() ?? null });
});

/** What a pass allows: "youtube" + video ID, "upload" (a new file), or "uploaded" + the file's SHA-256. */
function subject(kind: unknown, id: unknown): string | null {
  if (kind === "upload") return "upload";
  if (typeof id !== "string") return null;
  if (kind === "youtube") return /^[\w-]{11}$/.test(id) ? id : null;
  if (kind === "uploaded") return /^[0-9a-f]{64}$/.test(id) ? `up:${id}` : null;
  return null;
}

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function signPass(v: string, secret: string, now = Date.now()): Promise<string> {
  const encoder = new TextEncoder();
  const body = base64url(encoder.encode(JSON.stringify({ v, exp: Math.floor(now / 1000) + PASS_SECONDS })));
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return `${body}.${base64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(body))))}`;
}

helper.post("/passes", maxBody(1024, "That request is too large."), async (c) => {
  const body = await readJson(c);
  const v = subject(body.kind, body.id);
  if (!v) return problem(c, "That isn't a song the helper can prepare.", 400);
  if (!c.env.HELPER_TOKEN) return problem(c, "The site has no helper password yet. Set HELPER_TOKEN on the site, as the helper guide shows.", 503);
  const s = await getHelperStatus(c.env.DB);
  if (!s || Date.now() - s.seenAt.getTime() >= ONLINE_MS)
    return problem(c, "Your home computer's helper isn't connected. Turn that computer on, start the helper, then try again.", 503);
  return c.json({ url: s.url, ticket: await signPass(v, c.env.HELPER_TOKEN) });
});
