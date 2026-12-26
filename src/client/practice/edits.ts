// Corrections to the bass line. Each takes the song's notes and returns new ones; a note
// the user has touched is marked, so the app never doubts or replaces it again.
import { openStrings, positionsFor, type PlacedNote } from "@/lib/bass";
import type { BassNote } from "@/lib/types";

export const TOP_FRET = 20;
/** How far one press moves a note's start or end, in seconds. */
export const NUDGE = 0.03;
const SHORTEST = 0.05;

const inOrder = (notes: BassNote[]) => [...notes].sort((a, b) => a.start - b.start);
const replace = (notes: BassNote[], id: string, change: Partial<BassNote>) =>
  notes.map((n) => (n.id === id ? { ...n, ...change, edited: true } : n));

/** Another string at the same pitch where that exists, otherwise the same fret. */
export function moveString(notes: BassNote[], note: PlacedNote, string: number, strings: 4 | 5): BassNote[] {
  const open = openStrings(strings)[string];
  const fret = note.midi - open;
  const fits = Number.isInteger(fret) && fret >= 0 && fret <= TOP_FRET;
  return replace(notes, note.id, fits ? { string, fret } : { string, fret: note.fret, midi: open + note.fret });
}

export function setFret(notes: BassNote[], note: PlacedNote, fret: number, strings: 4 | 5): BassNote[] {
  const f = Math.min(TOP_FRET, Math.max(0, fret));
  return replace(notes, note.id, { string: note.string, fret: f, midi: openStrings(strings)[note.string] + f });
}

/** The same note an octave up or down, as near to the hand as it can be. Null when this bass doesn't have it. */
export function byOctave(notes: BassNote[], note: PlacedNote, by: 1 | -1, strings: 4 | 5): BassNote[] | null {
  // From the pitch on screen, which for a note outside the bass's range is not the one that was heard.
  const midi = openStrings(strings)[note.string] + note.fret + 12 * by;
  const [best] = positionsFor(midi, strings).sort((a, b) => Math.abs(a.fret - note.fret) - Math.abs(b.fret - note.fret));
  return best ? replace(notes, note.id, { midi, ...best }) : null;
}

/** Moves the start. The note before gives way, but the two never swap places. */
export function moveStart(notes: BassNote[], note: PlacedNote, by: number): BassNote[] {
  const list = inOrder(notes);
  const before = list[list.findIndex((n) => n.id === note.id) - 1];
  const start = Math.max(before ? before.start + SHORTEST : 0, Math.min(note.end - SHORTEST, note.start + by));
  const moved = replace(list, note.id, { start });
  return before && before.end > start ? moved.map((n) => (n.id === before.id ? { ...n, end: start } : n)) : moved;
}

export function moveEnd(notes: BassNote[], note: PlacedNote, by: number): BassNote[] {
  const list = inOrder(notes);
  const after = list[list.findIndex((n) => n.id === note.id) + 1];
  const latest = after ? Math.max(after.start, note.end) : Infinity;
  return replace(list, note.id, { end: Math.min(latest, Math.max(note.start + SHORTEST, note.end + by)) });
}

export const remove = (notes: BassNote[], id: string) => notes.filter((n) => n.id !== id);

/**
 * Adds a note after `after`, or at `time` when there is none. It copies the pitch and lasts
 * `length` seconds, less if the next note comes sooner. With no room at all, the two share.
 */
export function add(notes: BassNote[], after: PlacedNote | null, time: number, length: number, strings: 4 | 5, id: string): BassNote[] {
  const list = inOrder(notes);
  let start = after ? after.end : time;
  const next = list.find((n) => n.start > (after ? after.start : start) + 1e-6);
  let out = list;
  if (after && next && next.start - start < 2 * SHORTEST) {
    start = (after.start + after.end) / 2;
    out = list.map((n) => (n.id === after.id ? { ...n, end: start } : n));
  }
  const end = Math.max(start + SHORTEST, Math.min(start + length, next?.start ?? Infinity));
  const string = after?.string ?? strings - 4;
  const fret = after?.fret ?? 0;
  return inOrder([...out, { id, start, end, midi: openStrings(strings)[string] + fret, string, fret, confidence: 1, edited: true }]);
}
