// The browser's side of the home helper. The site signs a short pass, the browser
// takes it to the helper, and the audio comes straight back here. It is held in
// memory only and never stored.
import type { SongSource } from "../types";
import { explain } from "../ytErrors";

export type Stage = "waiting" | "fetching" | "separating" | "listening";

export interface PreparedSong {
  duration: number;
  device: string;
  model: string;
  file(name: string, opts?: { signal?: AbortSignal; onBytes?: (loaded: number, total: number) => void }): Promise<ArrayBuffer>;
}

export class SourceError extends Error {
  constructor(message: string, readonly code: "offline" | "gone" | "busy" | "failed") {
    super(message);
  }
}

interface Options {
  signal?: AbortSignal;
  onProgress?: (p: { stage: Stage; percent: number }) => void;
}

const POLL_MS = 2000;
/** Tunnels drop for a few seconds now and then, so one failed request means little. */
const TRIES = 4;
const LIMIT_MS = 30 * 60_000;

const OFFLINE = "Couldn't reach your home computer. Check it is on, awake and online, then try again.";
const GONE = "The helper no longer has this song's file. Choose the file again.";
const BUSY = "Your home computer is busy with other songs. Try again in a few minutes.";

const pause = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const stop = () => {
      clearTimeout(timer);
      reject(signal!.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal?.addEventListener("abort", stop, { once: true });
  });

async function site<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch (e) {
    if (init?.signal?.aborted) throw e;
    throw new SourceError("Couldn't reach the site. Check your connection, then try again.", "offline");
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) throw new SourceError(data?.error ?? "The site couldn't reach your home computer. Try again.", res.status === 503 ? "offline" : "failed");
  return data;
}

export const helperStatus = () => site<{ online: boolean; seenAt: string | null }>("/api/helper");

const getPass = (kind: "youtube" | "upload" | "uploaded", id?: string, signal?: AbortSignal) =>
  site<{ url: string; ticket: string }>("/api/passes", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ kind, id }),
    signal,
  });

/** A request to the helper, tried again when the connection drops. */
async function reach(url: string, init: RequestInit = {}, signal?: AbortSignal): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetch(url, { ...init, signal, cache: "no-store" });
    } catch (e) {
      if (signal?.aborted) throw e;
      if (attempt >= TRIES) throw new SourceError(OFFLINE, "offline");
      await pause(POLL_MS, signal);
    }
  }
}

/** The helper's reason in words for the screen. yt-dlp's raw output is translated. */
const reason = (text: string) =>
  /(^|\n)ERROR|pass expired|bad pass/i.test(text) ? explain(text) : text.trim() || "The helper couldn't prepare this song. Try again.";

async function refusal(res: Response, uploaded: boolean): Promise<SourceError> {
  if (res.status === 404 && uploaded) return new SourceError(GONE, "gone");
  if (res.status === 503) return new SourceError(BUSY, "busy");
  if (res.status === 404) return new SourceError("The helper restarted while preparing the song. Try again.", "failed");
  return new SourceError(reason(await res.text().catch(() => "")), "failed");
}

const cancelJob = (url: string, id: string) => void fetch(`${url}/jobs/${id}`, { method: "DELETE" }).catch(() => {});

/** Starts (or finds) the song's job and returns where it is. */
async function startJob(source: SongSource, signal?: AbortSignal): Promise<{ url: string; id: string }> {
  const uploaded = source.kind === "upload";
  const { url, ticket } = uploaded ? await getPass("uploaded", source.sha256, signal) : await getPass("youtube", source.videoId, signal);
  signal?.throwIfAborted();
  // Not abortable: the helper's answer is needed to cancel what it started. text/plain avoids a preflight.
  const res = await reach(`${url}/jobs`, { method: "POST", body: JSON.stringify({ ticket }), headers: { "content-type": "text/plain" } });
  if (!res.ok) throw await refusal(res, uploaded);
  const { id } = (await res.json()) as { id: string };
  if (signal?.aborted) {
    cancelJob(url, id);
    signal.throwIfAborted();
  }
  return { url, id };
}

interface Ready {
  url: string;
  id: string;
  duration: number;
  device: string;
  model: string;
  files: { name: string; bytes: number }[];
}

