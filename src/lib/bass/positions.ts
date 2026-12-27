// Chooses a string and fret for every note of a bass line. The whole line is solved
// together: each note can be played in a few places, each with a few hand positions,
// and the cheapest path through them wins (dynamic programming over the line).
//
// The taste behind the costs: the hand stays in one shape (four frets, one finger each) for
// as long as it can and moves in the gaps, and the line sits on the E and A strings. The
// other strings are for the notes of a shape that E and A don't reach.

import type { BassNote } from "../types";

export interface PlacedNote extends BassNote {
  string: number;
  fret: number;
  /** False when the note is outside this bass's range; it is then shown an octave or more away. */
  playable: boolean;
}

export const MAX_FRET = 20;
/** Frets the hand covers without moving: first finger on `hand`, little finger three above. */
const SPAN = 3;
const TOP_HAND = MAX_FRET - SPAN;

/** Open strings as MIDI notes, lowest first. */
export function openStrings(strings: 4 | 5): number[] {
  return strings === 5 ? [23, 28, 33, 38, 43] : [28, 33, 38, 43];
}

/** Every place a note can be played, lowest fret first. Empty when it is out of range. */
export function positionsFor(midi: number, strings: 4 | 5): { string: number; fret: number }[] {
  const pitch = Math.round(midi);
  return openStrings(strings)
    .map((open, string) => ({ string, fret: pitch - open }))
    .filter((p) => p.fret >= 0 && p.fret <= MAX_FRET)
    .sort((a, b) => a.fret - b.fret);
}

/** One way to play one note: the position plus where the hand is while playing it. */
interface State {
  string: number;
  fret: number;
  hand: number;
  cost: number;
}

/** Cost of a note on each string, lowest string first. */
const STRING: Record<4 | 5, number[]> = { 4: [0, 0, 0.6, 1.2], 5: [0.8, 0, 0, 0.6, 1.2] };
/** Added for an open D or G: the same note is inside a shape on the string below. */
const OPEN_HIGH = 0.7;
/** Added on the low B from fret 5 up, where the E string has the same note. */
const LOW_B_HIGH = 2;

function statesAt(string: number, fret: number, strings: 4 | 5): State[] {
  const out: State[] = [];
  const base = STRING[strings][string] + (fret === 0 && string >= strings - 2 ? OPEN_HIGH : 0) + (strings === 5 && string === 0 && fret >= 5 ? LOW_B_HIGH : 0);
  // An open string can be played with the hand anywhere, but it only belongs to the shapes at the bottom of the neck.
  const lo = fret === 0 ? 1 : Math.min(TOP_HAND, Math.max(1, fret - SPAN));
  const hi = fret === 0 ? TOP_HAND : Math.min(TOP_HAND, fret);
  for (let hand = lo; hand <= hi; hand++) {
    const place = fret === 0 ? (hand < 3 ? 0 : 0.6 + 0.3 * (hand - 3)) : 0.02 * fret + 0.2 * Math.max(0, fret - 8);
    out.push({ string, fret, hand, cost: base + place + 0.02 * hand });
  }
  return out;
}

/** Cost of moving the hand by n frets with no time to spare. One fret is only a stretch; more leaves the shape. */
const SHIFT = Array.from({ length: TOP_HAND }, (_, n) => (n < 2 ? n * 1.4 : 2.5 + 0.4 * n + 0.5 * Math.max(0, n - 4)));
const CROSS = [0, 0.05, 0.15, 0.6, 1];

function moveCost(a: State, b: State, hurry: number, samePitch: boolean): number {
  let cost = SHIFT[Math.abs(a.hand - b.hand)] * hurry + CROSS[Math.abs(a.string - b.string)];
  if (samePitch && a.string !== b.string) cost += 2;
  if (a.fret && b.fret && Math.abs(a.fret - b.fret) > 5) cost += 1.5 * hurry;
  return cost;
}

export interface Place {
  string: number;
  fret: number;
}

/** For each bass, the best place for a pitch with the hand still: SHAPES[strings][hand][midi]. */
const SHAPES = { 4: shapesOf(4), 5: shapesOf(5) };

function shapesOf(strings: 4 | 5): Map<number, Place & { cost: number }>[] {
  const hands: Map<number, Place & { cost: number }>[] = [];
  for (let hand = 1; hand <= TOP_HAND; hand++) {
    const reach = (hands[hand] = new Map());
    openStrings(strings).forEach((open, string) => {
      // The open strings belong to the shapes at the bottom of the neck.
      const frets = [...(hand < 3 ? [0] : []), hand, hand + 1, hand + 2, hand + SPAN];
      for (const fret of frets) {
        const { cost } = statesAt(string, fret, strings).find((s) => s.hand === hand)!;
        if (cost < (reach.get(open + fret)?.cost ?? Infinity)) reach.set(open + fret, { string, fret, cost });
      }
    });
  }
  return hands;
}

/**
 * Plays a short run without moving the hand. `before` and `after` are where the run comes
 * from and goes to: a place already chosen, or just a pitch. Null when no shape has every note.
 */
