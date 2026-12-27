// Short suggested fills for the end of a section, leading into the first chord of the next.
// Every fill is built from a shape ("walk up", "circle around") that proposes a few lines of
// notes; lines that break a rule are dropped, and the rest are judged on how smooth they sound
// and how well they lie under one hand position, mostly on the E and A strings.

import { chordTones, formatChord, mod12, noteName, parseChord, parseKey, prefersFlats, qualityFamily, relativeMajor, type Chord, type Key } from "../music/chords";
import type { BassNote, Song } from "../types";
import { barTimeline, type SongBar } from "./bars";
import { inOneShape, openStrings, placeNotes, type Place, type PlacedNote } from "./positions";

export type FillLevel = "easy" | "medium" | "advanced";

export interface Fill {
  id: string;
  level: FillLevel;
  /** Index of the bar it is played in, as in songBars. */
  bar: number;
  start: number;
  end: number;
  name: string;
  why: string;
  notes: PlacedNote[];
}

/** Highest note a fill uses: around fret 7, 9 and 12 of the top string. */
const TOP: Record<FillLevel, number> = { easy: 50, medium: 52, advanced: 55 };
/** Sixteenths shorter than this (seconds) are too fast to be useful, so eighths are used. */
const FASTEST = 0.08;

/** Cost of a line that makes the hand move: only used when nothing else follows the rules. */
const OUT_OF_SHAPE = 50;

/** Everything a shape needs to know about one place in the song. Notes are MIDI numbers. */
interface Spot {
  level: FillLevel;
  chord: Chord;
  /** The bass note of the current chord, in each octave within reach of the target. */
  roots: number[];
  /** Notes that fit the current chord, low to high. */
  scale: number[];
  /** Its chord notes, and the five or so safest notes, low to high. */
  tones: number[];
  penta: number[];
  /** The next chord's bass note, where the fill lands. */
  target: number;
  lo: number;
  hi: number;
  /** The note played just before the fill, if known. */
  before: number | null;
  chordName: string;
  name: (midi: number) => string;
}

interface Shape {
  name: string;
  /** Lines of n notes in this shape. They may break rules; `follows` sorts them out. */
  lines: (s: Spot, n: number) => number[][];
  why: (s: Spot, line: number[]) => string;
}

export function suggestFills(song: Song, level: FillLevel): Fill[] {
  const { bars, timed } = barTimeline(song);
  const key = parseKey(song.originalKey);
  const line = placeNotes(song.bassNotes, song.strings).sort((a, b) => a.start - b.start);
  const fills: Fill[] = [];
  const used = new Map<string, number>();
  let last = "";

  for (let i = 0; i + 1 < bars.length; i++) {
    const bar = bars[i];
    const next = bars[i + 1];
    if (bar.section === next.section || !timed[i] || bar.start < 0) continue;
    const now = soundingChord(bar.chords[bar.chords.length - 1]);
    const then = soundingChord(next.chords[0]);
    if (!now || !then) continue;

    const perBar = bar.beats.length;
    // Two beats, or one when the chord changes on the last beat.
    const beats = perBar > 1 && bar.chords[bar.chords.length - 1].start <= bar.beats[perBar - 2] ? 2 : 1;
    const from = bar.beats[perBar - beats];
    const around = neighbours(line, from, next, mod12(then.bass ?? then.root));
    const spot = makeSpot(now, then, key, song.strings, level, around);

    const random = seeded(`${song.id}|${bar.index}|${level}`);
    const rhythms = rhythmsFor(level, beats, perBar, (bar.end - from) / beats);
    let best: { shape: Shape; notes: number[]; rhythm: number[]; places: Place[] | null; cost: number } | null = null;
    const landing = around.landing && Math.round(around.landing.midi) === spot.target ? around.landing : spot.target;
    for (const shape of SHAPES[level]) {
      const taste = 3 * random() + (shape.name === last ? 3 : 0) + 0.8 * (used.get(shape.name) ?? 0);
      for (const rhythm of rhythms) {
        for (const notes of shape.lines(spot, rhythm.length)) {
          if (!follows(notes, spot)) continue;
          const hand = inOneShape(notes, song.strings, around.before, landing);
          const cost = roughness(notes, rhythm, spot) + taste + 0.5 * random() + (hand ? hand.cost : OUT_OF_SHAPE);
          if (!best || cost < best.cost) best = { shape, notes, rhythm, places: hand && hand.places, cost };
        }
      }
    }
    if (!best) continue;
    last = best.shape.name;
    used.set(last, (used.get(last) ?? 0) + 1);

    const id = `fill-${level}-${bar.index}`;
    const to = spot.name(spot.target);
    fills.push({
      id, level, bar: bar.index, start: from, end: bar.end,
      name: `${best.shape.name} ${to}`,
      why: best.shape.why(spot, best.notes),
      notes: place(id, best.notes, best.rhythm, best.places, bar, perBar - beats, spot.target, around, song.strings),
    });
  }
  return fills;
}

