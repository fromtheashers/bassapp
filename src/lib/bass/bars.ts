// The song's bars in seconds. Chord changes with a known time pin the grid down, bars
// between them are spread evenly, and the tempo carries on before the first and after the last.

import { buildView, type SongLike, type SongView } from "../songView";

export interface SongBar {
  /** Position in the whole song, from 0. */
  index: number;
  /** Position of its section in the chart, from 0. */
  section: number;
  sectionLabel: string;
  barInSection: number;
  barsInSection: number;
  start: number;
  end: number;
  /** Start time of each beat. */
  beats: number[];
  /** Chords sounding in this bar, back to back; null means no chord. */
  chords: { symbol: string | null; start: number; end: number }[];
}

export type TimedSong = SongLike & { bpm: number; duration: number };

/** A chord change with a known time. `beat` counts from the start of the song. */
interface Anchor {
  beat: number;
  time: number;
}

/** Bars of the song in time order, or [] when nothing is timed. */
export function songBars(song: TimedSong): SongBar[] {
  return barTimeline(song).bars;
}

/** The bars, plus which of them have a known time of their own rather than an estimate. */
export function barTimeline(song: TimedSong): { bars: SongBar[]; timed: boolean[] } {
  const perBar = Math.max(1, Math.round(song.beatsPerBar) || 4);
  // The song in its own key, so chords are spelled the way the chart shows them.
  const view = buildView({ ...song, beatsPerBar: perBar }, { mode: "advanced", key: song.originalKey, capo: 0, numbers: false, instrument: "bass" });
  const total = view.sections.reduce((n, s) => n + s.bars.length, 0) * perBar;

  const known = knownTimes(view, perBar, song.duration);
  const beat = beatLength(song, known);
  const anchors = steadyAnchors(known, beat);
  if (!anchors.length) return { bars: [], timed: [] };
  const grid = beatTimes(anchors, total, beat, song.duration);

  const pinned = new Set(anchors.map((a) => a.beat));
  const bars: SongBar[] = [];
  const timed: boolean[] = [];
  let sounding: string | null = null;
  view.sections.forEach((s, section) => {
    s.bars.forEach((b, barInSection) => {
      const index = bars.length;
      const first = index * perBar;
      const end = grid[first + perBar];
      const chords: SongBar["chords"] = [];
      // A bar that doesn't open with a chord of its own holds the one before.
      if (b.events[0]?.beat !== 0) chords.push({ symbol: sounding, start: grid[first], end });
      for (const e of b.events) {
        const start = grid[first + e.beat];
        if (chords.length) chords[chords.length - 1].end = start;
        chords.push({ symbol: e.shape, start, end });
      }
      sounding = chords[chords.length - 1].symbol;
      timed.push(b.events.length ? b.events.some((e) => pinned.has(first + e.beat)) : (timed[index - 1] ?? false));
      bars.push({
        index, section, sectionLabel: s.label, barInSection, barsInSection: s.bars.length,
        start: grid[first], end, beats: grid.slice(first, first + perBar), chords,
      });
    });
  });
  return { bars, timed };
}

function knownTimes(view: SongView, perBar: number, duration: number): Anchor[] {
  const all: Anchor[] = [];
  view.sections
    .flatMap((s) => s.bars)
    .forEach((b, i) => {
      for (const e of b.events) {
        if (e.time !== null && Number.isFinite(e.time) && e.time >= 0) all.push({ beat: i * perBar + e.beat, time: e.time });
      }
    });
  // Times past the end are mistakes, unless most are: then it's the length that is wrong.
  const inside = duration > 0 ? all.filter((a) => a.time <= duration) : all;
  return inside.length * 2 >= all.length ? inside : all;
}

/** Seconds per beat of the chart, from the song's tempo; measured from the timings when it has none. */
function beatLength(song: TimedSong, known: Anchor[]): number {
  const steps = known
    .slice(1)
    .map((a, i) => (a.time - known[i].time) / (a.beat - known[i].beat))
    .filter((s) => s > 0)
    .sort((a, b) => a - b);
  const measured = steps.length ? steps[steps.length >> 1] : null;
  if (!(song.bpm > 0)) return measured ?? 0.5;
  // The tempo of a 6/8 song counts two pulses a bar, three chart beats each (see analyze.ts),
  // but one typed by hand may count all six. The timings show which.
  if (song.beatsPerBar !== 6) return 60 / song.bpm;
  const pulse = 20 / song.bpm;
  const every = 60 / song.bpm;
  return measured !== null && Math.abs(Math.log(measured / every)) < Math.abs(Math.log(measured / pulse)) ? every : pulse;
}

/**
 * The most timings that agree with each other: each later than the one before by at least
 * a quarter of the tempo's pace. A stray timing drops out instead of dragging its neighbours
 * along. Between equally long choices, the one closest to the tempo wins.
 */
function steadyAnchors(known: Anchor[], beat: number): Anchor[] {
  const best = known.map(() => ({ count: 1, drift: 0, before: -1 }));
  let end = -1;
  const better = (count: number, drift: number, than: { count: number; drift: number }) =>
    count > than.count || (count === than.count && drift < than.drift);
  known.forEach((b, i) => {
    for (let j = 0; j < i; j++) {
      const a = known[j];
      const expected = (b.beat - a.beat) * beat;
      if (b.time - a.time < expected / 4) continue;
      const count = best[j].count + 1;
      const drift = best[j].drift + Math.abs(b.time - a.time - expected);
      if (better(count, drift, best[i]) || best[i].before < 0) best[i] = { count, drift, before: j };
    }
    if (end < 0 || better(best[i].count, best[i].drift, best[end])) end = i;
  });
  const out: Anchor[] = [];
  for (let i = end; i >= 0; i = best[i].before) out.unshift(known[i]);
  return out;
}

/** Time of every beat of the song, plus the end of the last bar. Always increasing. */
function beatTimes(anchors: Anchor[], total: number, beat: number, duration: number): number[] {
  const first = anchors[0];
  const last = anchors[anchors.length - 1];
  // Squeeze the bars outside the known times when they wouldn't fit in the recording.
  const lead = first.beat ? Math.max(beat / 4, Math.min(beat, first.time / first.beat)) : beat;
  const room = duration > last.time ? (duration - last.time) / (total - last.beat) : beat;
  const tail = Math.max(beat / 4, Math.min(beat, room));

  const out: number[] = [];
  let k = 0;
  for (let b = 0; b <= total; b++) {
    while (k + 1 < anchors.length && anchors[k + 1].beat <= b) k++;
    const a = anchors[k];
    const next = anchors[k + 1];
    if (b < first.beat) out.push(first.time - (first.beat - b) * lead);
    else if (!next) out.push(a.time + (b - a.beat) * tail);
    else out.push(a.time + ((b - a.beat) * (next.time - a.time)) / (next.beat - a.beat));
  }
  return out;
}