export function inOneShape(midis: number[], strings: 4 | 5, before: Place | number | null, after: Place | number | null): { places: Place[]; cost: number } | null {
  let best: { places: Place[]; cost: number } | null = null;
  SHAPES[strings].forEach((reach, hand) => {
    const places = midis.map((m) => reach.get(m));
    if (!places.every((p) => p !== undefined)) return;
    const holds = (n: Place | number | null) =>
      n === null || (typeof n === "number" ? reach.has(n) : n.fret === 0 ? hand < 3 : n.fret >= hand && n.fret <= hand + SPAN);
    const cost = places.reduce((sum, p) => sum + p.cost, 0) + (holds(before) ? 0 : 1.5) + (holds(after) ? 0 : 3);
    if (!best || cost < best.cost) best = { places: places.map(({ string, fret }) => ({ string, fret })), cost };
  });
  return best;
}

/** 1 when the next note follows at once, falling towards 0.4 the longer the hand has to travel. */
function hurryBetween(a: BassNote, b: BassNote): number {
  const free = Math.max(0, b.start - a.end) + 0.25 * Math.max(0, Math.min(a.end, b.start) - a.start);
  return Math.max(0.4, 1 / (1 + 3 * free));
}

/**
 * Gives every note a string and fret, in the order they came. A position the user
 * chose is kept as long as it exists on this bass, and the notes around it adapt.
 */
export function placeNotes(notes: BassNote[], strings: 4 | 5): PlacedNote[] {
  if (!notes.length) return [];
  const open = openStrings(strings);
  const lowest = open[0];
  const highest = open[open.length - 1] + MAX_FRET;

  const byPitch = new Map<number, State[]>();
  const statesFor = (n: BassNote): State[] => {
    if (hasOwnPosition(n, strings)) return statesAt(n.string, n.fret, strings);
    let pitch = Math.round(n.midi);
    if (!Number.isFinite(pitch)) pitch = lowest;
    while (pitch < lowest) pitch += 12;
    while (pitch > highest) pitch -= 12;
    let states = byPitch.get(pitch);
    if (!states) {
      states = positionsFor(pitch, strings).flatMap((p) => statesAt(p.string, p.fret, strings));
      byPitch.set(pitch, states);
    }
    return states;
  };

  const order = notes.map((_, i) => i).sort((a, b) => notes[a].start - notes[b].start || a - b);
  const line = order.map((i) => notes[i]);
  const states = line.map(statesFor);
  // Solve twice: the second time, a note that comes back leans towards where it was mostly played nearby.
  const draft = cheapestPath(line, states);
  const path = cheapestPath(line, states, habits(line, draft));

  const out: PlacedNote[] = Array(notes.length);
  path.forEach(({ string, fret }, i) => {
    const pitch = Math.round(line[i].midi);
    out[order[i]] = { ...line[i], string, fret, playable: pitch >= lowest && pitch <= highest };
  });
  return out;
}

/** `extra` adds a cost per string for each note. */
function cheapestPath(line: BassNote[], states: State[][], extra?: number[][]): State[] {
  const price = (i: number, s: State) => s.cost + (extra ? extra[i][s.string] : 0);
  const from: Int16Array[] = [];
  let costs = states[0].map((s) => price(0, s));
  for (let i = 1; i < line.length; i++) {
    const before = states[i - 1];
    const hurry = hurryBetween(line[i - 1], line[i]);
    const samePitch = line[i - 1].midi === line[i].midi;
    const back = new Int16Array(states[i].length);
    costs = states[i].map((to, k) => {
      let best = Infinity;
      for (let j = 0; j < before.length; j++) {
        const c = costs[j] + moveCost(before[j], to, hurry, samePitch);
        if (c < best) {
          best = c;
          back[k] = j;
        }
      }
      return best + price(i, to);
    });
    from.push(back);
  }
  const path: State[] = Array(line.length);
  let at = costs.indexOf(Math.min(...costs));
  for (let i = line.length - 1; i >= 0; i--) {
    path[i] = states[i][at];
    if (i > 0) at = from[i - 1][at];
  }
  return path;
}

/** For each note, a cost for every string other than those the same pitch uses within eight notes. */
function habits(line: BassNote[], path: State[]): number[][] {
  return line.map((note, i) => {
    const votes = [0, 0, 0, 0, 0];
    let total = 0;
    for (let j = Math.max(0, i - 8); j <= Math.min(line.length - 1, i + 8); j++) {
      if (line[j].midi !== note.midi) continue;
      votes[path[j].string]++;
      total++;
    }
    return votes.map((v) => 0.8 * (1 - v / total));
  });
}

function hasOwnPosition(n: BassNote, strings: 4 | 5): n is BassNote & { string: number; fret: number } {
  const { string, fret } = n;
  return (
    Number.isInteger(string) && string! >= 0 && string! < strings &&
    Number.isInteger(fret) && fret! >= 0 && fret! <= MAX_FRET
  );
}