/** Waits for a job to finish. Cancels it on the helper if the person gives up first. */
async function waitFor({ url, id }: { url: string; id: string }, uploaded: boolean, opts: Options): Promise<Ready> {
  const { signal, onProgress } = opts;
  let finished = false;
  try {
    const until = Date.now() + LIMIT_MS;
    for (;;) {
      const res = await reach(`${url}/jobs/${id}`, {}, signal);
      if (res.status === 200) {
        finished = true;
        return { url, id, ...((await res.json()) as Omit<Ready, "url" | "id">) };
      }
      if (res.status !== 202) {
        finished = true;
        throw await refusal(res, uploaded);
      }
      onProgress?.((await res.json()) as { stage: Stage; percent: number });
      if (Date.now() > until) throw new SourceError("Your home computer took too long. Check it is awake, then try again.", "failed");
      await pause(POLL_MS, signal);
    }
  } catch (e) {
    if (!finished) cancelJob(url, id);
    throw e;
  }
}

async function prepare(source: SongSource, opts: Options): Promise<Ready> {
  return waitFor(await startJob(source, opts.signal), source.kind === "upload", opts);
}

async function read(res: Response, total: number, onBytes?: (loaded: number, total: number) => void): Promise<ArrayBuffer> {
  if (!res.body) return res.arrayBuffer();
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onBytes?.(loaded, Math.max(total, loaded));
  }
  const out = new Uint8Array(loaded);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out.buffer;
}

function prepared(source: SongSource, first: Ready, opts: Options): PreparedSong {
  let ready = first;
  return {
    duration: first.duration,
    device: first.device,
    model: first.model,
    async file(name, { signal, onBytes } = {}) {
      let again = false;
      for (let attempt = 1; ; attempt++) {
        const res = await reach(`${ready.url}/jobs/${ready.id}/${encodeURIComponent(name)}`, {}, signal);
        // The helper keeps 3 songs. If this one has been dropped, a YouTube song can be made again.
        if (res.status === 404 && source.kind === "youtube" && !again) {
          again = true;
          ready = await prepare(source, { signal, onProgress: opts.onProgress });
          continue;
        }
        if (!res.ok) throw await refusal(res, source.kind === "upload");
        try {
          return await read(res, ready.files.find((f) => f.name === name)?.bytes ?? 0, onBytes);
        } catch (e) {
          if (signal?.aborted) throw e;
          if (attempt >= TRIES) throw new SourceError(OFFLINE, "offline");
          await pause(POLL_MS, signal);
        }
      }
    },
  };
}

/** Has the helper prepare a song, or finds it already prepared. "gone" means an uploaded file must be chosen again. */
export async function prepareSong(source: SongSource, opts: Options = {}): Promise<PreparedSong> {
  return prepared(source, await prepare(source, opts), opts);
}

interface Sent {
  status: number;
  body: string;
}

/** Sends the file, reporting how far it has got where the browser can tell (XMLHttpRequest). */
function send(url: string, headers: Record<string, string>, file: File, opts: Options): Promise<Sent> {
  if (typeof XMLHttpRequest === "undefined")
    return fetch(url, { method: "POST", headers, body: file, signal: opts.signal }).then(async (r) => ({ status: r.status, body: await r.text() }));
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    const stop = () => x.abort();
    x.open("POST", url);
    for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
    x.upload.onprogress = (e) => e.lengthComputable && opts.onProgress?.({ stage: "fetching", percent: Math.round((100 * e.loaded) / e.total) });
    x.onload = () => resolve({ status: x.status, body: x.responseText });
    x.onerror = () => reject(new Error("network"));
    x.onabort = () => reject(opts.signal!.reason);
    x.onloadend = () => opts.signal?.removeEventListener("abort", stop);
    opts.signal?.addEventListener("abort", stop, { once: true });
    x.send(file);
  });
}

export async function uploadSong(file: File, opts: Options = {}): Promise<{ prepared: PreparedSong; sha256: string }> {
  const { signal } = opts;
  if (file.size > 60 * 1024 * 1024) throw new SourceError("That file is larger than 60 MB. Use a smaller file, such as an MP3.", "failed");
  const { url, ticket } = await getPass("upload", undefined, signal);
  signal?.throwIfAborted();
  opts.onProgress?.({ stage: "fetching", percent: 0 });
  let res: Sent;
  try {
    res = await send(`${url}/uploads`, { "x-pass": ticket, "x-file-name": encodeURIComponent(file.name), "content-type": "application/octet-stream" }, file, opts);
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new SourceError(OFFLINE, "offline");
  }
  if (res.status !== 200) throw res.status === 503 ? new SourceError(BUSY, "busy") : new SourceError(reason(res.body), "failed");
  const { id, sha256 } = JSON.parse(res.body) as { id: string; sha256: string };
  if (signal?.aborted) {
    cancelJob(url, id);
    signal.throwIfAborted();
  }
  const source: SongSource = { kind: "upload", sha256, fileName: file.name };
  return { prepared: prepared(source, await waitFor({ url, id }, true, opts), opts), sha256 };
}
