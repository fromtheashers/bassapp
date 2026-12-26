import { describe, expect, it } from "vitest";
import { songBars, type SongBar } from "./index";

const song = (chart: string, timings: (number | null)[], over: { bpm?: number; beatsPerBar?: number; duration?: number; originalKey?: string } = {}) =>
  songBars({ originalKey: "C", beatsPerBar: 4, patterns: {}, bpm: 120, duration: 0, chart, timings, ...over });

const starts = (bars: SongBar[]) => bars.map((b) => Math.round(b.start * 1000) / 1000);

function expectSteady(bars: SongBar[]) {
  bars.forEach((b, i) => {
    expect(b.index).toBe(i);
    if (i > 0) expect(b.start).toBe(bars[i - 1].end);
    const marks = [...b.beats, b.end];
    expect(marks[0]).toBe(b.start);
    marks.slice(1).forEach((t, k) => expect(t).toBeGreaterThan(marks[k]));
    expect(b.chords[0].start).toBe(b.start);
    expect(b.chords[b.chords.length - 1].end).toBe(b.end);
    b.chords.slice(1).forEach((c, k) => expect(c.start).toBe(b.chords[k].end));
  });
}

describe("songBars", () => {
  it("uses the known times, chords and sections", () => {
    const bars = song("[Verse]\n| C | F G |\n[Chorus]\n| Am |", [1, 3.1, 4.1, 5]);
    expectSteady(bars);
    expect(starts(bars)).toEqual([1, 3.1, 5]);
    expect(bars[1]).toMatchObject({ section: 0, sectionLabel: "Verse", barInSection: 1, barsInSection: 2 });
    expect(bars[1].chords).toEqual([{ symbol: "F", start: 3.1, end: 4.1 }, { symbol: "G", start: 4.1, end: 5 }]);
    expect(bars[2]).toMatchObject({ section: 1, sectionLabel: "Chorus", barInSection: 0, end: 7 });
  });

  it("fills gaps evenly and carries on with the tempo at both ends", () => {
    const bars = song("| C | F | G | C | F | G |", [null, 3, null, null, 9.6, null]);
    expectSteady(bars);
    expect(starts(bars)).toEqual([1, 3, 5.2, 7.4, 9.6, 11.6]);
    expect(bars[5].end).toBeCloseTo(13.6);
  });

  it("squeezes the outer bars into the recording", () => {
    const bars = song("| C | F | G | C |", [null, 1, 3, null], { duration: 6.5 });
    expect(starts(bars)).toEqual([0, 1, 3, 4.75]);
    expect(bars[3].end).toBeCloseTo(6.5);
  });

  it.each([
    ["one far too late", [0, 2, 99, 6, 8, 10], [0, 2, 4, 6, 8, 10]],
    ["one going backwards", [0, 2, 4, 1, 8, 10], [0, 2, 4, 6, 8, 10]],
    ["two at the same time", [0, 2, 2, 6, 8, 10], [0, 2, 4, 6, 8, 10]],
    ["one past the end", [0, 2, 4, 6, 8, 500], [0, 2, 4, 6, 8, 10]],
  ])("survives a bad timing: %s", (_, timings, expected) => {
    const bars = song("| C | F | G | C | F | G |", timings, { duration: 14 });
    expectSteady(bars);
    expect(starts(bars)).toEqual(expected);
  });

  it("holds a chord through dots and empty bars, and keeps silence silent", () => {
    const bars = song("| C . . . | . . . . | . . G . | N.C. | . . . . |", [0, 5, 6]);
    expect(bars.map((b) => b.chords.map((c) => c.symbol))).toEqual([["C"], ["C"], ["C", "G"], [null], [null]]);
  });

  it("reads a 6/8 tempo as two pulses a bar, or six when the timings say so", () => {
    const pulses = song("| C | F | G |", [0, null, null], { bpm: 60, beatsPerBar: 6 });
    expect(starts(pulses)).toEqual([0, 2, 4]);
    expect(pulses[0].beats).toHaveLength(6);
    expect(song("| C | F | G |", [0, 2, null], { bpm: 180, beatsPerBar: 6 })[2].end).toBeCloseTo(6);
  });

  it("returns nothing when nothing is timed, and copes without a tempo", () => {
    expect(song("| C | F |", [null, null])).toEqual([]);
    expect(song("", [])).toEqual([]);
    expect(song("| C | F | G |", [0, 3, null], { bpm: 0 })[2].end).toBeCloseTo(9);
  });
});