function soundingChord(c: SongBar["chords"][number]): Chord | null {
  return c.symbol ? parseChord(c.symbol) : null;
}

// ---- The place in the song ----

interface Around {
  /** The song's own note before the fill, and its note on the next chord. */
  before: PlacedNote | null;
  landing: PlacedNote | null;
}

function neighbours(line: PlacedNote[], from: number, next: SongBar, landingPc: number): Around {
  const slack = (next.end - next.start) / next.beats.length / 2;
  let before: PlacedNote | null = null;
  let landing: PlacedNote | null = null;
  for (const n of line) {
    if (n.start > next.start + slack) break;
    if (!n.playable) continue;
    if (n.start < from - 1e-6) before = n;
    const off = Math.abs(n.start - next.start);
    if (off < slack && mod12(n.midi) === landingPc && (!landing || off < Math.abs(landing.start - next.start))) landing = n;
  }
  return { before, landing };
}

function makeSpot(chord: Chord, then: Chord, key: Key | null, strings: 4 | 5, level: FillLevel, around: Around): Spot {
  const lo = openStrings(strings)[0];
  const hi = TOP[level];
  const landingPc = mod12(then.bass ?? then.root);
  // Land where the song does, or on the lowest one from the E string up.
  const heard = around.landing ? Math.round(around.landing.midi) : null;
  const target = heard !== null && heard <= hi - 2 ? heard : 28 + mod12(landingPc - 28);

  const scale = scaleFor(chord, key);
  const tones = new Set(chordTones(chord));
  const penta = new Set(pentatonic(chord).filter((pc) => scale.has(pc)));
  const reach: number[] = [];
  for (let m = lo; m <= hi; m++) reach.push(m);
  const within = (pcs: Set<number>) => reach.filter((m) => pcs.has(mod12(m)));
  const rootPc = chord.bass ?? chord.root;
  const flats = key ? prefersFlats(key) : false;
  return {
    level, chord, target, lo, hi,
    chordName: formatChord(chord, flats),
    // 13, so that F to a low open E can still drop from the high F to the low one.
    roots: reach.filter((m) => mod12(m) === rootPc && Math.abs(m - target) <= 13),
    scale: within(scale),
    tones: within(tones),
    penta: within(new Set([...tones, ...penta])),
    before: around.before ? Math.round(around.before.midi) : null,
    // A note squeezed in just below or above the target is spelled towards it: C, C#, D but E, Eb, D.
    name: (m) => noteName(m, scale.has(mod12(m)) || m === target ? flats : m > target),
  };
}

/** The key's notes, minus those that rub against a chord that borrows notes from outside the key. */
function scaleFor(chord: Chord, key: Key | null): Set<number> {
  const tones = chordTones(chord);
  const minor = ["minor", "dim"].includes(qualityFamily(chord.quality));
  const major = relativeMajor(key ?? { tonic: chord.root, minor });
  const inKey = [0, 2, 4, 5, 7, 9, 11].map((i) => mod12(major + i));
  const outside = tones.filter((t) => !inKey.includes(t));
  const rubs = (pc: number) => outside.some((t) => mod12(t - pc) === 1 || mod12(pc - t) === 1);
  return new Set([...tones, ...inKey.filter((pc) => !rubs(pc))]);
}

