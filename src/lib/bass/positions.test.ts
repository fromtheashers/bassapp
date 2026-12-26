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

  it("plays a root and fifth in one hand position", () => {
    expect(frets([31, 31, 38, 31, 36, 36, 43, 36])).toBe("E3 E3 D0 E3 A3 A3 G0 A3");
    expect(frets([32, 32, 39, 44, 37, 37, 44, 49])).toBe("E4 E4 A6 D6 A4 A4 D6 G6");
  });

  it("plays octaves in the two-strings-up, two-frets-up shape", () => {
    expect(frets(DISCO)).toBe("A0 G2 A0 G2 A0 G2 A0 G2 A5 G7 A5 G7 A5 G7 A5 G7 E3 D5 E3 D5 E3 D5 E3 D5 A3 G5 A3 G5 A3 G5 A2 G4");
  });

  it.each([["rock", ROCK, 0.25], ["walking", WALK, 0.5], ["disco", DISCO, 0.25]] as const)("makes no needless jump in the %s line", (_, midis, step) => {
    const placed = placeNotes(line([...midis], step), 4);
    placed.slice(1).forEach((n, i) => {
      const from = placed[i].fret;
      if (Math.abs(n.fret - from) <= 5) return;
      expect(positionsFor(n.midi, 4).some((p) => Math.abs(p.fret - from) <= 5)).toBe(false);
    });
    expect(Math.max(...placed.map((n) => n.fret))).toBeLessThanOrEqual(7);
  });

  it("keeps the user's position and moves the notes around it", () => {
    const notes = line([38, 40, 41, 43]);
    expect(frets([38, 40, 41, 43])).toBe("D0 D2 D3 G0");
    notes[1] = { ...notes[1], string: 0, fret: 12, edited: true };
    const placed = placeNotes(notes, 4);
    expect(placed[1]).toMatchObject({ string: 0, fret: 12, edited: true, playable: true });
    expect(placed.map((n) => n.fret)).toEqual([10, 12, 8, 5]);
  });

  it("replaces a position this bass doesn't have", () => {
    const [n] = placeNotes([{ ...line([43])[0], string: 4, fret: 0 }], 4);
    expect([n.string, n.fret]).toEqual([3, 0]);
  });

  it("moves the hand when there is time, not in a hurry", () => {
    const high = { string: 3, fret: 9 };
    const after = (gap: number) => {
      const [a, b] = line([52, 45]);
      return placeNotes([{ ...a, ...high }, { ...b, start: b.start + gap, end: b.end + gap }], 4)[1].fret;
    };
    expect(after(0)).toBe(7);
    expect(after(8)).toBe(2);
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
