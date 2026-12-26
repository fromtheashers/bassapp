import { describe, expect, it } from "vitest";
import { fillEvents, songTime, Timeline, type Stretch } from "./timeline";

const at = (over: Partial<Stretch> = {}): Stretch => ({ at: 10, from: 4, rate: 1, loop: null, ...over });

describe("position", () => {
  it("waits at the start until the stretch begins, then runs at its speed", () => {
    expect(songTime(at({ rate: 0.6 }), 9)).toBe(4);
    expect(songTime(at({ rate: 0.6 }), 20)).toBeCloseTo(10);
  });

  it("stays put while paused, before anything has played", () => {
    expect(new Timeline().at(123)).toBe(0);
  });

  it("goes round a loop, however many times", () => {
    const s = at({ from: 5, rate: 0.5, loop: { start: 4, end: 6 } });
    expect(songTime(s, 11.9)).toBeCloseTo(5.95);
    expect(songTime(s, 12)).toBeCloseTo(4);
    expect(songTime(s, 10 + 2 * 0.5 + 4 * 25 + 1.5)).toBeCloseTo(4.25);
  });

  it("doesn't pull a position past the loop back into it", () => {
    expect(songTime(at({ from: 8, loop: { start: 4, end: 6 } }), 11)).toBe(9);
  });

  it("switches at the planned moment, and a new plan replaces one not heard yet", () => {
    const t = new Timeline();
    t.reset(at({ at: 0, from: 0 }));
    t.push(at({ at: 5, from: 50 }));
    t.push(at({ at: 4, from: 30, rate: 0.5 }));
    expect(t.at(3.9)).toBeCloseTo(3.9);
    expect(t.at(6)).toBeCloseTo(31);
    t.prune(5);
    expect(t.at(5)).toBeCloseTo(30.5);
  });
});

describe("fills", () => {
  const fill = { start: 6, end: 7, notes: [{ start: 6, end: 6.5, midi: 40 }, { start: 6.5, end: 7, midi: 42 }] };

  it("turns the bass down for the fill and times its notes to the speed", () => {
    const e = fillEvents(at({ rate: 0.5 }), [fill], 10, 20, true);
    expect(e).toEqual([
      { at: 10, type: "duck", on: false },
      { at: 14, type: "duck", on: true },
      { at: 14, type: "note", midi: 40, seconds: 1 },
      { at: 15, type: "note", midi: 42, seconds: 1 },
      { at: 16, type: "duck", on: false },
    ]);
  });

  it("starting inside a fill keeps the bass down and plays what is left", () => {
    const e = fillEvents(at({ from: 6.2 }), [fill], 10, 20, true);
    expect(e.map((x) => x.type)).toEqual(["duck", "note", "duck"]);
    expect(e[0]).toMatchObject({ at: 10, on: true });
  });

  it("repeats in a loop that ends with the fill", () => {
    const e = fillEvents(at({ from: 5, loop: { start: 5, end: 7 } }), [fill], 10, 15.9, true);
    const notes = e.filter((x) => x.type === "note").map((x) => x.at);
    expect(notes).toEqual([11, 11.5, 13, 13.5, 15, 15.5].map((x) => expect.closeTo(x, 6)));
    // After each time round the bass is back up.
    const down = (t: number) => e.filter((x) => x.type === "duck" && x.at <= t + 1e-9).at(-1);
    expect(down(12.5)).toMatchObject({ on: false });
    expect(down(13.2)).toMatchObject({ on: true });
  });

  it("plays each note once however the time is cut up", () => {
    const s = at({ from: 5, rate: 0.7, loop: { start: 5, end: 7 } });
    const all = fillEvents(s, [fill], 10, 40, false).filter((x) => x.type === "note");
    const cut = [];
    for (let t = 10; t < 39.99; t += 0.1) cut.push(...fillEvents(s, [fill], t, Math.min(40, t + 0.1), false).filter((x) => x.type === "note"));
    expect(cut.length).toBe(all.length);
  });
});
