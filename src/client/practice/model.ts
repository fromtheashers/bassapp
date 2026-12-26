// Everything the road, the readouts and the keys need to know about a song, worked out
// once when the song changes. Looking up a moment is then cheap enough for every frame.
import { noteName, parseKey, prefersFlats } from "@/lib/music/chords";
import { placeNotes, songBars, type Fill, type PlacedNote, type SongBar } from "@/lib/bass";
import type { Song } from "@/lib/types";

export interface RoadNote extends PlacedNote {
  /** Start and end in beats from the first bar. */
  from: number;
  to: number;
  fill: boolean;
  /** The app isn't confident it heard this one right. */
  unsure: boolean;
}

export interface Section {
  label: string;
  firstBar: number;
  bars: number;
  start: number;
  end: number;
}

export interface Model {
  notes: RoadNote[];
  bars: SongBar[];
  /** Start time of every beat, and the end of the last one. */
  beats: number[];
  /** Number of the first beat of each bar. */
  barBeats: number[];
  sections: Section[];
  fills: Fill[];
  strings: 4 | 5;
  /** Beats shown on the road: about two bars. */
  ahead: number;
  end: number;
  nameOf: (midi: number) => string;
}

export interface Moment {
  /** Position in `notes` of the note to play now, or -1 in a rest. */
  note: number;
  next: number;
  bar: number;
  section: number;
}

const UNSURE = 0.5;
export const STRING_NAMES = { 4: ["E", "A", "D", "G"], 5: ["B", "E", "A", "D", "G"] };

export function buildModel(song: Song, fills: Fill[]): Model {
  const bars = songBars(song);
  const beats: number[] = [];
  const barBeats: number[] = [];
  const sections: Section[] = [];
  for (const b of bars) {
    barBeats.push(beats.length);
    beats.push(...b.beats);
    const s = sections[b.section];
    if (s) Object.assign(s, { bars: s.bars + 1, end: b.end });
    else sections[b.section] = { label: b.sectionLabel, firstBar: b.index, bars: 1, start: b.start, end: b.end };
  }
  if (bars.length) beats.push(bars[bars.length - 1].end);
  else beats.push(0, song.bpm > 0 ? 60 / song.bpm : 0.5);

  const placed: (PlacedNote & { fill?: boolean })[] = [];
  for (const n of placeNotes(song.bassNotes, song.strings)) {
    // A fill is played instead of what is there.
    const into = fills.find((f) => n.end > f.start && n.start < f.end);
    if (!into) placed.push(n);
    else if (n.start < into.start - 0.04) placed.push({ ...n, end: into.start });
  }
  for (const f of fills) placed.push(...f.notes.map((n) => ({ ...n, fill: true })));
  const notes = placed
    .sort((a, b) => a.start - b.start)
    .map((n) => ({
      ...n,
      fill: n.fill === true,
      unsure: !n.fill && !n.edited && n.confidence < UNSURE,
      from: beatAt(beats, n.start),
      to: beatAt(beats, n.end),
    }));

  const key = parseKey(song.originalKey);
  const flats = key ? prefersFlats(key) : false;
  const lastBar = bars.length ? bars[bars.length - 1].end : 0;
  return {
    notes, bars, beats, barBeats, fills,
    sections: sections.filter(Boolean),
    strings: song.strings,
    ahead: Math.min(12, Math.max(8, 2 * song.beatsPerBar)),
    end: song.duration || Math.max(lastBar, notes[notes.length - 1]?.end ?? 0),
    nameOf: (midi) => noteName(midi, flats),
  };
}

/** Position of the last item that is not above `x`, or -1. */
function lastUpTo<T>(list: T[], x: number, of: (t: T) => number): number {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (of(list[mid]) <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

const same = (n: number) => n;

/** The beat at a time, counted from the first bar, with its fraction. Runs on evenly outside the song. */
export function beatAt(beats: number[], time: number): number {
  const i = Math.min(beats.length - 2, Math.max(0, lastUpTo(beats, time, same)));
  return i + (time - beats[i]) / (beats[i + 1] - beats[i]);
}

/** Times made from beats and sums of seconds can miss by a hair. */
const HAIR = 1e-4;

export function momentAt(m: Model, time: number): Moment {
  const last = lastUpTo(m.notes, time + HAIR, (n) => n.start);
  const next = last + 1 < m.notes.length ? last + 1 : -1;
  const bar = Math.max(m.bars.length ? 0 : -1, lastUpTo(m.bars, time + HAIR, (b) => b.start));
  const section = bar < 0 ? -1 : lastUpTo(m.sections, bar, (s) => s.firstBar);
  let note = last;
  if (last >= 0 && time >= m.notes[last].end) {
    // A short gap still belongs to the note before; a longer one is a rest.
    const gap = next < 0 ? Infinity : m.notes[next].from - m.notes[last].to;
    if (gap >= 1) note = -1;
  }
  return { note, next, bar, section };
}

/**
 * First and last fret the neck shows at a moment: moved up only while a higher note is near.
 * Notes up to the next bar always fit; later ones only while the frets stay wide enough to read.
 */
export function fretRange(m: Model, now: Moment, frets: number): [number, number] {
  const next = now.bar < 0 ? Infinity : (m.barBeats[now.bar + 1] ?? m.beats.length - 1);
  let low = Infinity;
  let high = 0;
  for (let i = now.note < 0 ? now.next : now.note; i >= 0 && i < m.notes.length && m.notes[i].from < next + m.ahead; i++) {
    const n = m.notes[i];
    if (!n.fret) continue;
    const [l, h] = [Math.min(low, n.fret), Math.max(high, n.fret)];
    if (n.from >= next && h > frets && h - l >= frets) break;
    [low, high] = [l, h];
  }
  if (high <= frets) return [0, frets];
  const base = Math.max(0, Math.min(high - frets, low - 1));
  return [base, Math.max(high, base + frets)];
}

export const placeWords = (m: Pick<Model, "strings">, n: Pick<RoadNote, "string" | "fret">) =>
  `${STRING_NAMES[m.strings][n.string]} string, ${n.fret ? `fret ${n.fret}` : "open"}`;

/** What to say about a note that isn't on this bass, or "". */
export function offNeckWords(m: Model, n: RoadNote): string {
  if (n.playable) return "";
  const shown = [28, 33, 38, 43][n.string - (m.strings - 4)] ?? 23;
  return n.midi < shown + n.fret ? "Too low for this bass, so play it higher" : "Too high for this bass, so play it lower";
}

export const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
