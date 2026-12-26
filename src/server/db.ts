import type { Song, SongInput, SongSummary } from "../lib/types";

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
