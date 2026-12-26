// Runs the real helper.mjs with stand-ins for yt-dlp, Python and cloudflared.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, watch, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const helperDir = path.dirname(testDir);
const TOKEN = "test-token-0123456789abcdef";
const FILES = ["bass.flac", "backing.flac", "harmony.wav", "drums.wav", "bass-notes.json"];

const root = mkdtempSync(path.join(os.tmpdir(), "bassapp-test-"));
const home = path.join(root, "home"); // the installed helper, also its working folder
const temp = path.join(root, "temp");
const stubLog = path.join(root, "yt-dlp.log");
const hellos = [];
let base, child, siteServer, site;
let output = "";

const now = () => Math.floor(Date.now() / 1000);
const encode = (payload) => Buffer.from(JSON.stringify(payload)).toString("base64url");
const sign = (body, key = TOKEN) => `${body}.${createHmac("sha256", key).update(body).digest("base64url")}`;
let nonce = 0;
/** A pass as the site makes it. The extra field keeps two passes made in one second apart. */
const pass = (v, exp = now() + 120) => sign(encode({ v, exp, n: nonce++ }));
const sha = (s) => createHash("sha256").update(s).digest("hex");

const post = (where, ticket) => fetch(base + where, { method: "POST", body: JSON.stringify({ ticket }) });
const upload = (body, headers = {}) => fetch(`${base}/uploads`, { method: "POST", body, headers: { "x-pass": pass("upload"), ...headers } });
const job = (id) => fetch(`${base}/jobs/${id}`);
const startJob = async (v) => {
  const res = await post("/jobs", pass(v));
  assert.equal(res.status, 200, `${v}: ${res.status}`);
  return (await res.json()).id;
};
async function until(id, done = (r) => r.status !== 202) {
  for (let i = 0; i < 400; i++) {
    const res = await job(id);
    if (done(res)) return res;
    await res.arrayBuffer();
    await sleep(15);
  }
  throw new Error("The job took too long.");
}
const ytCalls = () => (existsSync(stubLog) ? readFileSync(stubLog, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

async function run(dir, config) {
  mkdirSync(dir, { recursive: true });
  copyFileSync(path.join(helperDir, "helper.mjs"), path.join(dir, "helper.mjs"));
  for (const f of ["yt-dlp", "python", "cloudflared"]) {
    copyFileSync(path.join(testDir, "stubs", f), path.join(dir, f));
    chmodSync(path.join(dir, f), 0o755);
  }
  // With the byte-order mark Windows PowerShell adds.
  writeFileSync(path.join(dir, "config.json"), "\uFEFF" + JSON.stringify({ site: `${site}/`, token: TOKEN, python: path.join(dir, "python"), ...config }));
  const p = spawn(process.execPath, ["--import", path.join(testDir, "stubs", "fetch.mjs"), "helper.mjs"], {
    cwd: dir,
    env: { ...process.env, TMPDIR: temp, TEMP: temp, TMP: temp, STUB_LOG: stubLog },
  });
  p.stdout.on("data", (d) => (output += d));
  p.stderr.on("data", (d) => (output += d));
  return p;
}

const freePort = () =>
  new Promise((resolve) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

before(async () => {
  mkdirSync(temp);
  siteServer = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      hellos.push({ route: `${req.method} ${req.url}`, auth: req.headers.authorization, body: JSON.parse(body) });
      res.end("{}");
    });
  });
  await new Promise((r) => siteServer.listen(0, "127.0.0.1", r));
  site = `http://127.0.0.1:${siteServer.address().port}`;
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  child = await run(home, { port, publicUrl: "https://helper.example/" });
  for (let i = 0; i < 200; i++) {
    if (await fetch(base).then((r) => r.ok, () => false)) return;
    await sleep(25);
  }
  throw new Error(`The helper didn't start: ${output}`);
});

after(() => {
  child?.kill();
  siteServer?.close();
  rmSync(root, { recursive: true, force: true });
});

test("answers ok and tells the site its address", async () => {
  assert.equal(await (await fetch(base)).text(), "ok");
  for (let i = 0; i < 100 && !hellos.length; i++) await sleep(20);
  assert.deepEqual(hellos[0], { route: "POST /api/helper/hello", auth: `Bearer ${TOKEN}`, body: { url: "https://helper.example", version: 1 } });
});

test("finds its quick tunnel address, not the tunnel service's own", async () => {
  const p = await run(path.join(root, "tunnel"), { port: await freePort() });
  try {
    for (let i = 0; i < 200 && !hellos.some((h) => h.body.url.includes("trycloudflare")); i++) await sleep(20);
    assert.deepEqual(hellos.map((h) => h.body.url).filter((u) => u.includes("trycloudflare")), ["https://made-up-words.trycloudflare.com"]);
  } finally {
    p.kill();
  }
});

