// Home helper for the bass app. Runs on a home computer and does what the website
// can't: downloads a video's audio with yt-dlp over the home connection, separates the
// bass and finds its notes (the bassworker Python package next to this file), and
// hands the results straight to the browser. Audio is held in memory only, never
// written to disk, and only the 3 most recent songs are kept.
//
// The helper listens on this computer only and is reached through a free Cloudflare
// quick tunnel (cloudflared, no account needed). It tells the site its address every
// minute. A browser that wants audio brings a short pass signed by the site.
//
// Needs Node 20+. Settings come from config.json next to this file:
// { "site": "https://…", "token": "…" }, optionally "port" (default 47331), "publicUrl"
// (an address that already reaches the port, instead of a quick tunnel), "python",
// "cloudflared", "ytdlp" (paths to programs) and "models" (folder of Demucs models).

import { spawn } from "node:child_process";
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = 1;
const MAX_BYTES = 60 * 1024 * 1024;
const MAX_SONGS = 3; // in memory, counting songs being prepared
const FETCH_LIMIT_MS = 10 * 60_000;
const KEEP_FAILED_MS = 10 * 60_000;

const here = path.dirname(fileURLToPath(import.meta.url));
const log = (...a) => console.log(new Date().toLocaleTimeString(), ...a);

function readConfig() {
  let c;
  try {
    // Windows PowerShell 5 writes a byte-order mark, which JSON.parse rejects.
    c = JSON.parse(readFileSync(path.join(here, "config.json"), "utf8").replace(/^\uFEFF/, ""));
    c.origin = new URL(c.site).origin;
  } catch {
    c = {};
  }
  if (!c.origin || typeof c.token !== "string" || c.token.length < 16) {
    log("config.json needs the site's address and a password of at least 16 characters. Run the helper setup again.");
    process.exit(1);
  }
  return c;
}

const config = readConfig();
const site = String(config.site).replace(/\/+$/, "");
const port = Number(config.port ?? 47331);
/** A program from config.json, else next to this file, else on PATH. */
const program = (set, names) => set ?? names.map((f) => path.join(here, f)).find(existsSync) ?? names.at(-1);
const ytdlp = program(config.ytdlp, ["yt-dlp.exe", "yt-dlp"]);
const cloudflared = program(config.cloudflared, ["cloudflared.exe", "cloudflared"]);
const python = program(config.python, [path.join(".venv", "Scripts", "python.exe"), path.join(".venv", "bin", "python")]);
const models = config.models ?? path.join(here, "models");

// ---- Running other programs, with everything kept in memory ----

const children = new Set();

function start(cmd, args, options) {
  const child = spawn(cmd, args, { windowsHide: true, cwd: here, ...options });
  children.add(child);
  child.on("close", () => children.delete(child));
  child.on("error", () => children.delete(child));
  return child;
}

/** The same, at low priority, so whatever the computer is being used for comes first. */
function startWork(cmd, args, options) {
  const child = start(cmd, args, options);
  try {
    if (child.pid) os.setPriority(child.pid, os.constants.priority.PRIORITY_LOW);
  } catch {}
  return child;
}

/** The audio of a YouTube video, or yt-dlp's explanation, which the site puts in plain words. */
function download(job, videoId) {
  return new Promise((resolve) => {
    const args = [
      "--ignore-config",
      "--format", "bestaudio[ext=webm]/bestaudio[ext=m4a]/bestaudio",
      "--output", "-",
      "--no-playlist", "--no-part", "--no-cache-dir", "--no-progress", "--quiet",
      "--match-filter", "duration < 900",
      "--js-runtimes", `node:${process.execPath}`,
      `https://www.youtube.com/watch?v=${videoId}`,
    ];
    const child = (job.child = startWork(ytdlp, args, { stdio: ["ignore", "pipe", "pipe"] }));
    const chunks = [];
    let size = 0;
    let stderr = "";
    let stopped = "";
    const stop = (why) => {
      stopped ||= why;
      chunks.length = 0;
      child.kill();
    };
    const timer = setTimeout(() => stop("ERROR: The download timed out."), FETCH_LIMIT_MS);
    child.stdout.on("data", (c) => {
      size += c.length;
      if (size > MAX_BYTES) stop("ERROR: That video's audio is larger than 60 MB. Pick a single-song video.");
      else if (!stopped) chunks.push(c);
    });
    child.stderr.on("data", (d) => (stderr = (stderr + d).slice(-20_000)));
    child.on("error", () => {
      clearTimeout(timer);
      resolve({ error: "ERROR: The YouTube downloader isn't installed on the helper." });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (stopped) resolve({ error: stopped });
      else if (code === 0 && size > 0) resolve({ audio: Buffer.concat(chunks) });
      // yt-dlp skips a filtered video quietly and reports success.
      else if (code === 0) resolve({ error: "ERROR: That video does not pass filter (duration < 900): it is 15 minutes or longer, or a live stream." });
      else resolve({ error: stderr.trim() || `ERROR: yt-dlp exited ${code}` });
    });
  });
}

