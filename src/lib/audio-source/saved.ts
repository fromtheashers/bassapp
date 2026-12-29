// The song's sound, saved in the site's private storage so it plays without the home
// computer. Both tracks travel as one file, so they always come from the same
// separation: 4 bytes with the bass track's length, the bass, then the rest.
import type { SongSource } from "../types";
import { readBytes } from "./read";

export interface Tracks {
  bass: ArrayBuffer;
  backing: ArrayBuffer;
}

/** The tracks are copied, so the player may use up the originals. */
export function pack({ bass, backing }: Tracks): Blob {
  const head = new DataView(new ArrayBuffer(4));
  head.setUint32(0, bass.byteLength);
  return new Blob([head.buffer, bass, backing]);
}

export function unpack(file: ArrayBuffer): Tracks {
  const end = file.byteLength > 4 ? 4 + new DataView(file).getUint32(0) : 0;
  if (end <= 4 || end >= file.byteLength) throw new Error("The saved sound is damaged.");
  return { bass: file.slice(4, end), backing: file.slice(end) };
}

const path = (songId: string) => `/api/songs/${encodeURIComponent(songId)}/sound`;

/** The saved tracks, or null when this song has none that can be used, so it is worth saving again. */
export async function loadSaved(songId: string, opts: { signal?: AbortSignal; onBytes?: (loaded: number, total: number) => void } = {}): Promise<Tracks | null> {
  const res = await fetch(path(songId), { signal: opts.signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`The saved sound didn't come: ${res.status}`);
  const file = await readBytes(res, Number(res.headers.get("content-length")) || 0, opts.onBytes);
  try {
    return unpack(file);
  } catch {
    return null;
  }
}

export type Save = { state: "saving"; percent: number } | { state: "saved" } | { state: "failed"; message: string };

// Kept outside the pages: a save carries on while the person moves around the app.
let saves: ReadonlyMap<string, Save> = new Map();
const listeners = new Set<() => void>();
const set = (songId: string, save: Save) => {
  saves = new Map(saves).set(songId, save);
  for (const fn of listeners) fn();
};
export const getSaves = () => saves;
export const onSaves = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

const TRIES = 3;
const PAUSE_MS = 5000;

/** Resolves with the status and the site's own words, or status 0 when the connection drops. */
const send = (songId: string, source: SongSource, file: Blob) =>
  new Promise<{ status: number; error?: string }>((resolve) => {
    const x = new XMLHttpRequest();
    x.open("PUT", path(songId));
    x.setRequestHeader("content-type", "application/octet-stream");
    x.setRequestHeader("x-recording", source.kind === "youtube" ? source.videoId : source.sha256);
    x.upload.onprogress = (e) => e.lengthComputable && set(songId, { state: "saving", percent: Math.round((100 * e.loaded) / e.total) });
    x.onload = () => {
      let error: string | undefined;
      try {
        error = (JSON.parse(x.responseText) as { error?: string }).error;
      } catch {
        // Cloudflare's own error pages aren't JSON.
      }
      resolve({ status: x.status, error });
    };
    x.onerror = () => resolve({ status: 0 });
    x.send(file);
  });

/** Saves a song's sound in the background. A failure is noted; the next time the song is opened tries again. */
export async function saveSound(songId: string, source: SongSource, file: Blob): Promise<void> {
  if (saves.get(songId)?.state === "saving") return;
  for (let attempt = 1; ; attempt++) {
    set(songId, { state: "saving", percent: 0 });
    const { status, error } = await send(songId, source, file);
    if (status === 200) return set(songId, { state: "saved" });
    const passing = status === 0 || status === 500 || (status > 500 && status !== 507);
    if (!passing || attempt >= TRIES) return set(songId, { state: "failed", message: error ?? "The connection dropped. Open the song to try again." });
    await new Promise((r) => setTimeout(r, PAUSE_MS * attempt));
  }
}