test("refuses to start without a proper password", async () => {
  for (const token of [undefined, "", "short"]) {
    const p = await run(path.join(root, "nopass"), { port: await freePort(), token });
    assert.equal(await new Promise((r) => p.on("close", r)), 1);
  }
});

test("prepares a YouTube song and hands over every file, more than once", async () => {
  const id = await startJob("dQw4w9WgXcQ");
  const seen = await (await job(id)).json();
  assert.ok(["waiting", "fetching", "separating"].includes(seen.stage) && typeof seen.percent === "number", JSON.stringify(seen));
  assert.equal(await startJob("dQw4w9WgXcQ"), id, "asking twice gives the same job");
  const res = await until(id);
  assert.equal(res.status, 200);
  const info = await res.json();
  assert.deepEqual([info.version, info.duration, info.device, info.model], [1, 12.5, "cpu", "htdemucs"]);
  assert.deepEqual(info.files.map((f) => f.name), FILES);
  for (const { name, bytes } of [...info.files, ...info.files]) {
    const file = await fetch(`${base}/jobs/${id}/${name}`);
    const data = Buffer.from(await file.arrayBuffer());
    assert.equal(data.length, bytes);
    assert.equal(data.toString(), `${name}\nSECRET-AUDIO dQw4w9WgXcQ`);
  }
  assert.equal((await fetch(`${base}/jobs/${id}/bass.flac`)).headers.get("content-type"), "audio/flac");
  assert.equal((await fetch(`${base}/jobs/${id}/other.wav`)).status, 404);
  assert.equal(await startJob("dQw4w9WgXcQ"), id, "still the same job once ready");
  assert.equal(ytCalls().length, 1, "downloaded once");
});

test("reports the stage and percent while working", async () => {
  const { id } = await (await upload("SLOW song")).json();
  const res = await until(id, (r) => r.status === 202 && r.headers.get("content-type") === "application/json");
  assert.equal(res.status, 202);
  let last;
  for (let i = 0; i < 100 && last?.stage !== "separating"; i++) (last = await (await job(id)).json()), await sleep(20);
  for (let i = 0; i < 100 && last.percent !== 40; i++) (last = await (await job(id)).json()), await sleep(20);
  assert.deepEqual(last, { stage: "separating", percent: 40 });
  assert.equal((await fetch(`${base}/jobs/${id}/bass.flac`)).status, 404, "no files before it is ready");
  assert.equal((await fetch(`${base}/jobs/${id}`, { method: "DELETE" })).status, 204);
  assert.equal((await job(id)).status, 404);
});

test("cancelling frees the queue, for working and waiting songs", async () => {
  const slow = await startJob("slowslow001");
  const waiting = await startJob("waiting0001");
  assert.deepEqual(await (await job(waiting)).json(), { stage: "waiting", percent: 0 });
  const before = ytCalls().length;
  await fetch(`${base}/jobs/${waiting}`, { method: "DELETE" });
  await fetch(`${base}/jobs/${slow}`, { method: "DELETE" });
  const next = await startJob("nextnext001");
  assert.equal((await until(next)).status, 200);
  assert.ok(!ytCalls().slice(before).some((a) => a.at(-1).includes("waiting0001")), "a cancelled waiting song is never fetched");
});

test("takes an uploaded song, and finds it again by its fingerprint", async () => {
  const res = await upload("SECRET-AUDIO upload one", { "x-file-name": encodeURIComponent("Chanson d'été.mp3") });
  assert.equal(res.status, 200);
  const { id, sha256 } = await res.json();
  assert.equal(sha256, sha("SECRET-AUDIO upload one"));
  assert.equal((await until(id)).status, 200);
  assert.equal(await (await fetch(`${base}/jobs/${id}/bass.flac`)).text(), "bass.flac\nSECRET-AUDIO upload one");
  assert.equal(await startJob(`up:${sha256}`), id);
  assert.equal((await (await upload("SECRET-AUDIO upload one")).json()).id, id, "the same file again is the same song");
  const gone = await post("/jobs", pass(`up:${"0".repeat(64)}`));
  assert.equal(gone.status, 404);
  assert.match(await gone.text(), /Choose its file again/);
});

