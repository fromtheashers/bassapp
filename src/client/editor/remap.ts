// Keeps the hand-corrected parts of a song when its chart or bass changes.
import type { ChartEvent, ParsedChart } from "@/lib/music/chart";
import type { BassNote } from "@/lib/types";

interface Placed {
  chord: string | null;
  /** Beats from the start of the song. */
  at: number;
}

function place(chart: ParsedChart, beatsPerBar: number): Placed[] {
  const out: Placed[] = [];
  chart.sections
    .flatMap((s) => s.bars)
    .forEach((bar, i) => bar.events.forEach((e: ChartEvent) => out.push({ chord: e.chord, at: i * beatsPerBar + e.beat })));
  return out;
}

/** Pairs of [old, new] positions of the chord changes both charts have, in order (longest common subsequence). */
function unchanged(a: Placed[], b: Placed[]): [number, number][] {
  let head = 0;
  while (head < a.length && head < b.length && a[head].chord === b[head].chord) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail].chord === b[b.length - 1 - tail].chord) tail++;
  const n = a.length - head - tail;
  const m = b.length - head - tail;
  const table = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      table[i][j] = a[head + i].chord === b[head + j].chord ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  const pairs: [number, number][] = [];
  for (let k = 0; k < head; k++) pairs.push([k, k]);
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (a[head + i].chord === b[head + j].chord) pairs.push([head + i++, head + j++]);
    else if (table[i + 1][j] >= table[i][j + 1]) i++;
    else j++;
  }
  for (let k = tail; k > 0; k--) pairs.push([a.length - k, b.length - k]);
  return pairs;
}

/**
 * Times for the new chart's chord changes. Unchanged changes keep their times, a
 * chord replaced one for one keeps the old one's time, and new changes are spread
 * between their timed neighbours by their place in the bar.
 */
export function remapTimings(before: ParsedChart, timings: (number | null)[], after: ParsedChart, beatsPerBar: number, bpm: number): (number | null)[] {
  const a = place(before, beatsPerBar);
  const b = place(after, beatsPerBar);
  const out: (number | null)[] = b.map(() => null);
  const pairs = unchanged(a, b);
  let last: [number, number] = [-1, -1];
  for (const pair of [...pairs, [a.length, b.length] as [number, number]]) {
    const olds = pair[0] - last[0] - 1;
    // As many changes as before between two unchanged ones: they were renamed, not added.
    if (olds === pair[1] - last[1] - 1) for (let k = 1; k <= olds; k++) out[last[1] + k] = timings[last[0] + k] ?? null;
    if (pair[0] < a.length) out[pair[1]] = timings[pair[0]] ?? null;
    last = pair;
  }

  const known = out.flatMap((t, i) => (t === null ? [] : [i]));
  if (!known.length) return out;
  const perBeat = bpm > 0 ? 60 / bpm : null;
  return out.map((t, i) => {
    if (t !== null) return t;
    const prev = [...known].reverse().find((k) => k < i);
    const next = known.find((k) => k > i);
    let time: number;
    if (prev !== undefined && next !== undefined) {
      const span = b[next].at - b[prev].at;
      const share = span > 0 ? (b[i].at - b[prev].at) / span : (i - prev) / (next - prev);
      time = out[prev]! + share * (out[next]! - out[prev]!);
    } else {
      if (perBeat === null) return null;
      const from = prev ?? next!;
      time = out[from]! + (b[i].at - b[from].at) * perBeat;
    }
    return Math.round(Math.max(0, time) * 1000) / 1000;
  });
}

/** Moves chosen fret positions when the bass gains or loses its low B string. No note is dropped. */
export function restring(notes: BassNote[], from: 4 | 5, to: 4 | 5): BassNote[] {
  if (from === to) return notes;
  return notes.map((n) => {
    if (n.string === undefined) return n;
    const string = n.string + (to - from);
    if (string >= 0) return { ...n, string };
    // It was on the low B, which a 4-string hasn't got: keep the note, forget only where it was played.
    const kept = { ...n };
    delete kept.string;
    delete kept.fret;
    return kept;
  });
}

/** Freshly found notes, with the person's own corrections put back over them. */
export function keepCorrections(old: BassNote[], fresh: BassNote[]): BassNote[] {
  const mine = old.filter((n) => n.edited || n.string !== undefined);
  if (!mine.length) return fresh;
  const covered = (n: BassNote) => mine.some((m) => Math.min(n.end, m.end) - Math.max(n.start, m.start) > 0.5 * Math.min(n.end - n.start, m.end - m.start));
  const ids = new Set(mine.map((m) => m.id));
  return [...fresh.filter((n) => !covered(n) && !ids.has(n.id)), ...mine].sort((a, b) => a.start - b.start);
}