function pentatonic(chord: Chord): number[] {
  const family = qualityFamily(chord.quality);
  const steps = family === "minor" ? [0, 3, 5, 7, 10] : family === "major" ? [0, 2, 4, 7, 9] : [];
  return steps.map((i) => mod12(chord.root + i));
}

// ---- Rhythm ----

/** Note lengths, in beats of the chart, that fill the given number of beats. */
function rhythmsFor(level: FillLevel, beats: number, perBar: number, beatSeconds: number): number[][] {
  // In 6/8, 9/8 and 12/8 a beat of the chart is already an eighth note.
  const eighth = perBar > 3 && perBar % 3 === 0 ? 1 : 0.5;
  const even = (length: number) => Array<number>(Math.round(beats / length)).fill(length);
  if (level === "easy") {
    if (eighth === 1 || beats === 1) return [even(eighth)];
    return [[1, 1], [1, 0.5, 0.5], [0.5, 0.5, 1], even(0.5)];
  }
  const sixteenth = eighth / 2;
  if (level === "medium" || sixteenth * beatSeconds < FASTEST) return [even(eighth)];
  if (eighth === 1) return [even(sixteenth)];
  return beats === 2
    ? [even(0.25), [0.5, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25], [0.5, 0.25, 0.25, 0.5, 0.25, 0.25]]
    : [even(0.25), [0.5, 0.25, 0.25]];
}

// ---- Shapes ----

const below = (notes: number[], m: number) => notes.filter((x) => x < m);
const above = (notes: number[], m: number) => notes.filter((x) => x > m).reverse();
/** The last n, or nothing when there aren't that many. */
const lastN = (notes: number[], n: number) => (n > 0 && notes.length >= n ? [notes.slice(-n)] : []);

/** Notes of the scale right next to the target; one fret away if the scale has none. */
function steps(s: Spot): number[] {
  const near = s.scale.filter((m) => m !== s.target && Math.abs(m - s.target) <= 2);
  return near.length ? near : frets(s);
}
/** One fret below and above the target. */
const frets = (s: Spot) => [s.target - 1, s.target + 1];

const fifthPc = (c: Chord) => chordTones(c).find((pc) => [6, 7, 8].includes(mod12(pc - c.root))) ?? mod12(c.root + 7);
const fifthsNear = (s: Spot, r: number) => s.tones.filter((m) => mod12(m) === fifthPc(s.chord) && m !== r && Math.abs(m - r) <= 9);

/** Every line of `n - 1` notes from `make`, followed by each ending. */
function withEnding(heads: number[][], endings: number[]): number[][] {
  return heads.flatMap((h) => endings.map((e) => [...h, e]));
}

/** Follows a pattern of steps (0 = start, 1 = next note up) through a row of notes, from every start. */
function patternFrom(row: number[], starts: number[], pattern: number[]): number[][] {
  return starts.flatMap((start) => {
    const at = row.indexOf(start);
    const line = pattern.map((p) => row[at + p]);
    return at >= 0 && line.every((m) => m !== undefined) ? [line] : [];
  });
}

const walkUp: Shape = {
  name: "Walk up to",
  lines: (s, n) => (n > 1 ? lastN(below(s.scale, s.target), n) : []),
  why: (s, line) => `Each note is the next one up, so your ear hears ${s.name(line[0])} climbing until it arrives on ${s.name(s.target)}.`,
};
const walkDown: Shape = {
  name: "Walk down to",
  lines: (s, n) => (n > 1 ? lastN(above(s.scale, s.target), n) : []),
  why: (s, line) => `Each note is the next one down, so ${s.name(line[0])} steps down the stairs and lands on ${s.name(s.target)}.`,
};

