import { describe, expect, it } from "vitest";
import { chordTones, keyName, mod12, parseChord, parseKey, relativeMajor } from "@/lib/music/chords";
import type { BassNote, Song } from "@/lib/types";
import { openStrings, songBars, suggestFills, type Fill, type FillLevel } from "./index";

const LEVELS: FillLevel[] = ["easy", "medium", "advanced"];

function makeSong(chart: string, over: Partial<Song> = {}): Song {
  const song: Song = {
    id: "song-1", title: "", artist: "", source: { kind: "youtube", videoId: "x" }, artworkUrl: "", spotifyUrl: "",
    originalKey: "C", bpm: 100, beatsPerBar: 4, chart, timings: [0], patterns: {}, bassNotes: [], strings: 4,
    notes: "", duration: 0, createdAt: "", updatedAt: "", ...over,
  };
  // Without timings of its own, every chord change gets the time the tempo gives it.
  if (!over.timings) song.timings = songBars(song).flatMap((b) => b.chords.map((c) => c.start));
  return song;
}

function random(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const at = (tonic: number, steps: number) => NAMES[mod12(tonic + steps)];

/** A song in any key with 7ths, sus, dim, slash and borrowed chords, drifting time, and maybe a bass line. */
function randomSong(n: number): Song {
  const r = random(n * 7919 + 1);
  const pick = <T>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const tonic = n % 12;
  const minor = Math.floor(n / 12) % 2 === 1;
  const beatsPerBar = [4, 3, 6][Math.floor(n / 24) % 3];
  const t = tonic;
  const chords = minor
    ? [at(t, 0) + "m", at(t, 3), at(t, 5) + "m7", at(t, 7) + "7", at(t, 8) + "maj7", at(t, 10), at(t, 2) + "dim", at(t, 2) + "m7b5", `${at(t, 10)}/${at(t, 2)}`, at(t, 7) + "sus4"]
    : [at(t, 0), at(t, 2) + "m7", at(t, 4) + "m", at(t, 5) + "add9", at(t, 7) + "7", at(t, 9) + "m", at(t, 11) + "dim", at(t, 7) + "sus4", `${at(t, 0)}/${at(t, 4)}`, `${at(t, 5)}/${at(t, 7)}`, at(t, 10), at(t, 2) + "7", at(t, 6) + "dim7", at(t, 0) + "aug"];
  const bar = () => {
    if (r() < 0.6) return pick(chords);
    if (r() < 0.5) return `${pick(chords)} ${pick(chords)}`;
    return [pick(chords), ...Array(beatsPerBar - 2).fill("."), pick(chords)].join(" ");
  };
  const sections = Array.from({ length: 2 + Math.floor(r() * 5) }, (_, i) => `[Part ${i}]\n| ${Array.from({ length: 1 + Math.floor(r() * 4) }, bar).join(" | ")} |`);
  const song = makeSong(sections.join("\n"), {
    id: `song-${n}`, originalKey: keyName({ tonic, minor }), beatsPerBar, strings: r() < 0.5 ? 5 : 4,
    bpm: beatsPerBar === 6 ? 40 + Math.floor(r() * 40) : 60 + Math.floor(r() * 140),
  });
  // Drift, by up to a tenth of a beat each time.
  let late = 0;
  const beat = (60 / song.bpm) / (beatsPerBar === 6 ? 3 : 1);
  song.timings = song.timings.map((x) => x! + (late += r() * 0.1 * beat));
  if (r() < 0.5) {
    const low = openStrings(song.strings)[0];
    song.bassNotes = songBars(song).flatMap((b) =>
      b.chords.map((c, k): BassNote => {
        const chord = parseChord(c.symbol!)!;
        const pc = chord.bass ?? chord.root;
        return { id: `${b.index}-${k}`, start: c.start, end: c.end, midi: low + mod12(pc - low) + (r() < 0.3 ? 12 : 0), confidence: 1 };
      }),
    );
  }
  return song;
}

/** Everything acceptance asks of a fill, checked from the song alone. */
function check(song: Song, fill: Fill) {
  const bars = songBars(song);
  const bar = bars[fill.bar];
  const next = bars[fill.bar + 1];
  expect(next.section).toBe(bar.section + 1);

  // Fits exactly in the last one or two beats, note after note.
  expect([bar.beats.at(-1), bar.beats.at(-2)]).toContain(fill.start);
  expect(fill.end).toBe(bar.end);
  expect(fill.notes[0].start).toBe(fill.start);
  expect(fill.notes.at(-1)!.end).toBe(fill.end);
  fill.notes.forEach((n, i) => {
    expect(n.end).toBeGreaterThan(n.start);
    if (i > 0) expect(n.start).toBe(fill.notes[i - 1].end);
  });

  // Playable, and the position sounds the note.
  const open = openStrings(song.strings);
  for (const n of fill.notes) {
    expect(n.playable).toBe(true);
    expect(n.fret).toBeGreaterThanOrEqual(0);
    expect(n.fret).toBeLessThanOrEqual(12);
    expect(open[n.string] + n.fret).toBe(n.midi);
  }

  // Chord or scale notes, except a half step into the next chord as the last note.
  const now = parseChord(bar.chords.at(-1)!.symbol!)!;
  const then = parseChord(next.chords[0].symbol!)!;
  const tonic = relativeMajor(parseKey(song.originalKey)!);
  const fits = new Set([...chordTones(now), ...[0, 2, 4, 5, 7, 9, 11].map((i) => mod12(tonic + i))]);
  const landing = then.bass ?? then.root;
  const last = fill.notes.at(-1)!;
  for (const n of fill.notes) {
    const halfStep = n === last && [1, 11].includes(mod12(n.midi - landing));
    expect(fits.has(mod12(n.midi)) || halfStep).toBe(true);
  }
  // Ends next to the next chord's bass note, on its octave, or on its fifth.
  expect([1, 2, 10, 11, 0, 7]).toContain(mod12(last.midi - landing));

  expect(fill.name.split(" ").length).toBeLessThanOrEqual(5);
  expect(fill.why).toMatch(/^[A-Z][^.!?]*\.$/);
}

const pitches = (f: Fill) => f.notes.map((n) => n.midi);

describe("suggestFills", () => {
  it("keeps every rule over 720 songs: all keys, major and minor, 4/4, 3/4 and 6/8, uneven time", () => {
    for (let n = 0; n < 720; n++) {
      const song = randomSong(n);
      const bars = songBars(song);
      const joins = bars.filter((b, i) => bars[i + 1] && bars[i + 1].section !== b.section).map((b) => b.index);
      for (const level of LEVELS) {
        const fills = suggestFills(song, level);
        expect(fills.map((f) => f.bar)).toEqual(joins);
        for (const f of fills) check(song, f);
      }
    }
  }, 30_000);

  it("lies under one hand position, mostly on the E and A strings", () => {
    let fills = 0;
    let notes = 0;
    let low = 0;
    for (let n = 0; n < 240; n++) {
      const song = randomSong(n);
      for (const level of LEVELS) {
        for (const f of suggestFills(song, level)) {
          fills++;
          const frets = f.notes.map((x) => x.fret).filter(Boolean);
          expect(Math.max(0, ...frets) - Math.min(99, ...frets)).toBeLessThanOrEqual(3);
          // An open string only next to the shapes it belongs to.
          if (frets.length < f.notes.length) expect(Math.max(0, ...frets)).toBeLessThanOrEqual(5);
          notes += f.notes.length;
          low += f.notes.filter((x) => x.string === song.strings - 4 || x.string === song.strings - 3).length;
        }
      }
    }
    expect(fills).toBeGreaterThan(1000);
    expect(low / notes).toBeGreaterThan(0.75);
  }, 30_000);

  const CHART = "[Verse]\n| C | Am | F | G |\n[Chorus]\n| C | G | Am | F |\n[Verse]\n| C | Am | F | G |\n[Chorus]\n| C | G | Am | F |\n[Bridge]\n| C | G |\n[Chorus]\n| C | F |";

  it("gives the same fills for the same song and level", () => {
    for (const level of LEVELS) {
      expect(suggestFills(makeSong(CHART), level)).toEqual(suggestFills(makeSong(CHART), level));
    }
  });

  it("doesn't repeat one lick through a song", () => {
    for (const level of LEVELS) {
      const names = suggestFills(makeSong(CHART), level).map((f) => f.name);
      expect(names).toHaveLength(5);
      expect(new Set(names).size).toBeGreaterThanOrEqual(3);
      names.slice(1).forEach((name, i) => expect(name).not.toBe(names[i]));
    }
  });

  it("gets busier with the level", () => {
    const shortest = (level: FillLevel) => {
      const song = makeSong(CHART, { bpm: 60 });
      return Math.min(...suggestFills(song, level).flatMap((f) => f.notes.map((n) => n.end - n.start)));
    };
    expect(shortest("easy")).toBeCloseTo(0.5);
    expect(shortest("medium")).toBeCloseTo(0.5);
    expect(shortest("advanced")).toBeCloseTo(0.25);
    // Sixteenths at 200 beats a minute would be 0.075 s each.
    const fast = suggestFills(makeSong(CHART, { bpm: 200 }), "advanced");
    expect(Math.min(...fast.flatMap((f) => f.notes.map((n) => n.end - n.start)))).toBeCloseTo(0.15);
  });

  it("easy fills never leave the key", () => {
    const inC = [0, 2, 4, 5, 7, 9, 11];
    for (let i = 0; i < 40; i++) {
      for (const f of suggestFills(makeSong(CHART, { id: `s${i}` }), "easy")) for (const m of pitches(f)) expect(inC).toContain(m % 12);
    }
  });

  it("skips a section that ends untimed or silent, or leads into silence", () => {
    const bars = (chart: string, timings?: (number | null)[]) => suggestFills(makeSong(chart, timings && { timings }), "easy").map((f) => f.bar);
    expect(bars("[One]\n| C | G |\n[Two]\n| F | G |\n[Three]\n| C |")).toEqual([1, 3]);
    expect(bars("[One]\n| C | G |\n[Two]\n| F | G |\n[Three]\n| C |", [0, null, 4, 6, 8])).toEqual([3]);
    expect(bars("[One]\n| C | N.C. |\n[Two]\n| F | G N.C. |\n[Three]\n| C | G |\n[Four]\n| C |")).toEqual([5]);
    expect(bars("[One]\n| C | G |\n[Two]\n| N.C. | G |\n[Three]\n| C |")).toEqual([3]);
    expect(bars("[One]\n| C | G |\n[Two]\n| F |", [null, null, null])).toEqual([]);
    expect(bars("| C | G |")).toEqual([]);
  });

  it("uses one beat when the chord changes on the last beat", () => {
    const [f] = suggestFills(makeSong("[One]\n| C . . G |\n[Two]\n| C |", { bpm: 60 }), "medium");
    expect([f.start, f.end]).toEqual([3, 4]);
  });

  it("aims for the written bass note of a slash chord", () => {
    for (let i = 0; i < 20; i++) {
      const [f] = suggestFills(makeSong("[One]\n| F |\n[Two]\n| C/E |", { id: `s${i}` }), "medium");
      expect(f.name).toMatch(/ E$/);
    }
  });

  it("lands in the octave the song's bass line plays", () => {
    const note = (start: number, midi: number): BassNote => ({ id: `${start}`, start, end: start + 2.4, midi, confidence: 1 });
    for (let i = 0; i < 20; i++) {
      const [f] = suggestFills(makeSong("[One]\n| D |\n[Two]\n| G |", { id: `s${i}`, bassNotes: [note(0, 38), note(2.4, 43)] }), "easy");
      expect(Math.abs(pitches(f).at(-1)! - 43)).toBeLessThanOrEqual(7);
    }
  });
});
