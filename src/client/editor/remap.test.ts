import { describe, expect, it } from "vitest";
import { parseChart } from "@/lib/music/chart";
import type { BassNote } from "@/lib/types";
import { keepCorrections, remapTimings, restring } from "./remap";

const remap = (before: string, timings: (number | null)[], after: string, bpm = 120) => remapTimings(parseChart(before, 4), timings, parseChart(after, 4), 4, bpm);

describe("remapTimings", () => {
  const chart = "| C | G | Am | F |";
  const times = [0, 2.1, 3.9, 6];

  it("keeps every time when nothing changes, and through a new section name", () => {
    expect(remap(chart, times, chart)).toEqual(times);
    expect(remap(chart, times, `[Verse]\n${chart}`)).toEqual(times);
  });

  it("keeps the old time of a chord replaced by another", () => {
    expect(remap(chart, times, "| C | G7 | Am | F |")).toEqual(times);
  });

  it("places an added chord between its neighbours by beat", () => {
    expect(remap(chart, times, "| C | G D | Am | F |")).toEqual([0, 2.1, 3, 3.9, 6]);
  });

  it("drops the time of a removed chord and keeps the rest", () => {
    expect(remap(chart, times, "| C | Am | F |")).toEqual([0, 3.9, 6]);
  });

  it("carries on by the tempo past either end", () => {
    expect(remap("| C | G |", [2, 4], "| F | C | G | Am |")).toEqual([0, 2, 4, 6]);
    expect(remap("| C |", [1], "| C | G |", 0)).toEqual([1, null]);
  });

  it("stays in step through repeats", () => {
    expect(remap("| C | G | C | G |", [0, 1, 2, 3], "| C | G | F | C | G |")).toEqual([0, 1, 1.5, 2, 3]);
  });
});

const note = (id: string, start: number, over: Partial<BassNote> = {}): BassNote => ({ id, start, end: start + 1, midi: 33, confidence: 1, ...over });

describe("corrected bass notes", () => {
  it("moves positions with the string count and never drops a note", () => {
    const five = restring([note("a", 0, { string: 0, fret: 5 })], 4, 5);
    expect(five[0]).toMatchObject({ string: 1, fret: 5 });
    expect(restring(five, 5, 4)[0]).toMatchObject({ string: 0 });
    const low = restring([note("b", 0, { string: 0, fret: 1 })], 5, 4);
    expect(low).toHaveLength(1);
    expect(low[0]).not.toHaveProperty("string");
    expect(low[0]).not.toHaveProperty("fret");
    expect(low[0].edited).toBeUndefined();
    expect(restring([note("c", 0, { string: 0, fret: 1, edited: true })], 5, 4)[0].edited).toBe(true);
  });

  it("puts corrections back over a new draft", () => {
    const mine = note("mine", 1, { midi: 40, edited: true });
    const out = keepCorrections([note("x", 0), mine], [note("n0", 0), note("n1", 1.1), note("n2", 3)]);
    expect(out.map((n) => n.id)).toEqual(["n0", "mine", "n2"]);
  });
});
