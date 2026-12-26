import { describe, expect, it, vi } from "vitest";
import { warmChordModel } from "@/lib/analysis/chordModel";
import type { PreparedSong } from "@/lib/audio-source";
import type { SongInput } from "@/lib/types";
import { readNotes, readWav } from "./analyse";
import { needsFiveStrings, runImport, titleFromFile, type Deps, type Progress, type Request } from "./flow";

const create = vi.hoisted(() => vi.fn(async () => Promise.reject(new Error("offline"))));
vi.mock("onnxruntime-web", () => ({ env: { wasm: {} }, InferenceSession: { create } }));

const prepared = { duration: 30, device: "cpu", model: "m" } as PreparedSong;
const analysis = { bpm: 100, key: "G", beatsPerBar: 4, chart: "| G |", timings: [0], patterns: {}, confidence: { tempo: 1, chords: 1 }, sections: { from: "chords" as const } };

function deps(over: Partial<Deps> = {}) {
  return {
    prepareSong: vi.fn(async (_s, o) => {
      o?.onProgress?.({ stage: "separating", percent: 50 });
      return prepared;
    }),
    uploadSong: vi.fn(async () => ({ prepared, sha256: "c".repeat(64) })),
    draftFrom: vi.fn(async () => ({ analysis, notes: [] })),
    createSong: vi.fn(async (s: SongInput) => ({ ...s, id: "new", createdAt: "", updatedAt: "" })),
    warmChordModel: vi.fn(),
    ...over,
  } as Deps;
}

const request = (over: Partial<Request> = {}): Request => ({
  audio: { kind: "youtube", videoId: "dQw4w9WgXcQ" },
  beatsPerBar: 4,
  strings: 4,
  details: () => ({ title: " Song ", artist: "Band", artworkUrl: "", spotifyUrl: "" }),
  signal: new AbortController().signal,
  onProgress: () => {},
  ...over,
});

describe("runImport", () => {
  it("prepares, drafts and saves once", async () => {
    const d = deps();
    const seen: Progress[] = [];
    const song = await runImport(request({ onProgress: (p) => seen.push(p) }), d);
    expect(song).toMatchObject({ id: "new", title: "Song", originalKey: "G", duration: 30, strings: 4 });
    expect(seen.map((p) => p.step)).toEqual(["prepare", "separate", "save"]);
  });

  it("starts loading the chord finder before the helper finishes", async () => {
    let finish: (song: PreparedSong) => void = () => {};
    const d = deps({ prepareSong: vi.fn(() => new Promise<PreparedSong>((r) => (finish = r))) });
    const running = runImport(request(), d);
    expect(d.warmChordModel).toHaveBeenCalledTimes(1);
    expect(d.draftFrom).not.toHaveBeenCalled();
    finish(prepared);
    await running;
  });

  it("carries on when the early load fails, and leaves it to be tried again", async () => {
    const d = deps({ warmChordModel });
    await expect(runImport(request(), d)).resolves.toMatchObject({ id: "new" });
    await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 0));
    warmChordModel();
    await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(2));
  });

  it("saves an upload with the file's fingerprint and name", async () => {
    const song = await runImport(request({ audio: { kind: "file", file: new File(["x"], "Band - Tune.mp3") }, details: () => ({ title: "", artist: "", artworkUrl: "", spotifyUrl: "" }) }), deps());
    expect(song.source).toEqual({ kind: "upload", sha256: "c".repeat(64), fileName: "Band - Tune.mp3" });
    expect(song.title).toBe("Tune");
  });

  it("saves nothing when a step fails", async () => {
    const d = deps({ draftFrom: vi.fn(async () => Promise.reject(new Error("no"))) });
    await expect(runImport(request(), d)).rejects.toThrow("no");
    expect(d.createSong).not.toHaveBeenCalled();
  });

  it("saves nothing when cancelled during the draft", async () => {
    const stop = new AbortController();
    const d = deps({
      draftFrom: vi.fn(async () => {
        stop.abort();
        return { analysis, notes: [] };
      }),
    });
    await expect(runImport(request({ signal: stop.signal }), d)).rejects.toMatchObject({ name: "AbortError" });
    expect(d.createSong).not.toHaveBeenCalled();
  });
});

describe("import helpers", () => {
  it("reads a title and artist from a file name", () => {
    expect(titleFromFile("03. The_Low - Walking Line.flac")).toEqual({ artist: "The Low", title: "Walking Line" });
    expect(titleFromFile("demo.mp3")).toEqual({ artist: "", title: "demo" });
  });

  it("suggests five strings only below low E", () => {
    expect(needsFiveStrings([{ midi: 28 }])).toBe(false);
    expect(needsFiveStrings([{ midi: 27 }])).toBe(true);
  });

  it("gives notes stable, distinct ids", () => {
    const bytes = new TextEncoder().encode(JSON.stringify({ notes: [{ start: 1, end: 2, midi: 30, confidence: 1 }, { start: 1, end: 2, midi: 30, confidence: 1 }] }));
    expect(readNotes(bytes.buffer).map((n) => n.id)).toEqual(["n1000-30", "n1000-30x"]);
  });

  it("reads the helper's WAV files and refuses others", () => {
    const wav = new DataView(new ArrayBuffer(48));
    const text = (at: number, s: string) => [...s].forEach((c, i) => wav.setUint8(at + i, c.charCodeAt(0)));
    text(0, "RIFF");
    text(8, "WAVEfmt ");
    wav.setUint32(16, 16, true);
    wav.setUint16(20, 1, true);
    wav.setUint16(22, 1, true);
    wav.setUint32(24, 22050, true);
    wav.setUint16(34, 16, true);
    text(36, "data");
    wav.setUint32(40, 4, true);
    wav.setInt16(44, 16384, true);
    expect([...readWav(wav.buffer)]).toEqual([0.5, 0]);
    expect(() => readWav(new ArrayBuffer(20))).toThrow();
  });
});
