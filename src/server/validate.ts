import { parseKey } from "../lib/music/chords";
import type { Stroke, StrumPattern } from "../lib/music/strum";
import type { BassNote, SongInput, SongSource } from "../lib/types";

/** Largest song the API accepts. A D1 row can hold 2 MB. */
export const MAX_SONG_BYTES = 1_000_000;
const MAX_NOTES = 5000;
const MAX_TIMINGS = 5000;
const MAX_SECONDS = 24 * 60 * 60;

/** A problem with what was sent, worded for the person who sent it. */
class Invalid extends Error {}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const int = (v: unknown, lo: number, hi: number, fallback: number) => {
  const n = typeof v === "number" ? Math.round(v) : Number.parseInt(String(v ?? ""), 10);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isIntIn = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const isTime = (v: unknown): v is number => isNumber(v) && v >= 0 && v <= MAX_SECONDS;
const ms = (n: number) => Math.round(n * 1000) / 1000;

/** Long text is refused rather than cut, so nobody loses the end of it. */
function longText(v: unknown, max: number, what: string): string {
  if (typeof v !== "string") return "";
  if (v.length > max) throw new Invalid(`${what} too long to save.`);
  return v;
}

function httpsLink(v: unknown, what: string): string {
  const s = str(v, 1000).trim();
  if (s && !(URL.canParse(s) && new URL(s).protocol === "https:")) throw new Invalid(`${what} needs to start with https://.`);
  return s;
}

const STROKES = new Set(["D", "U", "x", "-"]);

function lane(v: unknown, steps: number): number[] {
  const arr = Array.isArray(v) ? v : [];
  return Array.from({ length: steps }, (_, i) => {
    const n = Number(arr[i]);
    return Number.isFinite(n) ? Math.min(1, Math.max(0, Math.round(n * 100) / 100)) : 0;
  });
}

function pattern(v: unknown): StrumPattern | null {
  if (!v || typeof v !== "object") return null;
  const p = v as Record<string, unknown>;
  const g = (p.groove ?? {}) as Record<string, unknown>;
  const steps = int(g.steps, 2, 24, 8);
  const strokes = Array.isArray(p.strokes) ? p.strokes : [];
  const accents = Array.isArray(p.accents) ? p.accents : [];
  return {
    name: str(p.name, 60) || "Pattern",
    groove: { steps, kick: lane(g.kick, steps), snare: lane(g.snare, steps), hat: lane(g.hat, steps) },
    strokes: Array.from({ length: steps }, (_, i) => (STROKES.has(strokes[i] as string) ? (strokes[i] as Stroke) : "-")),
    accents: Array.from({ length: steps }, (_, i) => accents[i] === true),
    sparse: p.sparse === true || undefined,
  };
}

function patterns(v: unknown): Record<string, StrumPattern> {
  const out: Record<string, StrumPattern> = {};
  if (!v || typeof v !== "object") return out;
  for (const [k, raw] of Object.entries(v).slice(0, 30)) {
    const p = pattern(raw);
    if (p) out[k.slice(0, 40)] = p;
  }
  return out;
}

function source(v: unknown): SongSource {
  const s = (v ?? {}) as Record<string, unknown>;
  if (s.kind === "youtube" && typeof s.videoId === "string" && /^[\w-]{11}$/.test(s.videoId)) return { kind: "youtube", videoId: s.videoId };
  if (s.kind === "upload" && typeof s.sha256 === "string" && /^[0-9a-f]{64}$/.test(s.sha256))
    return { kind: "upload", sha256: s.sha256, fileName: str(s.fileName, 255) };
  throw new Invalid("Add a YouTube link or a song file first.");
}

function timings(v: unknown): (number | null)[] {
  const list = Array.isArray(v) ? v : [];
  if (list.length > MAX_TIMINGS) throw new Invalid(`A chart can have up to ${MAX_TIMINGS} chord changes.`);
  return list.map((t) => (isTime(t) ? ms(t) : null));
}

function bassNotes(v: unknown, strings: number): BassNote[] {
  const list = Array.isArray(v) ? v : [];
  if (list.length > MAX_NOTES) throw new Invalid(`A song can have up to ${MAX_NOTES} bass notes.`);
  return list.map((raw, i) => {
    const n = (raw ?? {}) as Record<string, unknown>;
    const placed = n.string !== undefined || n.fret !== undefined;
    if (
      typeof n.id !== "string" || !n.id || n.id.length > 40 ||
      !isTime(n.start) || !isTime(n.end) || n.end < n.start ||
      !isIntIn(n.midi, 0, 127) || !isNumber(n.confidence) ||
      (placed && !(isIntIn(n.string, 0, strings - 1) && isIntIn(n.fret, 0, 36)))
    )
      throw new Invalid(`Bass note ${i + 1} isn't valid, so the song wasn't saved.`);
    return {
      id: n.id,
      start: ms(n.start),
      end: ms(n.end),
      midi: n.midi,
      confidence: ms(Math.min(1, Math.max(0, n.confidence))),
      ...(placed ? { string: n.string as number, fret: n.fret as number } : {}),
      ...(n.edited === true ? { edited: true } : {}),
    };
  });
}

export function songInput(b: Record<string, unknown>): { ok: true; value: SongInput } | { ok: false; error: string } {
  try {
    const title = str(b.title, 200).trim();
    if (!title) throw new Invalid("Give the song a title.");
    const originalKey = str(b.originalKey, 4).trim();
    if (!parseKey(originalKey)) throw new Invalid(`"${originalKey}" isn't a key I know. Try something like G, Bb or F#m.`);
    const strings = b.strings ?? 4;
    if (strings !== 4 && strings !== 5) throw new Invalid("Pick a 4-string or 5-string bass.");
    return {
      ok: true,
      value: {
        title,
        artist: str(b.artist, 200).trim(),
        source: source(b.source),
        artworkUrl: httpsLink(b.artworkUrl, "The artwork link"),
        spotifyUrl: httpsLink(b.spotifyUrl, "The Spotify link"),
        originalKey,
        bpm: int(b.bpm, 0, 300, 0),
        beatsPerBar: int(b.beatsPerBar, 2, 12, 4),
        chart: longText(b.chart, 50_000, "The chart is"),
        timings: timings(b.timings),
        patterns: patterns(b.patterns),
        bassNotes: bassNotes(b.bassNotes, strings),
        strings,
        notes: longText(b.notes, 5000, "Your notes are"),
        duration: isTime(b.duration) ? ms(b.duration) : 0,
      },
    };
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, error: e.message };
    throw e;
  }
}