const EASY: Shape[] = [
  walkUp,
  walkDown,
  {
    name: "Step into",
    lines: (s, n) => withEnding(n > 1 ? s.roots.map((r) => Array(n - 1).fill(r)) : [[]], [...steps(s), ...frets(s)]),
    why: (s, line) => `${stay(s, line)}, and then ${lead(s, line)}.`,
  },
  {
    name: "Root and fifth to",
    lines: (s, n) =>
      s.roots.flatMap((r) =>
        fifthsNear(s, r).flatMap((f) => [
          ...(n === 2 ? [[r, f]] : []),
          ...(n === 3 ? [[r, r, f], ...withEnding([[r, f]], steps(s))] : []),
          ...(n === 4 ? [[r, f, r, f], ...withEnding([[r, r, f], [r, f, r]], steps(s))] : []),
        ]),
      ),
    why: (s, line) => `${s.name(line[0])} is ${rootWords(s)} and ${s.name(fifthPc(s.chord))} is its fifth (five letter names up from ${s.name(s.chord.root)}), and ${lead(s, line)}.`,
  },
  {
    name: "Octave jump to",
    lines: (s, n) =>
      s.roots.flatMap((r) => [
        ...(n === 2 ? [[r, r + 12]] : []),
        ...(n === 3 ? withEnding([[r, r + 12], [r + 12, r]], steps(s)) : []),
        ...(n === 4 ? withEnding([[r, r + 12, r], [r, r, r + 12]], steps(s)) : []),
      ]),
    why: (s, line) => `Jump between a low and a high ${s.name(line[0])} (an octave: the same note, higher up), and then ${lead(s, line)}.`,
  },
];

const MEDIUM: Shape[] = [
  {
    name: "Climb to",
    lines: (s, n) => (n < 4 ? [] : withEnding(patternFrom(s.penta, s.roots, range(n - 1)), [...frets(s), ...steps(s)])),
    why: (s, line) => `It climbs from ${s.name(line[0])} through notes that all sound good over the ${s.chordName} chord, and then ${lead(s, line)}.`,
  },
  {
    name: "Tumble down to",
    lines: (s, n) => (n < 4 ? [] : withEnding(patternFrom(s.penta, s.tones, range(n - 1).map((k) => -k)), [...frets(s), ...steps(s)])),
    why: (s, line) => `It starts high and falls through notes that all sound good over the ${s.chordName} chord, and then ${lead(s, line)}.`,
  },
  {
    name: "Slip into",
    lines: (s, n) => {
      if (n < 3) return withEnding(n === 2 ? s.roots.map((r) => [r]) : [[]], frets(s));
      return withEnding(s.roots.flatMap((r) => [[r, r, r], ...fifthsNear(s, r).flatMap((f) => [[r, r, f], [r, f, r]])]), frets(s));
    },
    why: (s, line) => `${line.length > 1 ? `Keep the beat going on ${s.name(line[0])}` : "Let the chord ring"} until the last moment, when ${lead(s, line)}.`,
  },
  {
    name: "Creep up to",
    lines: (s, n) => creep(s, n, -1),
    why: (s, line) => `It closes in on ${s.name(s.target)} from below in tiny steps, and ${lead(s, line)}.`,
  },
  {
    name: "Creep down to",
    lines: (s, n) => creep(s, n, 1),
    why: (s, line) => `It closes in on ${s.name(s.target)} from above in tiny steps, and ${lead(s, line)}.`,
  },
  {
    name: "Circle around",
    lines: (s, n) => {
      const sides = steps(s).flatMap((x) => (x > s.target ? [[x, s.target - 1]] : [[x, s.target + 1]]));
      if (n === 2) return sides;
      if (n !== 4) return [];
      return s.roots.flatMap((r) => [r, r + 12, ...fifthsNear(s, r)].flatMap((x) => sides.map((side) => [r, x, ...side])));
    },
    why: (s, line) => `It plays a note on each side of ${s.name(s.target)} (${s.name(line[line.length - 2])}, then ${s.name(line[line.length - 1])}), so your ear wants the one in the middle.`,
  },
  {
    name: "Octave pop to",
    lines: (s, n) =>
      n !== 4 ? [] : s.roots.flatMap((r) => withEnding([[r, r + 12, r], ...fifthsNear(s, r).map((f) => [r, r + 12, f])], frets(s))),
    why: (s, line) => `Pop from a low ${s.name(line[0])} to a high one (an octave: the same note, higher up), and then ${lead(s, line)}.`,
  },
];

/** Notes of the chord, then the last two frets before the target when they fit the scale. */
function creep(s: Spot, n: number, side: 1 | -1): number[][] {
  const pair = [s.target + 2 * side, s.target + side];
  if (n === 2) return [pair];
  if (n !== 4) return [];
  return s.roots.flatMap((r) => [r, r + 12, ...s.tones.filter((m) => m !== r && Math.abs(m - r) <= 7)].map((x) => [r, x, ...pair]));
}

