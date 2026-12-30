import type { Song, SongInput, SongSource, SongSummary } from "../lib/types";

type Row = Record<string, string | number>;

function toSummary(r: Row): SongSummary {
  return {
    id: r.id as string,
    title: r.title as string,
    artist: r.artist as string,
    source: JSON.parse(r.source as string),
    artworkUrl: r.artwork_url as string,
    spotifyUrl: r.spotify_url as string,
    originalKey: r.original_key as string,
    bpm: r.bpm as number,
    duration: r.duration as number,
    updatedAt: r.updated_at as string,
  };
}

function toSong(r: Row): Song {
  return {
    ...toSummary(r),
    beatsPerBar: r.beats_per_bar as number,
    chart: r.chart as string,
    timings: JSON.parse(r.timings as string),
    patterns: JSON.parse(r.patterns as string),
    bassNotes: JSON.parse(r.bass_notes as string),
    strings: r.strings as 4 | 5,
    notes: r.notes as string,
    createdAt: r.created_at as string,
  };
}

/** Values in the order the insert and update statements below name them. */
const values = (s: SongInput) => [
  s.title, s.artist, JSON.stringify(s.source), s.artworkUrl, s.spotifyUrl, s.originalKey, s.bpm, s.beatsPerBar,
  s.chart, JSON.stringify(s.timings), JSON.stringify(s.patterns), JSON.stringify(s.bassNotes), s.strings, s.notes, s.duration,
];

export async function listSongs(db: D1Database): Promise<SongSummary[]> {
  const { results } = await db
    .prepare(
      `select id, title, artist, source, artwork_url, spotify_url, original_key, bpm, duration, updated_at
       from songs order by title collate nocase`,
    )
    .all<Row>();
  return results.map(toSummary);
}

export async function getSong(db: D1Database, id: string): Promise<Song | null> {
  const row = await db.prepare("select * from songs where id = ?").bind(id).first<Row>();
  return row && toSong(row);
}

