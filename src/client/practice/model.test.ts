import { describe, expect, it } from "vitest";
import { suggestFills } from "@/lib/bass";
import type { BassNote, Song } from "@/lib/types";
import { beatAt, buildModel, clock, fretRange, momentAt, offNeckWords } from "./model";

const note = (start: number, midi: number, more: Partial<BassNote> = {}): BassNote => ({ id: `n${start}`, start, end: start + 0.45, midi, confidence: 0.9, ...more });
/** Two sections of two bars, half a second a beat, starting at 1 second. */
const song = (over: Partial<Song> = {}): Song => ({
  id: "s", title: "T", artist: "", source: { kind: "youtube", videoId: "x" }, artworkUrl: "", spotifyUrl: "",
  originalKey: "G", bpm: 120, beatsPerBar: 4, chart: "[Verse]\n| G | C |\n[Chorus]\n| D | G |", timings: [1, 3, 5, 7], patterns: {},
  bassNotes: Array.from({ length: 16 }, (_, i) => note(1 + i / 2, 31 + (i % 3))), strings: 4, notes: "", duration: 10, createdAt: "", updatedAt: "",
  ...over,
});

describe("the moment", () => {
  const m = buildModel(song(), []);
  it("finds the note, bar and section at a time", () => {
    expect(momentAt(m, 5.2)).toEqual({ note: 8, next: 9, bar: 2, section: 1 });
    expect(m.sections.map((s) => [s.label, s.start, s.end])).toEqual([["Verse", 1, 5], ["Chorus", 5, 9]]);
  });
  it("starts in the first bar and ends in the last, with no note to play before or after", () => {
    expect(momentAt(m, 0)).toEqual({ note: -1, next: 0, bar: 0, section: 0 });
    expect(momentAt(m, 9.9)).toEqual({ note: -1, next: -1, bar: 3, section: 1 });
  });
  it("holds a note over a short gap but calls a long one a rest", () => {
    const gaps = buildModel(song({ bassNotes: [note(1, 31), note(1.7, 31), note(4, 31)] }), []);
    expect(momentAt(gaps, 1.6).note).toBe(0);
    expect(momentAt(gaps, 3)).toMatchObject({ note: -1, next: 2 });
  });
  it("counts beats inside bars and evenly beyond them", () => {
    expect(beatAt(m.beats, 5.25)).toBeCloseTo(8.5);
    expect(beatAt(m.beats, 0)).toBeCloseTo(-2);
    expect(beatAt(m.beats, 10)).toBeCloseTo(18);
  });
});

it("a fill takes the place of the notes in its span, and nothing else", () => {
  const s = song();
  for (const level of ["easy", "medium", "advanced"] as const) {
    const fills = suggestFills(s, level);
    expect(fills).toHaveLength(1);
    const m = buildModel(s, fills);
    const inside = m.notes.filter((n) => n.start >= fills[0].start - 1e-6 && n.start < fills[0].end - 1e-6);
    expect(inside.every((n) => n.fill)).toBe(true);
    expect(inside).toHaveLength(fills[0].notes.length);
    expect(m.notes.filter((n) => !n.fill)).toHaveLength(s.bassNotes.filter((n) => n.start < fills[0].start - 0.01 || n.start >= fills[0].end - 0.01).length);
  }
});

it("opens songs without chord times, notes, or either", () => {
  const untimed = buildModel(song({ timings: [null, null, null, null] }), []);
  expect(untimed.bars).toEqual([]);
  expect(momentAt(untimed, 1.2)).toEqual({ note: 0, next: 1, bar: -1, section: -1 });
  const bare = buildModel(song({ timings: [], chart: "", bassNotes: [], bpm: 0, duration: 0 }), []);
  expect(momentAt(bare, 3)).toEqual({ note: -1, next: -1, bar: -1, section: -1 });
  expect(fretRange(bare, momentAt(bare, 0), 12)).toEqual([0, 12]);
});

it("moves the neck up only while a higher note is near", () => {
  const long = song({ chart: "[A]\n| G | G | G | G | G | G |", timings: [1, 3, 5, 7, 9, 11], duration: 13, bassNotes: [note(1, 43, { string: 0, fret: 15 }), note(9, 31)] });
  const m = buildModel(long, []);
  expect(fretRange(m, momentAt(m, 1), 12)).toEqual([3, 15]);
  expect(fretRange(m, momentAt(m, 9), 12)).toEqual([0, 12]);
  expect(fretRange(m, momentAt(m, 1), 7)).toEqual([8, 15]);
});

it("doubts only what it isn't sure of, and says when a note isn't on this bass", () => {
  const m = buildModel(song({ bassNotes: [note(1, 31, { confidence: 0.3 }), note(2, 31, { confidence: 0.3, edited: true }), note(3, 24), note(4, 70)] }), []);
  expect(m.notes.map((n) => n.unsure)).toEqual([true, false, false, false]);
  expect(m.notes.map((n) => offNeckWords(m, n))).toEqual(["", "", "Too low for this bass, so play it higher", "Too high for this bass, so play it lower"]);
});

it("writes times", () => expect([clock(0), clock(75.9), clock(-3)]).toEqual(["0:00", "1:15", "0:00"]));