/** Separates the bass and finds the notes. Resolves to {info, files} or {error}. */
function analyse(job, audio) {
  return new Promise((resolve) => {
    const env = { ...process.env, TORCH_HOME: models, HF_HOME: path.join(models, "hf"), PYTHONIOENCODING: "utf-8" };
    const child = (job.child = startWork(python, ["-m", "bassworker", "process"], { stdio: ["pipe", "pipe", "pipe"], env }));
    const chunks = [];
    let line = "";
    let problem = "";
    let lastWords = "";
    child.stdout.on("data", (c) => chunks.push(c));
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (d) => {
      const lines = (line + d).split(/[\r\n]+/);
      line = lines.pop().slice(-20_000);
      for (const l of lines) read(l);
    });
    const read = (l) => {
      let m = null;
      try {
        m = JSON.parse(l);
      } catch {}
      if (m && typeof m.error === "string") problem = m.error;
      else if (m && (m.stage === "separating" || m.stage === "listening")) Object.assign(job, { stage: m.stage, percent: Number(m.percent) || 0 });
      else if (l.trim()) lastWords = l.trim();
    };
    child.stdin.on("error", () => {}); // the program quit early; its exit code says why
    child.on("error", () => resolve({ error: "The helper's audio program isn't installed. Run the helper setup again." }));
    child.on("close", (code) => {
      read(line);
      if (code === 2 && problem) return resolve({ error: problem });
      const result = code === 0 ? unpack(Buffer.concat(chunks)) : null;
      if (result) return resolve(result);
      if (!job.cancelled) log(`The audio program stopped (${code}):`, lastWords);
      resolve({ error: "The helper couldn't prepare this song. Try again; if it keeps happening, restart the home computer and run the helper setup again." });
    });
    child.stdin.end(audio);
  });
}

/** Splits the audio program's output: one JSON line, then the files back to back. */
function unpack(out) {
  try {
    const end = out.indexOf(10);
    const info = JSON.parse(out.subarray(0, end).toString());
    const files = new Map();
    let at = end + 1;
    for (const { name, bytes } of info.files) {
      files.set(name, out.subarray(at, (at += bytes)));
    }
    return files.size && at === out.length ? { info, files } : null;
  } catch {
    return null;
  }
}

// ---- Songs: prepared one at a time, the 3 most recent kept in memory ----

// {id, v, state: waiting|working|ready|failed, stage, percent, input, info, files, error, child, used}
const jobs = new Map();
let receiving = 0; // uploads on their way in
let clock = 0;
let chain = Promise.resolve();

const isActive = (j) => j.state === "waiting" || j.state === "working";
const isBusy = () => [...jobs.values()].filter(isActive).length + receiving >= MAX_SONGS;
const BUSY = "The home computer is busy with other songs. Try again in a few minutes.";

/** The song if it is in memory or being prepared; asking for it makes it the most recent. */
function findSong(v) {
  const job = [...jobs.values()].find((j) => j.v === v && j.state !== "failed");
  if (job) job.used = ++clock;
  return job;
}

/** Drops the oldest finished songs so that one more fits. */
function makeRoom() {
  const all = [...jobs.values()];
  const ready = all.filter((j) => j.state === "ready").sort((a, b) => a.used - b.used);
  let held = ready.length + receiving + all.filter((j) => j.input || j.state === "working").length;
  while (held >= MAX_SONGS && ready.length) {
    jobs.delete(ready.shift().id);
    held--;
  }
}

function addJob(v, input = null) {
  const job = { id: randomUUID(), v, state: "waiting", stage: "waiting", percent: 0, input, used: ++clock };
  jobs.set(job.id, job);
  chain = chain.then(() => work(job)).catch((e) => fail(job, "The helper couldn't prepare this song. Try again.", e));
  return job;
}