const ADVANCED: Shape[] = [
  {
    name: "Fast run up to",
    lines: (s, n) => [...lastN(below(s.scale, s.target), n), ...withEnding(n > 1 ? lastN(below(s.scale, s.target - 1), n - 1) : [[]], [s.target - 1])],
    why: (s, line) => `A quick run of neighbouring notes builds excitement on the way up, and ${lead(s, line)}.`,
  },
  {
    name: "Fast run down to",
    lines: (s, n) => [...lastN(above(s.scale, s.target), n), ...withEnding(n > 1 ? lastN(above(s.scale, s.target + 1), n - 1) : [[]], [s.target + 1])],
    why: (s, line) => `A quick run of neighbouring notes pours down from ${s.name(line[0])}, and ${lead(s, line)}.`,
  },
  {
    name: "Climb the chord to",
    lines: (s, n) =>
      withEnding(ARCS[n - 1]?.flatMap((arc) => patternFrom(s.tones, s.roots, arc)) ?? [], [...frets(s), ...steps(s)]),
    why: (s, line) => `It picks out the notes that make up the ${s.chordName} chord one at a time, and then ${lead(s, line)}.`,
  },
  {
    name: "Up and over to",
    lines: (s, n) =>
      withEnding(ARCS[n - 1]?.flatMap((arc) => patternFrom(s.scale, s.roots, arc)) ?? [], [...frets(s), ...steps(s)]),
    why: (s, line) => `It rises from ${s.name(line[0])} and curls back, filling the gaps between the chord's notes, and then ${lead(s, line)}.`,
  },
  {
    name: "Zigzag to",
    lines: (s, n) => {
      if (n < 4) return [];
      const up = [0, 2, 1, 3, 2, 4, 3].slice(0, n - 1);
      const zigzags = [up, up.map((k) => -k)].flatMap((p) => patternFrom(s.scale, s.tones, p));
      return withEnding(zigzags, [...frets(s), ...steps(s)]);
    },
    why: (s, line) => `It jumps over a note and then steps back to it, which sounds busy but keeps moving one way, and then ${lead(s, line)}.`,
  },
  {
    name: "Octave drop to",
    lines: (s, n) => {
      if (n < 4) return [];
      const drops = s.roots.flatMap((r) => patternFrom(s.penta, [r + 12], range(n - 2).map((k) => -k)).map((d) => [r, ...d]));
      return withEnding(drops, [...frets(s), ...steps(s)]);
    },
    why: (s, line) => `It leaps from a low ${s.name(line[0])} to a high one (an octave: the same note, higher up), tumbles back down, and then ${lead(s, line)}.`,
  },
];

/** Up-and-back patterns by number of notes. */
const ARCS: Record<number, number[][]> = {
  3: [[0, 2, 1]],
  5: [[0, 1, 2, 3, 2], [0, 1, 2, 1, 0]],
  6: [[0, 1, 2, 3, 2, 1], [0, 1, 2, 3, 4, 3]],
  7: [[0, 1, 2, 3, 4, 3, 2], [0, 1, 2, 3, 2, 1, 0], [0, 1, 2, 3, 4, 5, 4]],
};

const SHAPES: Record<FillLevel, Shape[]> = { easy: EASY, medium: MEDIUM, advanced: ADVANCED };

function range(n: number): number[] {
  return Array.from({ length: Math.max(0, n) }, (_, i) => i);
}

// ---- Words ----

const rootWords = (s: Spot) => (s.chord.bass !== undefined ? "the lowest note of the chord" : "the root (the note the chord is named after)");

function stay(s: Spot, line: number[]): string {
  return line.length > 1 ? `Stay on ${s.name(line[0])}, ${rootWords(s)}` : "Let the chord ring";
}