export async function createSong(db: D1Database, s: SongInput): Promise<Song> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await db
    .prepare(
      `insert into songs (title, artist, source, artwork_url, spotify_url, original_key, bpm, beats_per_bar,
         chart, timings, patterns, bass_notes, strings, notes, duration, id, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(...values(s), id, now, now)
    .run();
  return { ...s, id, createdAt: now, updatedAt: now };
}

export async function updateSong(db: D1Database, id: string, s: SongInput): Promise<Song | null> {
  const now = new Date().toISOString();
  const row = await db
    .prepare(
      `update songs set title = ?, artist = ?, source = ?, artwork_url = ?, spotify_url = ?, original_key = ?, bpm = ?, beats_per_bar = ?,
         chart = ?, timings = ?, patterns = ?, bass_notes = ?, strings = ?, notes = ?, duration = ?, updated_at = ?
       where id = ? returning created_at`,
    )
    .bind(...values(s), now, id)
    .first<Row>();
  return row && { ...s, id, createdAt: row.created_at as string, updatedAt: now };
}

export async function deleteSong(db: D1Database, id: string): Promise<boolean> {
  const row = await db.prepare("delete from songs where id = ? returning id").bind(id).first();
  return row !== null;
}

/** What tells one recording from another: the video, or the uploaded file's fingerprint. */
export const sourceId = (s: SongSource) => (s.kind === "youtube" ? s.videoId : s.sha256);

export async function songSource(db: D1Database, id: string): Promise<SongSource | null> {
  const row = await db.prepare("select source from songs where id = ?").bind(id).first<Row>();
  return row && (JSON.parse(row.source as string) as SongSource);
}

/** True when a song, other than `except`, is made from this recording. */
export async function sourceInUse(db: D1Database, source: SongSource, except = ""): Promise<boolean> {
  const row = await db
    .prepare("select 1 from songs where id != ? and coalesce(json_extract(source, '$.videoId'), json_extract(source, '$.sha256')) = ? limit 1")
    .bind(except, sourceId(source))
    .first();
  return row !== null;
}

/** Storage operations by Cloudflare's price classes: A writes and lists, B reads. */
export interface StorageUse {
  classA: number;
  classB: number;
}

/** Today, or a day before it, in UTC as Cloudflare bills. */
const day = (ago = 0) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);

/** Counts operations about to be made. False, with nothing counted, when they would take the last 31 days past the limits. One statement, so requests at the same moment can't slip through. */
export async function countStorageUse(db: D1Database, add: StorageUse, limits: StorageUse): Promise<boolean> {
  const row = await db
    .prepare(
      `insert into storage_days (day, class_a, class_b) select ?1, ?2, ?3
       where (select coalesce(sum(class_a), 0) from storage_days where day >= ?6) + ?2 <= ?4
         and (select coalesce(sum(class_b), 0) from storage_days where day >= ?6) + ?3 <= ?5
       on conflict (day) do update set class_a = class_a + ?2, class_b = class_b + ?3 returning day`,
    )
    .bind(day(), add.classA, add.classB, limits.classA, limits.classB, day(31))
    .first();
  return row !== null;
}

/** What was counted over the last 31 days. */
export async function getStorageUse(db: D1Database): Promise<StorageUse> {
  const row = await db.prepare("select sum(class_a) as a, sum(class_b) as b from storage_days where day >= ?").bind(day(31)).first<Row>();
  return { classA: (row?.a as number) ?? 0, classB: (row?.b as number) ?? 0 };
}

/** The bass track's size in each saved file, by file name, with the etag of the file it was read from. */
export async function getBassSizes(db: D1Database): Promise<Map<string, { etag: string; bytes: number }>> {
  const { results } = await db.prepare("select key, etag, bytes from bass_sizes").all<{ key: string; etag: string; bytes: number }>();
  return new Map(results.map((r) => [r.key, r]));
}

export const keepBassSize = (db: D1Database, key: string, etag: string, bytes: number) =>
  db.prepare("insert into bass_sizes (key, etag, bytes) values (?1, ?2, ?3) on conflict (key) do update set etag = ?2, bytes = ?3").bind(key, etag, bytes).run();

export const forgetBassSize = (db: D1Database, key: string) => db.prepare("delete from bass_sizes where key = ?").bind(key).run();

export interface HelperStatus {
  url: string;
  version: number;
  seenAt: Date;
}

export async function getHelperStatus(db: D1Database): Promise<HelperStatus | null> {
  const row = await db.prepare("select url, version, seen_at from helper_status where id = 1").first<Row>();
  return row && { url: row.url as string, version: row.version as number, seenAt: new Date(row.seen_at as number) };
}

export async function setHelperStatus(db: D1Database, url: string, version: number): Promise<void> {
  await db
    .prepare(
      `insert into helper_status (id, url, version, seen_at) values (1, ?, ?, ?)
       on conflict (id) do update set url = excluded.url, version = excluded.version, seen_at = excluded.seen_at`,
    )
    .bind(url, version, Date.now())
    .run();
}

const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;

/** Notes a sign-in try. False when this address has already used up its tries; that try isn't added. */
export async function recordLoginAttempt(db: D1Database, address: string): Promise<boolean> {
  const now = Date.now();
  const [, added] = await db.batch([
    db.prepare("delete from login_attempts where at <= ?").bind(now - ATTEMPT_WINDOW_MS),
    db
      .prepare(
        `insert into login_attempts (address, at) select ?1, ?2
         where (select count(*) from login_attempts where address = ?1) < ?3 returning at`,
      )
      .bind(address, now, MAX_ATTEMPTS),
  ]);
  return added.results.length > 0;
}

export async function clearLoginAttempts(db: D1Database, address: string): Promise<void> {
  await db.prepare("delete from login_attempts where address = ?").bind(address).run();
}
