import { readdirSync, readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getPlatformProxy } from "wrangler";
import type { SongInput } from "../lib/types";
import app from "./index";
import { clientAddress } from "./auth";
import { getHelperStatus } from "./db";
import type { Env } from "./env";
import { MAX_SONG_BYTES } from "./validate";

const SITE = "https://bassapp.example.workers.dev";
const DAY = 24 * 60 * 60 * 1000;

let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>;
let env: Env;

beforeAll(async () => {
  proxy = await getPlatformProxy<Env>({ persist: false });
  for (const file of readdirSync("migrations").sort()) {
    const sql = readFileSync(`migrations/${file}`, "utf8").replace(/--.*$/gm, "");
    await proxy.env.DB.batch(sql.split(";").filter((s) => s.trim()).map((s) => proxy.env.DB.prepare(s)));
  }
}, 30_000);
afterAll(() => proxy.dispose());

beforeEach(async () => {
  env = { DB: proxy.env.DB, SITE_PASSCODE: "low-e", HELPER_TOKEN: "helper-secret" };
  await env.DB.batch(["songs", "helper_status", "login_attempts"].map((t) => env.DB.prepare(`delete from ${t}`)));
});
afterEach(() => {
  vi.useRealTimers();
});

interface Options {
  body?: unknown;
  cookie?: string;
  headers?: Record<string, string>;
  site?: string;
}

const send = async (method: string, path: string, { body, cookie, headers, site = SITE }: Options = {}) =>
  app.request(
    site + path,
    {
      method,
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...headers },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    },
    env,
  );

const cookieOf = (res: Response) => res.headers.get("set-cookie")!.split(";")[0];
const signIn = async () => cookieOf(await send("POST", "/api/session", { body: { passcode: "low-e" } }));
const guess = (passcode: string, ip = "203.0.113.5") => send("POST", "/api/session", { body: { passcode }, headers: { "cf-connecting-ip": ip } });
const errorOf = async (res: Response) => ((await res.json()) as { error: string }).error;

const song: SongInput = {
  title: "Walking Line",
  artist: "The Low Notes",
  source: { kind: "youtube", videoId: "dQw4w9WgXcQ" },
  artworkUrl: "https://i.scdn.co/image/abc",
  spotifyUrl: "",
  originalKey: "Em",
  bpm: 96,
  beatsPerBar: 4,
  chart: "[Verse]\n| Em | C | G | D |",
  timings: [0, 2.5, null, 7.512],
  patterns: {},
  bassNotes: [
    { id: "a", start: 0.1, end: 0.6, midi: 28, confidence: 0.93 },
    { id: "b", start: 0.7, end: 1.2, midi: 33, confidence: 0.4, string: 0, fret: 5, edited: true },
  ],
  strings: 4,
  notes: "Watch the slide.",
  duration: 201.25,
};