/** How the last note leads to the target, as half a sentence. */
function lead(s: Spot, line: number[]): string {
  const last = line[line.length - 1];
  const gap = last - s.target;
  const to = s.name(s.target);
  const from = s.name(last);
  if (Math.abs(gap) <= 2) {
    return `${from}, ${Math.abs(gap) === 1 ? "one fret" : "two frets"} ${gap < 0 ? "below" : "above"} ${to}, pulls you into it`;
  }
  if (mod12(gap) === 0) return `the high ${from} drops home to the low one`;
  return `${from} is a note that naturally falls home to ${to}`;
}

// ---- Rules and taste ----

/** The hard rules: in reach, in the harmony, no wild leaps, and an ending that leads home. */
function follows(notes: number[], s: Spot): boolean {
  if (!notes.length) return false;
  const last = notes[notes.length - 1];
  const gap = last - s.target;
  if (notes.some((m) => m < s.lo || m > s.hi)) return false;
  if (!notes.every((m, i) => s.scale.includes(m) || (i === notes.length - 1 && Math.abs(gap) === 1))) return false;
  if (notes.some((m, i) => i > 0 && Math.abs(m - notes[i - 1]) > 12)) return false;
  if (notes.length > 1 && last === notes[notes.length - 2]) return false;
  const near = gap !== 0 && Math.abs(gap) <= 2;
  const home = gap === 7 || gap === -5; // the next chord's fifth, just above or below
  return near || home || gap === 12;
}

/** Lower is smoother. */
function roughness(notes: number[], rhythm: number[], s: Spot): number {
  const tone = (m: number) => s.tones.includes(m);
  let cost = 0;
  const root = s.roots.some((r) => mod12(r - notes[0]) === 0);
  cost += root ? 0 : tone(notes[0]) ? 0.7 : 3;
  if (s.before !== null) cost += 0.15 * Math.max(0, Math.abs(notes[0] - s.before) - 7);
  let beat = 0;
  notes.forEach((m, i) => {
    if (i > 0 && Number.isInteger(beat) && !tone(m)) cost += 0.5;
    beat += rhythm[i];
    // Give the landing away as late as possible, and stay where the notes speak clearly.
    if (m === s.target && i >= notes.length - 3 && i > 0) cost += 0.8;
    cost += 0.1 * Math.max(0, m - 48) + 0.1 * Math.max(0, Math.min(28, s.target) - m);
    const step = Math.abs((notes[i + 1] ?? s.target) - m);
    if (step === 0) cost += 0.3;
    else if (step === 12) cost += 0.3;
    else cost += 0.2 * Math.max(0, step - 5) + (step === 6 ? 0.4 : 0);
  });
  const last = notes[notes.length - 1];
  // A note from outside the key pulls best from below, and when it is slipped in rather than leapt to.
  if (!s.scale.includes(last)) cost += (s.level === "easy" ? 3 : 0) + (last > s.target ? 0.5 : 0);
  if (notes.length > 1 && Math.abs(last - notes[notes.length - 2]) > 5) cost += 0.7;
  return cost;
}

/** Random numbers from 0 to 1 that are always the same for the same text. */
function seeded(text: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- Onto the neck ----

/** Times the notes and puts them on the neck. Without a shape of their own, they flow from the song's line into the next chord. */
function place(id: string, midis: number[], rhythm: number[], places: Place[] | null, bar: SongBar, firstBeat: number, target: number, around: Around, strings: 4 | 5): PlacedNote[] {
  const timeAt = (beat: number) => {
    const whole = Math.floor(beat);
    if (whole >= bar.beats.length) return bar.end;
    const start = bar.beats[whole];
    return start + (beat - whole) * ((bar.beats[whole + 1] ?? bar.end) - start);
  };
  let beat = firstBeat;
  const notes = midis.map((midi, k): BassNote => {
    const start = timeAt(beat);
    beat += rhythm[k];
    return { id: `${id}-${k}`, start, end: timeAt(beat), midi, confidence: 1 };
  });
  if (places) return notes.map((n, k) => ({ ...n, ...places[k], playable: true }));
  const landing: BassNote = around.landing?.midi === target
    ? { ...around.landing, start: bar.end }
    : { id: "landing", start: bar.end, end: bar.end + 1, midi: target, confidence: 1 };
  const before = around.before ? [around.before] : [];
  return placeNotes([...before, ...notes, landing], strings).slice(before.length, before.length + notes.length);
}