async function work(job) {
  if (job.cancelled) return;
  let audio = job.input;
  if (!audio) {
    makeRoom();
    Object.assign(job, { state: "working", stage: "fetching" });
    log(`Fetching ${job.v}…`);
    const got = await download(job, job.v);
    if (job.cancelled) return;
    if (got.error) return fail(job, got.error);
    audio = got.audio;
  }
  Object.assign(job, { state: "working", stage: "separating", percent: 0 });
  const started = Date.now();
  const result = await analyse(job, audio);
  job.input = null;
  if (job.cancelled) return;
  if (result.error) return fail(job, result.error);
  Object.assign(job, { state: "ready", child: null, info: result.info, files: result.files, used: ++clock });
  log(`Ready in ${Math.round((Date.now() - started) / 1000)} s (${result.info.model} on ${result.info.device === "cuda" ? "the graphics card" : "the processor"}).`);
}

function fail(job, error, cause) {
  Object.assign(job, { state: "failed", error, input: null, child: null });
  log("Failed:", error.split("\n").filter(Boolean).pop(), cause ?? "");
  setTimeout(() => jobs.delete(job.id), KEEP_FAILED_MS).unref();
}

function cancel(job) {
  job.cancelled = true;
  job.input = null;
  job.child?.kill();
  jobs.delete(job.id);
}

// ---- Passes from the site ----