test("refuses missing, expired, forged and misused passes", async () => {
  const id = "AAAAAAAAAAA";
  const [body, sig] = pass(id).split(".");
  const bad = {
    missing: undefined,
    empty: "",
    "not text": { v: id },
    "no signature": body,
    expired: pass(id, now() - 1),
    "no expiry": sign(encode({ v: id })),
    "expiry as text": sign(encode({ v: id, exp: "9999999999" })),
    "other password": sign(body, "another-token-0123456789"),
    "changed video": `${encode({ v: "BBBBBBBBBBB", exp: now() + 120 })}.${sig}`,
    "extra part": `${body}.${sig}.x`,
    "same length, not ASCII": `${body}.${"é".repeat(sig.length)}`,
    "not JSON": sign("bm90anNvbg"),
  };
  const calls = ytCalls().length;
  for (const [why, ticket] of Object.entries(bad)) {
    for (const where of ["/jobs", "/video-info"]) assert.equal((await post(where, ticket)).status, 403, `${where} ${why}`);
    if (typeof ticket === "string" && !why.includes("ASCII")) assert.equal((await upload("x", { "x-pass": ticket })).status, 403, `/uploads ${why}`);
  }
  assert.equal((await fetch(`${base}/uploads`, { method: "POST", body: "x" })).status, 403, "no pass header");
  assert.equal((await fetch(`${base}/jobs`, { method: "POST", body: "not json" })).status, 403);
  assert.equal((await fetch(`${base}/jobs`, { method: "POST", body: "x".repeat(50_000) })).status, 403);
  // Each kind of pass only opens its own door.
  assert.equal((await post("/jobs", pass("upload"))).status, 403);
  assert.equal((await upload("x", { "x-pass": pass(id) })).status, 403);
  assert.equal((await post("/video-info", pass(`up:${"0".repeat(64)}`))).status, 403);
  assert.equal(ytCalls().length, calls, "yt-dlp was never started");
});

test("an upload pass works once", async () => {
  const once = { "x-pass": pass("upload") };
  assert.equal((await upload("SECRET-AUDIO once", once)).status, 200);
  assert.equal((await upload("SECRET-AUDIO twice", once)).status, 403);
});

test("only a plain video ID reaches yt-dlp, with the length limit and no shell", async () => {
  const calls = ytCalls().length;
  for (const v of ["short", "twelve-chars", "--exec=calc", "a b c d e f", "$(whoami)xx", "../../etc/x", "https://x.y", "dQw4w9WgXc\n", "dQw4w9WgXcQ\n", ["dQw4w9WgXcQ"], null, 12345678901]) {
    assert.equal((await post("/jobs", pass(v))).status, 403, JSON.stringify(v));
  }
  assert.equal(ytCalls().length, calls);
  await until(await startJob("-dashfirst1"));
  const args = ytCalls().at(-1);
  assert.equal(args.at(-1), "https://www.youtube.com/watch?v=-dashfirst1");
  assert.equal(args[args.indexOf("--match-filter") + 1], "duration < 900");
  assert.equal(args[args.indexOf("--output") + 1], "-");
  for (const a of ["--no-part", "--no-cache-dir", "--no-playlist", "--ignore-config"]) assert.ok(args.includes(a), a);
});

