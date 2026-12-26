import { expect, it } from "vitest";
import { placeNotes } from "@/lib/bass";
import type { BassNote } from "@/lib/types";
import { add, byOctave, moveEnd, moveStart, moveString, remove, setFret } from "./edits";

const line: BassNote[] = [
  { id: "a", start: 1, end: 2, midi: 33, confidence: 0.3 },
  { id: "b", start: 2, end: 2.5, midi: 36, confidence: 0.3 },
  { id: "c", start: 3, end: 4, midi: 38, confidence: 0.9 },
];
const placed = placeNotes(line, 4);
const [a, b, c] = placed;
const by = (list: BassNote[], id: string) => list.find((n) => n.id === id)!;

it("another string keeps the pitch when it can, otherwise the fret", () => {
  expect(by(moveString(line, b, 0, 4), "b")).toMatchObject({ string: 0, fret: 8, midi: 36, edited: true });
  expect(by(moveString(line, b, 3, 4), "b")).toMatchObject({ string: 3, fret: b.fret, midi: 43 + b.fret });
});

it("frets and octaves change the pitch, and stay on the neck", () => {
  expect(by(setFret(line, a, a.fret + 1, 4), "a").midi).toBe(34);
  expect(by(setFret(line, a, -1, 4), "a").fret).toBe(0);
  const up = by(byOctave(line, a, 1, 4)!, "a");
  expect(up.midi).toBe(45);
  expect(placeNotes([up], 4)[0]).toMatchObject({ string: up.string, fret: up.fret, playable: true });
  expect(byOctave(line, a, -1, 4)).toBeNull();
});

it("moving a start or end never swaps or swallows notes", () => {
  const early = moveStart(line, b, -0.3);
  expect(by(early, "b").start).toBeCloseTo(1.7);
  expect(by(early, "a").end).toBeCloseTo(1.7);
  expect(by(early, "a").edited).toBeUndefined();
  expect(by(moveStart(line, b, -5), "b").start).toBeCloseTo(1.05);
  expect(by(moveStart(line, b, 5), "b").start).toBeCloseTo(2.45);
  expect(by(moveEnd(line, b, 5), "b").end).toBe(3);
  expect(by(moveEnd(line, b, -5), "b").end).toBeCloseTo(2.05);
  expect(by(moveStart(line, a, -9), "a").start).toBe(0);
});

it("adds after a note, sharing when there is no room, and anywhere when none is chosen", () => {
  expect(by(add(line, b, 0, 0.25, 4, "x"), "x")).toMatchObject({ start: 2.5, end: 2.75, midi: 36, edited: true });
  const shared = add(line, a, 0, 0.25, 4, "x");
  expect(shared.map((n) => n.id)).toEqual(["a", "x", "b", "c"]);
  expect(by(shared, "a").end).toBe(1.5);
  expect(by(shared, "x")).toMatchObject({ start: 1.5, end: 1.75 });
  expect(add([], null, 7, 0.25, 5, "x")).toEqual([{ id: "x", start: 7, end: 7.25, midi: 28, string: 1, fret: 0, confidence: 1, edited: true }]);
  expect(by(add(line, c, 0, 0.5, 4, "x"), "x")).toMatchObject({ start: 4, end: 4.5 });
});

it("removes one note and leaves the rest untouched", () => {
  expect(remove(line, "b")).toEqual([line[0], line[2]]);
});