function same(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

const VIDEO = /^[\w-]{11}$/;
const UPLOADED = /^up:[0-9a-f]{64}$/;

/** What a valid, unexpired pass allows as {v, exp}, or {error}. */
function readPass(pass, ...allowed) {
  const [body, sig, extra] = typeof pass === "string" ? pass.split(".") : [];
  if (!body || !sig || extra !== undefined || !same(sig, createHmac("sha256", config.token).update(body).digest("base64url"))) return { error: "Bad pass." };
  let p;
  try {
    p = JSON.parse(Buffer.from(body, "base64url").toString());
  } catch {}
  if (typeof p?.v !== "string" || typeof p.exp !== "number") return { error: "Bad pass." };
  if (!(p.exp * 1000 > Date.now())) return { error: "Pass expired." };
  if (!allowed.some((a) => a.test(p.v))) return { error: "Bad pass." };
  return p;
}

// ---- What YouTube publicly shows about a video ----

const YOUTUBE_HEADERS = {
  "accept-language": "en-GB,en;q=0.9",
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
  // Skip the EU cookie-consent interstitial.
  cookie: "SOCS=CAI; CONSENT=YES+",
};

async function get(url, read) {
  try {
    const res = await fetch(url, { headers: YOUTUBE_HEADERS, signal: AbortSignal.timeout(5000) });
    return res.ok ? await read(res) : null;
  } catch {
    return null;
  }
}

/** oEmbed for the title and channel, then the watch page for the rest. Each is best effort. */
async function videoInfo(id) {
  const watch = `https://www.youtube.com/watch?v=${id}`;
  const [oembed, page] = await Promise.all([
    get(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`, (r) => r.json()),
    get(watch, (r) => r.text()),
  ]);
  const facts = { title: oembed?.title ?? "", channel: oembed?.author_name ?? "" };
  if (page) {
    const d = embeddedJson(page, "ytInitialPlayerResponse")?.videoDetails;
    if (d) {
      facts.title ||= d.title ?? "";
      facts.channel ||= d.author ?? "";
      facts.description = d.shortDescription;
      facts.lengthSeconds = Number(d.lengthSeconds) || undefined;
    }
    const music = musicSection(embeddedJson(page, "ytInitialData"));
    if (music) facts.music = music;
  }
  return facts.title ? facts : null;
}

/** Pulls `var NAME = {...};` out of the page and parses it. */
function embeddedJson(html, name) {
  const at = html.search(new RegExp(`(?:var |window\\["|window\\.)${name}"?\\]?\\s*=\\s*\\{`));
  if (at < 0) return null;
  const from = html.indexOf("{", at);
  // Scan to the matching brace, skipping strings.
  let depth = 0;
  let inString = false;
  for (let i = from; i < html.length; i++) {
    const c = html[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) {
      try {
        return JSON.parse(html.slice(from, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

function textOf(v) {
  if (typeof v === "string") return v;
  if (typeof v?.content === "string") return v.content;
  if (typeof v?.simpleText === "string") return v.simpleText;
  if (Array.isArray(v?.runs)) return v.runs.map((r) => r.text).join("");
  return undefined;
}

/** Song and artist from the description's "Music" card, in either of YouTube's layouts. */
function musicSection(data) {
  let found = null;
  const rows = {};
  const walk = (v, depth) => {
    if (found || depth > 40 || !v || typeof v !== "object") return;
    if (Array.isArray(v)) {
      for (const x of v) walk(x, depth + 1);
      return;
    }
    // Current layout: a card with the song as title and the artist as subtitle.
    const song = textOf(v.videoAttributeViewModel?.title);
    if (song) {
      found = { song, artist: textOf(v.videoAttributeViewModel.subtitle) };
      return;
    }
    // Older layout: rows labelled SONG and ARTIST.
    const row = v.infoRowRenderer;
    if (row) {
      const label = textOf(row.title)?.trim().toLowerCase();
      const value = textOf(row.defaultMetadata) ?? textOf(row.expandedMetadata);
      if (label && value && !(label in rows)) rows[label] = value;
    }
    for (const k in v) walk(v[k], depth + 1);
  };
  walk(data, 0);
  if (found) return found;
  return rows.song || rows.artist ? { song: rows.song, artist: rows.artist } : null;
}

// ---- The server the tunnel points at ----

const CORS = {
  "access-control-allow-origin": config.origin,
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers": "content-type, x-pass, x-file-name",
  "access-control-max-age": "600",
  vary: "origin",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};
const TYPES = { ".flac": "audio/flac", ".wav": "audio/wav", ".json": "application/json" };

/** The request body, or null when it is over the limit or cut off. Nothing over the limit is kept. */
function readBody(req, limit) {
  return new Promise((resolve) => {
    let chunks = [];
    let size = 0;
    req.on("data", (d) => {
      size += d.length;
      if (size > limit) chunks = [];
      else chunks.push(d);
    });
    req.on("end", () => resolve(size > limit ? null : Buffer.concat(chunks)));
    req.on("error", () => resolve(null));
    req.on("close", () => resolve(null));
  });
}

async function readTicket(req) {
  try {
    return JSON.parse((await readBody(req, 20_000)).toString()).ticket;
  } catch {
    return undefined;
  }
}

const usedPasses = new Map(); // upload passes work once: signature -> when it expires

async function takeUpload(req, text, json) {
  const pass = req.headers["x-pass"];
  const read = readPass(pass, /^upload$/);
  const refuse = (status, message) => {
    req.resume(); // let the browser finish sending, so it sees the message
    text(status, message);
  };
  if (read.error) return refuse(403, read.error);
  for (const [k, exp] of usedPasses) if (exp * 1000 < Date.now()) usedPasses.delete(k);
  const key = pass.split(".")[1];
  if (usedPasses.has(key)) return refuse(403, "This pass was already used. Try again.");
  const tooBig = "That file is larger than 60 MB. Use a smaller file, such as an MP3.";
  if (Number(req.headers["content-length"]) > MAX_BYTES) return refuse(413, tooBig);
  if (isBusy()) return refuse(503, BUSY);

  usedPasses.set(key, read.exp);
  makeRoom();
  receiving++;
  let audio;
  try {
    audio = await readBody(req, MAX_BYTES);
  } finally {
    receiving--;
  }
  if (!audio) {
    usedPasses.delete(key); // it didn't arrive, so the pass can be tried again
    return text(413, tooBig);
  }
  if (!audio.length) return text(400, "The file is empty.");
  const sha256 = createHash("sha256").update(audio).digest("hex");
  const v = `up:${sha256}`;
  const known = findSong(v);
  if (!known) log(`Got ${fileName(req)} (${(audio.length / 1048576).toFixed(1)} MB).`);
  json({ id: (known ?? addJob(v, audio)).id, sha256 });
}

/** The uploaded file's name, safe to print. */
function fileName(req) {
  let name = String(req.headers["x-file-name"] ?? "");
  try {
    name = decodeURIComponent(name);
  } catch {}
  return name.replace(/[^\p{L}\p{N}\p{P} ]/gu, "").slice(0, 100) || "a file";
}

async function handle(req, res) {
  const headers = { ...CORS };
  const text = (status, message) => void res.writeHead(status, { ...headers, "content-type": "text/plain; charset=utf-8" }).end(message);
  const json = (value, status = 200) => void res.writeHead(status, { ...headers, "content-type": "application/json" }).end(JSON.stringify(value));

  const origin = req.headers.origin;
  if (origin !== undefined && origin !== config.origin) {
    delete headers["access-control-allow-origin"];
    req.resume();
    return text(403, "Only the bass app's own site can use this helper.");
  }
  if (req.method === "OPTIONS") return void res.writeHead(204, headers).end();
  const where = (req.url ?? "/").split("?")[0];
  const route = `${req.method} ${where}`;
  if (route === "GET /") return text(200, "ok");
  if (route === "POST /uploads") return takeUpload(req, text, json);

  if (route === "POST /jobs") {
    const read = readPass(await readTicket(req), VIDEO, UPLOADED);
    if (read.error) return text(403, read.error);
    const known = findSong(read.v);
    if (known) return json({ id: known.id });
    if (UPLOADED.test(read.v)) return text(404, "That song is no longer in the helper's memory. Choose its file again.");
    if (isBusy()) return text(503, BUSY);
    return json({ id: addJob(read.v).id });
  }

  if (route === "POST /video-info") {
    const read = readPass(await readTicket(req), VIDEO);
    if (read.error) return text(403, read.error);
    const facts = await videoInfo(read.v);
    return facts ? json(facts) : text(502, "YouTube didn't say what this video is. Type the title and artist instead.");
  }

  const [, id, name] = /^\/jobs\/([\w-]+)(?:\/([\w.-]+))?$/.exec(where) ?? [];
  if (!id || (req.method !== "GET" && req.method !== "DELETE")) return text(404, "Not found.");
  const job = jobs.get(id);
  if (!job) return text(404, "That song is no longer in the helper's memory.");
  if (req.method === "DELETE") {
    if (name) return text(404, "Not found.");
    cancel(job);
    return void res.writeHead(204, headers).end();
  }
  if (job.state === "failed") return text(502, job.error);
  if (job.state !== "ready") return name ? text(404, "This song isn't ready yet.") : json({ stage: job.stage, percent: job.percent }, 202);
  if (!name) return json({ version: 1, duration: job.info.duration, device: job.info.device, model: job.info.model, files: job.info.files });
  const file = job.files.get(name);
  if (!file) return text(404, "No such file.");
  res.writeHead(200, { ...headers, "content-type": TYPES[path.extname(name)] ?? "application/octet-stream", "content-length": file.length }).end(file);
}

const server = createServer((req, res) => {
  handle(req, res).catch((e) => {
    log("A request failed:", e);
    if (res.headersSent) res.destroy();
    else res.writeHead(500, CORS).end("Something went wrong in the helper.");
  });
});
// A 60 MB upload over a slow connection takes longer than Node's usual five minutes.
server.requestTimeout = 20 * 60_000;
server.on("error", (e) => {
  log(e.code === "EADDRINUSE" ? `The helper is already running (port ${port} is in use).` : `Can't start: ${e.message}`);
  process.exit(1);
});

// ---- Telling the site where we are ----

let publicUrl = config.publicUrl ? String(config.publicUrl).replace(/\/+$/, "") : null;

async function hello() {
  if (!publicUrl) return;
  try {
    const res = await fetch(`${site}/api/helper/hello`, {
      method: "POST",
      headers: { authorization: `Bearer ${config.token}`, "content-type": "application/json" },
      body: JSON.stringify({ url: publicUrl, version: VERSION }),
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 401) log("The site rejected the helper password. Check that HELPER_TOKEN on the site matches config.json.");
    else if (!res.ok) log("The site didn't take the helper's address:", res.status);
  } catch (e) {
    log("Can't reach the site, will try again…", e?.cause?.code ?? e?.name ?? "");
  }
}

// A quick tunnel gets a new random address each time it starts; restart it if it stops.
function tunnel() {
  const child = start(cloudflared, ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${port}`], { stdio: ["ignore", "pipe", "pipe"] });
  let ended = false;
  const watch = (d) => {
    // Error messages mention api.trycloudflare.com, which isn't our address.
    const found = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/.exec(String(d));
    if (found && found[0] !== publicUrl) {
      publicUrl = found[0];
      log(`Reachable at ${publicUrl}`);
      void hello();
    }
  };
  const again = (why) => {
    if (ended || closing) return;
    ended = true;
    log(`${why} Trying again in 5 seconds…`);
    publicUrl = null;
    setTimeout(tunnel, 5000);
  };
  child.stdout.on("data", watch);
  child.stderr.on("data", watch);
  child.on("error", () => again("cloudflared isn't installed next to the helper. Run the helper setup again."));
  child.on("close", (code) => again(`The tunnel stopped (${code}).`));
}

let closing = false;
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => {
    closing = true;
    for (const child of children) child.kill();
    process.exit(0);
  });
}

server.listen(port, "127.0.0.1", () => {
  log(`Bass app helper started (version ${VERSION}) for ${site}`);
  if (publicUrl) void hello();
  else tunnel();
  setInterval(hello, 60_000);
});