describe("signing in", () => {
  it("sets a signed, httpOnly cookie for 90 days", async () => {
    const res = await send("POST", "/api/session", { body: { passcode: "low-e" } });
    expect(res.status).toBe(200);
    const header = res.headers.get("set-cookie")!;
    for (const part of ["HttpOnly", "Secure", "SameSite=Lax", "Max-Age=7776000", "Path=/"]) expect(header).toContain(part);
    expect(await (await send("GET", "/api/session", { cookie: cookieOf(res) })).json()).toEqual({ signedIn: true, configured: true });
  });

  it("leaves Secure off only on this computer", async () => {
    const local = await send("POST", "/api/session", { body: { passcode: "low-e" }, site: "http://localhost:5173" });
    expect(local.headers.get("set-cookie")).not.toContain("Secure");
  });

  it("refuses a wrong passcode and a forged or expired cookie", async () => {
    const wrong = await guess("high-e");
    expect(wrong.status).toBe(401);
    expect(wrong.headers.get("set-cookie")).toBeNull();
    const good = await signIn();
    const forged = [good.slice(0, -1) + (good.endsWith("0") ? "1" : "0"), good.replace(/=\d/, "=9"), "session=", "session=x.y"];
    for (const cookie of forged) expect((await send("GET", "/api/songs", { cookie })).status).toBe(401);

    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 91 * DAY });
    expect((await send("GET", "/api/songs", { cookie: good })).status).toBe(401);
  });

  it("ends old sessions when the passcode changes, with or without SESSION_SECRET", async () => {
    for (const secret of [undefined, "signing-secret"]) {
      env.SITE_PASSCODE = "low-e";
      env.SESSION_SECRET = secret;
      const cookie = await signIn();
      expect((await send("GET", "/api/songs", { cookie })).status).toBe(200);
      env.SITE_PASSCODE = "low-b";
      expect((await send("GET", "/api/songs", { cookie })).status).toBe(401);
    }
  });

  it("signs out", async () => {
    const res = await send("DELETE", "/api/session", { cookie: await signIn() });
    expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("stays locked, and says so, until a passcode is set", async () => {
    const cookie = await signIn();
    for (const unset of [undefined, "", "  "]) {
      env.SITE_PASSCODE = unset;
      expect(await (await send("GET", "/api/session", { cookie })).json()).toEqual({ signedIn: false, configured: false });
      const res = await send("POST", "/api/session", { body: { passcode: "" } });
      expect(res.status).toBe(503);
      expect(await errorOf(res)).toMatch(/isn't set up/);
      expect((await send("GET", "/api/songs", { cookie })).status).toBe(401);
    }
  });

  it("stops an address after 10 wrong tries in 15 minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    for (let i = 0; i < 10; i++) expect((await guess("nope")).status).toBe(401);
    const refused = await guess("low-e");
    expect(refused.status).toBe(429);
    expect(await errorOf(refused)).toMatch(/15 minutes/);
    // Another address isn't affected.
    expect((await guess("low-e", "203.0.113.6")).status).toBe(200);

    vi.setSystemTime(Date.now() + 15 * 60 * 1000 + 1);
    expect((await guess("low-e")).status).toBe(200);
  });

  it("counts guesses sent at the same moment", async () => {
    const statuses = (await Promise.all(Array.from({ length: 20 }, () => guess("nope")))).map((r) => r.status);
    expect(statuses.filter((s) => s === 401)).toHaveLength(10);
    expect(statuses.filter((s) => s === 429)).toHaveLength(10);
  });

  it("treats one IPv6 network as one address", () => {
    expect(clientAddress("2001:db8:1:2:3:4:5:6")).toBe("2001:db8:1:2");
    expect(clientAddress("2001:0DB8:1:2::9")).toBe("2001:db8:1:2");
    expect(clientAddress("2001:db8::9")).toBe("2001:db8:0:0");
    expect(clientAddress("203.0.113.5")).toBe("203.0.113.5");
  });
});

describe("without the passcode", () => {
  it.each([
    ["GET", "/api/songs"],
    ["POST", "/api/songs"],
    ["GET", "/api/songs/some-id"],
    ["PUT", "/api/songs/some-id"],
    ["DELETE", "/api/songs/some-id"],
    ["GET", "/api/helper/hello"],
    ["GET", "/api"],
    ["GET", "/api/anything-else"],
    ["POST", "/api/anything-else"],
  ])("refuses %s %s", async (method, path) => {
    const res = await send(method, path, { body: method === "POST" || method === "PUT" ? song : undefined });
    expect(res.status).toBe(401);
    expect(Object.keys((await res.json()) as object)).toEqual(["error"]);
  });
});

