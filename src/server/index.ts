import { Hono, type Context } from "hono";
import { isHelper, isSignedIn, passcodeConfigured, requirePasscode, sameOriginWrites, signIn, signOut } from "./auth";
import { createSong, deleteSong, getSong, listSongs, setHelperStatus, songSource, sourceId, updateSong } from "./db";
import type { AppEnv } from "./env";
import { maxBody, problem, readJson } from "./http";
import { routes } from "./routes";
import { dropSound } from "./routes/sounds";
import { MAX_SONG_BYTES, songInput } from "./validate";

const app = new Hono<AppEnv>();

app.onError((e, c) => {
  console.error(e);
  return problem(
    c,
    String(e).includes("no such table")
      ? "The database isn't set up yet. Run npm run db:local on this computer, or npm run deploy for the live site."
      : "Something went wrong on the site. Try again in a moment.",
    500,
  );
});

app.use("/api/*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
});
app.use("/api/*", sameOriginWrites);

// Open to anyone: signing in, and the helper saying where it is.

const small = maxBody(4096, "That request is too large.");

app.get("/api/session", async (c) => c.json({ signedIn: await isSignedIn(c), configured: passcodeConfigured(c.env) }));
app.post("/api/session", small, async (c) => signIn(c, (await readJson(c)).passcode));
app.delete("/api/session", (c) => signOut(c));

app.post("/api/helper/hello", small, async (c) => {
  if (!(await isHelper(c))) return problem(c, "Wrong helper password.", 401);
  const body = await readJson(c);
  const url = typeof body.url === "string" ? body.url.replace(/\/+$/, "") : "";
  if (!/^https:\/\/[\w.-]+(:\d+)?$/.test(url)) return problem(c, "Send the helper's https address.", 400);
  if (!Number.isSafeInteger(body.version)) return problem(c, "Send the helper's version number.", 400);
  await setHelperStatus(c.env.DB, url, body.version as number);
  return c.json({ ok: true });
});

// Everything below needs the passcode.

app.use("/api/*", requirePasscode);

const noSong = (c: Context<AppEnv>) => problem(c, "That song isn't here. It may have been deleted.", 404);
const songSize = maxBody(MAX_SONG_BYTES, "That song is too large to save.");

app.get("/api/songs", async (c) => c.json(await listSongs(c.env.DB)));

app.post("/api/songs", songSize, async (c) => {
  const input = songInput(await readJson(c));
  if (!input.ok) return problem(c, input.error, 400);
  return c.json(await createSong(c.env.DB, input.value), 201);
});

app.get("/api/songs/:id", async (c) => {
  const song = await getSong(c.env.DB, c.req.param("id"));
  return song ? c.json(song) : noSong(c);
});

app.put("/api/songs/:id", songSize, async (c) => {
  const input = songInput(await readJson(c));
  if (!input.ok) return problem(c, input.error, 400);
  const id = c.req.param("id");
  const before = await songSource(c.env.DB, id);
  const song = await updateSong(c.env.DB, id, input.value);
  if (!song) return noSong(c);
  // Made from another recording now. The song is saved either way, so a slip here only leaves a file behind.
  if (before && sourceId(before) !== sourceId(song.source)) await dropSound(c.env, before, id).catch(console.error);
  return c.json(song);
});

app.delete("/api/songs/:id", async (c) => {
  const id = c.req.param("id");
  const source = await songSource(c.env.DB, id);
  if (!source) return noSong(c);
  // The sound goes first: if that fails, the song is still listed and can be deleted again.
  await dropSound(c.env, source, id);
  await deleteSong(c.env.DB, id);
  return c.json({ ok: true });
});

app.route("/api", routes);

app.notFound((c) => problem(c, "There is nothing at that address.", 404));

export default app;
