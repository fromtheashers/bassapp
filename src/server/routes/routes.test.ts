import { createHmac } from "node:crypto";
import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppEnv, Env } from "../env";
import { routes } from ".";
import { forgetSpotifyToken } from "./spotify";

const TOKEN = "test-helper-password-123";
const app = new Hono<AppEnv>().route("/api", routes);

/** A stand-in for D1 that only knows the helper's row. */
const db = (seenAt: number | null) =>
  ({ prepare: () => ({ first: async () => (seenAt === null ? null : { url: "https://abc.trycloudflare.com", version: 1, seen_at: seenAt }) }) }) as unknown as D1Database;

const env = (over: Partial<Env> = {}): Env => ({ DB: db(Date.now()), SOUNDS: {} as R2Bucket, HELPER_TOKEN: TOKEN, ...over });
const post = (body: unknown, e = env()) => app.request("/api/passes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, e);
const json = async (r: Response | Promise<Response>) => (await (await r).json()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

afterEach(() => {
  vi.unstubAllGlobals();
  forgetSpotifyToken();
});

describe("GET /api/helper", () => {
  it("is online within 3 minutes of the last report, and never says the address or password", async () => {
    const res = await app.request("/api/helper", {}, env({ DB: db(Date.now() - 170_000) }));
    const text = await res.text();
    expect(JSON.parse(text).online).toBe(true);
    expect(text).not.toContain(TOKEN);
    expect(text).not.toContain("trycloudflare");
    expect(await json(app.request("/api/helper", {}, env({ DB: db(Date.now() - 200_000) })))).toMatchObject({ online: false });
    expect(await json(app.request("/api/helper", {}, env({ DB: db(null) })))).toEqual({ online: false, seenAt: null });
  });
});

describe("POST /api/passes", () => {
  it.each([
    [{ kind: "youtube", id: "dQw4w9WgXcQ" }, "dQw4w9WgXcQ"],
    [{ kind: "upload" }, "upload"],
    [{ kind: "uploaded", id: "a".repeat(64) }, `up:${"a".repeat(64)}`],
  ])("signs a 2-minute pass the helper accepts for %j", async (body, v) => {
    const { url, ticket } = await json(post(body));
    expect(url).toBe("https://abc.trycloudflare.com");
    const [payload, signature] = ticket.split(".");
    expect(signature).toBe(createHmac("sha256", TOKEN).update(payload).digest("base64url"));
    const read = JSON.parse(Buffer.from(payload, "base64url").toString());
    expect(read.v).toBe(v);
    expect(read.exp - Date.now() / 1000).toBeGreaterThan(115);
    expect(read.exp - Date.now() / 1000).toBeLessThanOrEqual(120);
  });

  it.each([{ kind: "youtube", id: "short" }, { kind: "uploaded", id: "xyz" }, { kind: "other" }, {}])("refuses %j", async (body) => {
    expect((await post(body)).status).toBe(400);
  });

  it("says plainly when there is no password or no helper", async () => {
    for (const e of [env({ HELPER_TOKEN: undefined }), env({ DB: db(null) }), env({ DB: db(Date.now() - 600_000) })]) {
      const res = await post({ kind: "upload" }, e);
      expect(res.status).toBe(503);
      expect((await json(Promise.resolve(res))).error).toMatch(/helper/i);
    }
  });
});

describe("GET /api/video-info", () => {
  it("asks only YouTube's oEmbed", async () => {
    const fetcher = vi.fn(async () => Response.json({ title: "Artist - Song", author_name: "Artist" }));
    vi.stubGlobal("fetch", fetcher);
    expect(await json(app.request("/api/video-info?id=dQw4w9WgXcQ", {}, env()))).toEqual({ title: "Artist - Song", channel: "Artist" });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(String((fetcher.mock.calls[0] as unknown[])[0])).toContain("youtube.com/oembed");
    expect((await app.request("/api/video-info?id=nope", {}, env())).status).toBe(400);
  });
});

describe("GET /api/spotify/search", () => {
  const keys = { SPOTIFY_CLIENT_ID: "test-client-id", SPOTIFY_CLIENT_SECRET: "test-client-secret" };

  it("says when Spotify isn't set up", async () => {
    expect(await json(app.request("/api/spotify/search?q=hello", {}, env()))).toEqual({ configured: false, results: [] });
  });

  it("returns at most 8 results, reuses its token and keeps the secret", async () => {
    const track = { name: "Song", artists: [{ name: "A" }, { name: "B" }], album: { images: [{ url: "big" }, { url: "mid" }] }, external_urls: { spotify: "https://open.spotify.com/track/1" } };
    const fetcher = vi.fn(async (url: string) =>
      url.includes("accounts.spotify.com") ? Response.json({ access_token: "tok", expires_in: 3600 }) : Response.json({ tracks: { items: Array(10).fill(track) } }),
    );
    vi.stubGlobal("fetch", fetcher);
    const first = await app.request("/api/spotify/search?q=hello", {}, env(keys));
    const text = await first.text();
    expect(text).not.toContain("test-client-secret");
    const body = JSON.parse(text);
    expect(body.results).toHaveLength(8);
    expect(body.results[0]).toEqual({ title: "Song", artist: "A, B", artworkUrl: "mid", spotifyUrl: "https://open.spotify.com/track/1" });
    await app.request("/api/spotify/search?q=again", {}, env(keys));
    expect(fetcher.mock.calls.filter(([u]) => u.includes("accounts.spotify.com"))).toHaveLength(1);
  });
});