describe("songs", () => {
  it("saves, loads, lists, changes and deletes a song", async () => {
    const cookie = await signIn();
    const created = await send("POST", "/api/songs", { cookie, body: song });
    expect(created.status).toBe(201);
    const saved = (await created.json()) as { id: string; createdAt: string; updatedAt: string };
    expect(saved).toEqual({ ...song, id: expect.any(String), createdAt: expect.any(String), updatedAt: expect.any(String) });
    const path = `/api/songs/${saved.id}`;

    const loaded = await send("GET", path, { cookie });
    expect(loaded.headers.get("cache-control")).toBe("no-store");
    expect(await loaded.json()).toEqual(saved);

    await send("POST", "/api/songs", { cookie, body: { ...song, title: "a quiet one" } });
    const list = (await (await send("GET", "/api/songs", { cookie })).json()) as Record<string, unknown>[];
    expect(list.map((s) => s.title)).toEqual(["a quiet one", "Walking Line"]);
    const { title, artist, artworkUrl, spotifyUrl, originalKey, bpm, duration, source } = song;
    expect(list[1]).toEqual({ id: saved.id, updatedAt: saved.updatedAt, title, artist, artworkUrl, spotifyUrl, originalKey, bpm, duration, source });

    const upload = { kind: "upload", sha256: "ab".repeat(32), fileName: "line.mp3" } as const;
    const changed = await send("PUT", path, { cookie, body: { ...song, title: "Walking Line 2", source: upload, strings: 5, bassNotes: [] } });
    expect(changed.status).toBe(200);
    const after = await (await send("GET", path, { cookie })).json();
    expect(after).toEqual(await changed.json());
    expect(after).toMatchObject({ title: "Walking Line 2", source: upload, strings: 5, bassNotes: [], createdAt: saved.createdAt });

    expect((await send("DELETE", path, { cookie })).status).toBe(200);
    for (const [method, body] of [["GET"], ["PUT", song], ["DELETE"]] as const) expect((await send(method, path, { cookie, body })).status).toBe(404);
  });

  it("holds thousands of bass notes and refuses more than fits", async () => {
    const cookie = await signIn();
    const notes = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ id: crypto.randomUUID(), start: i / 8, end: i / 8 + 0.1, midi: 40, confidence: 0.875, string: 1, fret: 7, edited: true }));
    const created = await send("POST", "/api/songs", { cookie, body: { ...song, bassNotes: notes(5000) } });
    expect(created.status).toBe(201);
    expect((await send("POST", "/api/songs", { cookie, body: { ...song, bassNotes: notes(5001) } })).status).toBe(400);
    expect((await send("POST", "/api/songs", { cookie, body: { ...song, notes: "x".repeat(MAX_SONG_BYTES) } })).status).toBe(413);
  });

  it.each([
    ["no title", { title: " " }],
    ["no source", { source: undefined }],
    ["a bad video ID", { source: { kind: "youtube", videoId: "../../etc" } }],
    ["a bad file fingerprint", { source: { kind: "upload", sha256: "123", fileName: "a.mp3" } }],
    ["a bad key", { originalKey: "H" }],
    ["six strings", { strings: 6 }],
    ["a script link", { spotifyUrl: "javascript:alert(1)" }],
    ["a chart that is too long", { chart: "x".repeat(50_001) }],
    ["a note that ends before it starts", { bassNotes: [{ id: "a", start: 2, end: 1, midi: 28, confidence: 1 }] }],
    ["a note on a string the bass doesn't have", { bassNotes: [{ id: "a", start: 1, end: 2, midi: 28, confidence: 1, string: 4, fret: 0 }] }],
  ])("refuses %s", async (_, change) => {
    const res = await send("POST", "/api/songs", { cookie: await signIn(), body: { ...song, ...change } });
    expect(res.status).toBe(400);
    expect(await errorOf(res)).toMatch(/\.$/);
    expect((await env.DB.prepare("select count(*) as n from songs").first<{ n: number }>())!.n).toBe(0);
  });

  it("refuses a body that isn't JSON", async () => {
    expect((await send("POST", "/api/songs", { cookie: await signIn(), body: "not json" })).status).toBe(400);
  });

  it("refuses writes from another site", async () => {
    const cookie = await signIn();
    const from = (headers: Record<string, string>) => send("POST", "/api/songs", { cookie, body: song, headers });
    expect((await from({ origin: "https://evil.example" })).status).toBe(403);
    expect((await from({ origin: "null" })).status).toBe(403);
    expect((await from({ "sec-fetch-site": "same-site" })).status).toBe(403);
    expect((await from({ origin: SITE, "sec-fetch-site": "same-origin" })).status).toBe(201);
  });
});

describe("helper address", () => {
  const hello = (body: unknown, token = "helper-secret") => send("POST", "/api/helper/hello", { body, headers: { authorization: `Bearer ${token}` } });

  it("keeps the newest address, with no passcode needed", async () => {
    expect(await getHelperStatus(env.DB)).toBeNull();
    expect((await hello({ url: "https://one.trycloudflare.com", version: 1 })).status).toBe(200);
    expect((await hello({ url: "https://two.trycloudflare.com/", version: 2 })).status).toBe(200);
    const status = (await getHelperStatus(env.DB))!;
    expect(status).toMatchObject({ url: "https://two.trycloudflare.com", version: 2 });
    expect(Date.now() - status.seenAt.getTime()).toBeLessThan(10_000);
  });

  it("refuses a wrong password, a missing one, and a bad address", async () => {
    const good = { url: "https://one.trycloudflare.com", version: 1 };
    expect((await hello(good, "wrong")).status).toBe(401);
    expect((await send("POST", "/api/helper/hello", { body: good })).status).toBe(401);
    for (const bad of [{ ...good, url: "http://one.example" }, { ...good, url: "https://a.example/path" }, { url: good.url }]) expect((await hello(bad)).status).toBe(400);
    env.HELPER_TOKEN = "";
    expect((await hello(good, "")).status).toBe(401);
    expect(await getHelperStatus(env.DB)).toBeNull();
  });
});