test("explains failed downloads and songs it can't read", async () => {
  const failed = async (id) => {
    const res = await until(id);
    assert.equal(res.status, 502);
    assert.match(res.headers.get("content-type"), /^text\/plain/);
    return res.text();
  };
  assert.match(await failed(await startJob("private0001")), /ERROR: \[youtube\] Private video/);
  assert.match(await failed(await startJob("toolong0001")), /does not pass filter.*15 minutes/);
  assert.match(await failed(await startJob("toobig00001")), /60 MB/);
  assert.match(await failed((await (await upload("BROKEN")).json()).id), /^This file isn't a song the helper can read/);
  const crash = await failed((await (await upload("CRASH")).json()).id);
  assert.match(crash, /couldn't prepare this song/);
  assert.doesNotMatch(crash, /secret|Traceback/);
  const again = await startJob("private0001");
  assert.equal((await until(again)).status, 502, "a failed song can be tried again");
});

test("refuses uploads over 60 MB, whether or not the size is announced", async () => {
  const big = Buffer.alloc(60 * 1024 * 1024 + 1);
  assert.equal((await upload(big)).status, 413);
  const stream = new ReadableStream({
    start(c) {
      for (let i = 0; i < 61; i++) c.enqueue(new Uint8Array(1024 * 1024));
      c.close();
    },
  });
  const res = await fetch(`${base}/uploads`, { method: "POST", body: stream, duplex: "half", headers: { "x-pass": pass("upload") } });
  assert.equal(res.status, 413);
  assert.match(await res.text(), /60 MB/);
  assert.equal((await upload("")).status, 400);
});

test("only the site's own pages may call it", async () => {
  const mine = await fetch(base, { headers: { origin: site } });
  assert.equal(mine.status, 200);
  assert.equal(mine.headers.get("access-control-allow-origin"), site);
  for (const origin of ["https://evil.example", "null", `${site}.evil.example`]) {
    for (const [where, method] of [["/", "GET"], ["/jobs", "POST"], ["/uploads", "POST"], ["/jobs", "OPTIONS"]]) {
      const res = await fetch(base + where, { method, headers: { origin, "x-pass": pass("upload") } });
      assert.equal(res.status, 403, `${method} ${where} from ${origin}`);
      assert.equal(res.headers.get("access-control-allow-origin"), null);
    }
  }
  const pre = await fetch(`${base}/uploads`, { method: "OPTIONS", headers: { origin: site, "access-control-request-method": "POST", "access-control-request-headers": "x-pass,x-file-name,content-type" } });
  assert.equal(pre.status, 204);
  for (const h of ["x-pass", "x-file-name", "content-type"]) assert.ok(pre.headers.get("access-control-allow-headers").includes(h));
  assert.match(pre.headers.get("access-control-allow-methods"), /DELETE/);
});

test("keeps the 3 most recent songs and drops the oldest first", async () => {
  const songs = ["song0000001", "song0000002", "song0000003", "song0000004", "song0000005"];
  const ids = [];
  for (const v of songs) {
    ids.push(await startJob(v));
    assert.equal((await until(ids.at(-1))).status, 200);
  }
  assert.deepEqual(await Promise.all(ids.map(async (id) => (await job(id)).status)), [404, 404, 200, 200, 200]);
  assert.equal((await fetch(`${base}/jobs/${ids[0]}/bass.flac`)).status, 404);
  const { id } = await (await upload("SECRET-AUDIO sixth")).json();
  await until(id);
  assert.deepEqual(await Promise.all([...ids.slice(2), id].map(async (i) => (await job(i)).status)), [404, 200, 200, 200]);
});

test("never prepares more than 3 songs at a time", async () => {
  const ids = [];
  for (const v of ["slowslow011", "slowslow012", "slowslow013"]) ids.push(await startJob(v));
  const res = await post("/jobs", pass("slowslow014"));
  assert.equal(res.status, 503);
  assert.match(await res.text(), /busy/);
  assert.equal((await upload("x")).status, 503);
  for (const id of ids.reverse()) await fetch(`${base}/jobs/${id}`, { method: "DELETE" });
});

test("reads a video's title, artist and length", async () => {
  const info = async (v) => (await post("/video-info", pass(v))).json();
  assert.deepEqual(await info("goodvideo01"), { title: "Artist - Song", channel: "Some Channel", description: 'Key: G {"} }; done', lengthSeconds: 245, music: { song: "Real Song", artist: "Real Artist" } });
  assert.deepEqual((await info("oldlayout01")).music, { song: "Old Song", artist: "Old Artist" });
  const page = await info("nooembed001");
  assert.deepEqual([page.title, page.channel], ["Page title", "Page author"]);
  assert.equal((await post("/video-info", pass("nothinghere"))).status, 502);
});

test("never writes audio to disk, for YouTube songs, uploads or cancelled jobs", async () => {
  const folders = [home, temp, helperDir];
  const touched = [];
  const watchers = folders.map((f) => watch(f, { recursive: true }, (_, name) => touched.push(path.join(f, String(name)))));
  await sleep(300);
  const probe = path.join(temp, "probe");
  writeFileSync(probe, "x");
  await until(await startJob("nodisk00001"));
  await until((await (await upload("SECRET-AUDIO nodisk upload")).json()).id);
  const slow = await startJob("slowslow021");
  await sleep(100);
  await fetch(`${base}/jobs/${slow}`, { method: "DELETE" });
  await sleep(300);
  for (const w of watchers) w.close();
  assert.ok(touched.includes(probe), "the watcher works");
  assert.deepEqual(touched.filter((f) => f !== probe && !f.includes(`${path.sep}.venv`) && !f.includes("__pycache__")), []);
  // And nothing left anywhere this computer keeps temporary files.
  const holdsAudio = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) return holdsAudio(f);
      return e.isFile() && statSync(f).size < 1e7 && readFileSync(f).includes("SECRET-AUDIO ") && f !== path.join(home, "yt-dlp") ? [f] : [];
    });
  assert.deepEqual(holdsAudio(root).filter((f) => !f.endsWith(`${path.sep}yt-dlp`)), []);
});

test("survives odd requests", async () => {
  for (const [method, where] of [["GET", "//"], ["GET", "/jobs/%zz"], ["PUT", "/jobs"], ["GET", "/jobs"], ["GET", "/jobs/nope"], ["DELETE", "/jobs/nope"], ["GET", "/config.json"], ["GET", "/jobs/x/../../config.json"]]) {
    assert.equal((await fetch(base + where, { method })).status, 404, `${method} ${where}`);
  }
  assert.equal(await (await fetch(base)).text(), "ok");
  assert.ok(!output.includes(TOKEN), "the password is never printed");
});
