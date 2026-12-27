import { describe, expect, it } from "vitest";
import type { BassNote } from "@/lib/types";
import { openStrings, placeNotes, positionsFor } from "./index";

const line = (midis: number[], step = 0.25): BassNote[] =>
  midis.map((midi, i) => ({ id: `n${i}`, start: i * step, end: (i + 1) * step - 0.02, midi, confidence: 1 }));

/** "E3 A5": string name and fret, for four strings. */
const frets = (midis: number[], step?: number) => placeNotes(line(midis, step), 4).map((n) => "EADG"[n.string] + n.fret).join(" ");

const ROCK = [31, 31, 38, 31, 31, 31, 38, 31, 36, 36, 43, 36, 36, 36, 43, 36, 38, 38, 45, 38, 38, 38, 45, 38, 31, 31, 38, 31, 31, 38, 35, 31];
const WALK = [33, 36, 40, 41, 38, 41, 45, 44, 43, 41, 38, 35, 36, 40, 43, 42, 41, 45, 48, 44, 40, 44, 47, 46, 45, 43, 41, 40, 33, 35, 36, 37];
const DISCO = [33, 45, 33, 45, 33, 45, 33, 45, 38, 50, 38, 50, 38, 50, 38, 50, 31, 43, 31, 43, 31, 43, 31, 43, 36, 48, 36, 48, 36, 48, 35, 47];

describe("positions", () => {
  it("knows the open strings, lowest first", () => {
    expect(openStrings(4)).toEqual([28, 33, 38, 43]);
    expect(openStrings(5)).toEqual([23, 28, 33, 38, 43]);
  });

  it("lists every place to play a note", () => {
    expect(positionsFor(43, 4)).toEqual([{ string: 3, fret: 0 }, { string: 2, fret: 5 }, { string: 1, fret: 10 }, { string: 0, fret: 15 }]);
    expect(positionsFor(23, 5)).toEqual([{ string: 0, fret: 0 }]);
    expect(positionsFor(27, 4)).toEqual([]);
  });

  it.each([4, 5] as const)("places every note a %i-string bass has, and flags the rest", (strings) => {
    const open = openStrings(strings);
    const midis = Array.from({ length: 80 }, (_, i) => i + 5);
    const placed = placeNotes(line(midis), strings);
    expect(placed.map((n) => n.id)).toEqual(line(midis).map((n) => n.id));
    for (const n of placed) {
      expect(n.fret).toBeGreaterThanOrEqual(0);
      expect(n.fret).toBeLessThanOrEqual(20);
      expect(n.playable).toBe(n.midi >= open[0] && n.midi <= 63);
      const sounding = open[n.string] + n.fret;
      if (n.playable) expect(sounding).toBe(n.midi);
      else expect(Math.abs(sounding - n.midi) % 12).toBe(0);
    }
  });

  it("plays a root and fifth in one shape, not on the open strings", () => {
    expect(frets([31, 31, 38, 31, 36, 36, 43, 36])).toBe("E3 E3 A5 E3 A3 A3 D5 A3");
    expect(frets([32, 32, 39, 44, 37, 37, 44, 49])).toBe("E4 E4 A6 D6 A4 A4 D6 G6");
  });

  it("plays octaves in the two-strings-up, two-frets-up shape", () => {
    expect(frets(DISCO)).toBe("E5 D7 E5 D7 E5 D7 E5 D7 A5 G7 A5 G7 A5 G7 A5 G7 E3 D5 E3 D5 E3 D5 E3 D5 A3 G5 A3 G5 A3 G5 A2 G4");
  });

  it.each([["rock", ROCK, 0.25], ["walking", WALK, 0.5], ["disco", DISCO, 0.25]] as const)("makes no needless jump in the %s line", (_, midis, step) => {
    const placed = placeNotes(line([...midis], step), 4);
    placed.slice(1).forEach((n, i) => {
      const from = placed[i].fret;
      if (Math.abs(n.fret - from) <= 5) return;
      expect(positionsFor(n.midi, 4).some((p) => Math.abs(p.fret - from) <= 5)).toBe(false);
    });
    expect(Math.max(...placed.map((n) => n.fret))).toBeLessThanOrEqual(10);
  });

  it("keeps a phrase inside one four-fret shape", () => {
    // A walk through A minor, a major scale from G, and a high tune that used to live on the D and G strings.
    expect(frets([33, 36, 38, 40, 43, 40, 38, 36])).toBe("E5 E8 A5 A7 D5 A7 A5 E8");
    expect(frets([31, 33, 35, 36, 38, 40, 42, 43])).toBe("E3 A0 A2 A3 A5 D2 D4 D5");
    const high = placeNotes(line([34, 41, 43, 40, 46, 48, 46, 39, 41, 43, 34]), 5).map((n) => n.fret);
    expect([Math.min(...high), Math.max(...high)]).toEqual([5, 8]);
  });

  it("uses the E and A strings wherever they reach", () => {
    for (const strings of [4, 5] as const) {
      const [e, a] = [strings - 4, strings - 3];
      const placed = placeNotes(line([29, 31, 33, 35, 36, 38, 36, 35, 33, 31, 38, 36, 29]), strings);
      for (const n of placed) expect([e, a]).toContain(n.string);
    }
  });

  it("uses the low B only for notes below the E string", () => {
    const placed = placeNotes(line([23, 26, 28, 29, 31, 29, 28, 26, 23, 29, 29, 27]), 5);
    for (const n of placed) expect(n.string === 0).toBe(n.midi < 28);
  });

  it("moves the hand in the gap between two phrases", () => {
    // The C fits both the high phrase before it and the low one after it.
    const c = (gapBefore: number, gapAfter: number) => {
      const notes = line([46, 48, 51, 36, 29, 31, 29]).map((n, i) => {
        const late = (i > 2 ? gapBefore : 0) + (i > 3 ? gapAfter : 0);
        return { ...n, start: n.start + late, end: n.end + late };
      });
      const n = placeNotes(notes, 4)[3];
      return "EADG"[n.string] + n.fret;
    };
    expect(c(1, 0)).toBe("A3");
    expect(c(0, 1)).toBe("E8");
  });

  it("keeps the user's position and moves the notes around it", () => {
    const notes = line([38, 40, 41, 43]);
    expect(frets([38, 40, 41, 43])).toBe("A5 A7 A8 D5");
    notes[1] = { ...notes[1], string: 0, fret: 12, edited: true };
    const placed = placeNotes(notes, 4);
    expect(placed[1]).toMatchObject({ string: 0, fret: 12, edited: true, playable: true });
    expect(placed.map((n) => n.fret)).toEqual([10, 12, 8, 10]);
  });

  it("replaces a position this bass doesn't have", () => {
    const [n] = placeNotes([{ ...line([43])[0], string: 4, fret: 0 }], 4);
    expect([n.string, n.fret]).toEqual([2, 5]);
  });

  it("returns notes in the order given, even when it isn't time order", () => {
    const notes = line(ROCK);
    const straight = placeNotes(notes, 4);
    expect(placeNotes([...notes].reverse(), 4).reverse()).toEqual(straight);
    expect(placeNotes([], 4)).toEqual([]);
  });

  it("places 5,000 notes in under 100 ms", () => {
    const notes = line(Array.from({ length: 5000 }, (_, i) => 28 + ((i * 7 + (i >> 3)) % 24)));
    placeNotes(notes, 5);
    const times = [1, 2, 3].map(() => {
      const t = performance.now();
      placeNotes(notes, 5);
      return performance.now() - t;
    });
    expect(Math.min(...times)).toBeLessThan(100);
  });
});
