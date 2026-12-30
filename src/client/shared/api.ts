import type { Song, SongInput, SongSummary } from "@/lib/types";

/** A failed request. `message` is the server's own plain wording, ready to show. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export interface Session {
  signedIn: boolean;
  /** False until the site has a passcode. */
  configured: boolean;
}

let signedOut = () => {};

/** Calls `fn` when the server says the visitor is no longer signed in. */
export function onSignedOut(fn: () => void) {
  signedOut = fn;
}

/** Sends a request to this site's API and returns its JSON. Throws ApiError. */
export async function api<T>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method,
      signal: init.signal,
      ...(init.body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(init.body) }),
    });
  } catch (e) {
    if (init.signal?.aborted) throw e;
    throw new ApiError("Couldn't reach the site. Check your connection.", 0);
  }
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) {
    if (res.status === 401 && path !== "/api/session") signedOut();
    throw new ApiError(data?.error ?? "That didn't work. Try again.", res.status);
  }
  return data as T;
}

const songPath = (id: string) => `/api/songs/${encodeURIComponent(id)}`;

export const getSession = () => api<Session>("/api/session");
export const signIn = (passcode: string) => api("/api/session", { method: "POST", body: { passcode } });
export const signOut = () => api("/api/session", { method: "DELETE" });

export const listSongs = (signal?: AbortSignal) => api<SongSummary[]>("/api/songs", { signal });

/** Saves on their way, by song. */
const saving = new Map<string, Promise<unknown>>();

/** Opens a song, once any save of it has landed. Otherwise a page opened straight after
 * a change would show the old song, and saving there would undo the change. */
export async function getSong(id: string, signal?: AbortSignal): Promise<Song> {
  while (saving.has(id)) {
    await saving.get(id)!.catch(() => {});
    await new Promise((r) => setTimeout(r)); // lets a save that was waiting behind it begin
  }
  return api<Song>(songPath(id), { signal });
}

export function updateSong(id: string, song: SongInput): Promise<Song> {
  const save = api<Song>(songPath(id), { method: "PUT", body: song });
  saving.set(id, save);
  const done = () => {
    if (saving.get(id) === save) saving.delete(id);
  };
  save.then(done, done);
  return save;
}

/** How full the sound storage is, and which songs play without the home computer. */
export interface Sounds {
  /** Bytes held now, and the last 31 days' storage operations. Bytes are null while saved sound is paused; bass, its part of the bytes, also when it couldn't be read. */
  used: { bytes: number | null; bass: number | null; classA: number; classB: number };
  /** Where the app stops, all inside Cloudflare's free allowance. */
  limits: { bytes: number; classA: number; classB: number };
  songIds: string[];
}
export const getSounds = (signal?: AbortSignal) => api<Sounds>("/api/sounds", { signal });

export const createSong = (song: SongInput) => api<Song>("/api/songs", { method: "POST", body: song });
export const deleteSong = (id: string) => api(songPath(id), { method: "DELETE" });
