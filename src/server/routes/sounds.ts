// Saved sound: one private file per recording in R2, holding both tracks (see
// lib/audio-source/saved.ts). Songs made from the same recording share it.
import { Hono } from "hono";
import type { SongSource } from "../../lib/types";
import { countStorageUse, getStorageUse, listSongs, songSource, sourceId, sourceInUse } from "../db";
import type { AppEnv, Env } from "../env";
import { problem } from "../http";

/** Storage must never cost anything. Cloudflare gives 10 GB, 1 million class A and 10 million
 * class B operations a month for free. The app stops at 9 GB, which leaves room for saves that
 * land together, and at half the operations: a billing month can touch two calendar months, and
 * the rest is for anything done outside the app. Raising these can lead to a bill. */
export const LIMITS = { bytes: 9e9, classA: 500_000, classB: 5_000_000 };
/** Cloudflare's free plan refuses requests over 100 MB. */
export const MAX_SOUND_BYTES = 95e6;

const keyOf = (s: SongSource) => `sound/${s.kind}/${sourceId(s)}`;

class Paused extends Error {}

/** Every storage operation is counted here before it is made. Deleting is free and isn't counted. */
async function spend(env: Env, classA: number, classB: number) {
  if (!(await countStorageUse(env.DB, { classA, classB }, LIMITS))) throw new Paused();
}

async function allSounds(env: Env): Promise<Map<string, number>> {
  const sizes = new Map<string, number>();
  let cursor: string | undefined;
  do {
    await spend(env, 1, 0);
    const page = await env.SOUNDS.list({ prefix: "sound/", cursor });
    for (const o of page.objects) sizes.set(o.key, o.size);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return sizes;
}

const total = (sizes: Map<string, number>) => [...sizes.values()].reduce((a, b) => a + b, 0);

/** Deletes a recording's sound, unless a song other than `songId` still uses it. */
export async function dropSound(env: Env, source: SongSource, songId: string) {
  if (!(await sourceInUse(env.DB, source, songId))) await env.SOUNDS.delete(keyOf(source));
}

export const sounds = new Hono<AppEnv>();

sounds.onError((e, c) => {
  if (e instanceof Paused) return problem(c, "Saved sound is paused until the 1st of next month, so your storage stays free.", 507);
  throw e;
});

const missing = "That song isn't here. It may have been deleted.";

/** How full the storage is, and which songs can play without the home computer. */
sounds.get("/sounds", async (c) => {
  const sizes = await allSounds(c.env).catch((e: unknown) => {
    if (e instanceof Paused) return null;
    throw e;
  });
  const [songs, use] = await Promise.all([listSongs(c.env.DB), getStorageUse(c.env.DB)]);
  return c.json({
    used: { bytes: sizes && total(sizes), ...use },
    limits: LIMITS,
    songIds: songs.filter((s) => sizes?.has(keyOf(s.source))).map((s) => s.id),
  });
});

sounds.get("/songs/:id/sound", async (c) => {
  const source = await songSource(c.env.DB, c.req.param("id"));
  if (!source) return problem(c, missing, 404);
  await spend(c.env, 0, 1);
  const sound = await c.env.SOUNDS.get(keyOf(source));
  if (!sound) return problem(c, "This song's sound isn't saved yet.", 404);
  return new Response(sound.body, { headers: { "content-type": "application/octet-stream", "content-length": String(sound.size), "x-content-type-options": "nosniff" } });
});

sounds.put("/songs/:id/sound", async (c) => {
  const id = c.req.param("id");
  const bytes = Number(c.req.header("content-length"));
  const body = c.req.raw.body;
  if (!body || !Number.isSafeInteger(bytes) || bytes <= 0) return problem(c, "Send the song's sound.", 400);
  if (bytes > MAX_SOUND_BYTES) return problem(c, "This song is too long to save. It still plays from your home computer.", 413);
  const source = await songSource(c.env.DB, id);
  if (!source) return problem(c, missing, 404);
  // The song may have been given another recording while this one was on its way.
  if (c.req.header("x-recording") !== sourceId(source)) return problem(c, "This song now uses another recording.", 409);
  const key = keyOf(source);
  const sizes = await allSounds(c.env);
  if (total(sizes) - (sizes.get(key) ?? 0) + bytes > LIMITS.bytes) return problem(c, "Your sound storage is full. Delete songs you no longer need to make room.", 507);
  await spend(c.env, 1, 0);
  await c.env.SOUNDS.put(key, body);
  // Deleted meanwhile: don't leave its sound behind.
  if (!(await sourceInUse(c.env.DB, source))) await c.env.SOUNDS.delete(key);
  return c.json({ ok: true });
});
