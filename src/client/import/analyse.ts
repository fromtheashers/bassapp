// Drafts the chart from the helper's two tracks, in this browser, as guitar-app does.
import { analyzeAudio, type AnalysisResult } from "@/lib/analysis/analyze";
import { chordProbabilities, type ChordProbs } from "@/lib/analysis/chordModel";
import { cqtFrames } from "@/lib/analysis/cqt";
import type { PreparedSong } from "@/lib/audio-source";
import type { BassNote } from "@/lib/types";

export const SAMPLE_RATE = 22050;

/** The samples of a 16-bit mono WAV file at 22,050 Hz, which is what the helper sends. */
export function readWav(buffer: ArrayBuffer): Float32Array {
  const view = new DataView(buffer);
  const tag = (at: number) => String.fromCharCode(...new Uint8Array(buffer, at, 4));
  const bad = () => new Error("The helper sent audio this page can't read. Update the helper, then try again.");
  if (view.byteLength < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") throw bad();
  let fits = false;
  for (let at = 12; at + 8 <= view.byteLength; ) {
    const size = view.getUint32(at + 4, true);
    if (tag(at) === "fmt ")
      fits = view.getUint16(at + 8, true) === 1 && view.getUint16(at + 10, true) === 1 && view.getUint32(at + 12, true) === SAMPLE_RATE && view.getUint16(at + 22, true) === 16;
    if (tag(at) === "data") {
      if (!fits) throw bad();
      const count = Math.floor(Math.min(size, view.byteLength - at - 8) / 2);
      const out = new Float32Array(count);
      for (let i = 0; i < count; i++) out[i] = view.getInt16(at + 8 + 2 * i, true) / 32768;
      return out;
    }
    at += 8 + size + (size % 2);
  }
  throw bad();
}

/** The helper's notes, each given an id that stays the same if the song is prepared again. */
export function readNotes(buffer: ArrayBuffer): BassNote[] {
  const data = JSON.parse(new TextDecoder().decode(buffer)) as { notes?: Omit<BassNote, "id">[] };
  const seen = new Set<string>();
  return (data.notes ?? []).slice(0, 5000).map((n) => {
    let id = `n${Math.round(n.start * 1000)}-${n.midi}`;
    while (seen.has(id)) id += "x";
    seen.add(id);
    return { id, start: n.start, end: n.end, midi: n.midi, confidence: n.confidence };
  });
}

export interface Draft {
  analysis: AnalysisResult;
  notes: BassNote[];
}

export interface DraftProgress {
  label: string;
  percent: number;
}

/** Fetches the three files and works out chords, beats, sections and key. Stops when `signal` is aborted. */
export async function draftFrom(song: PreparedSong, beatsPerBar: number, signal: AbortSignal, onProgress: (p: DraftProgress) => void): Promise<Draft> {
  const tell = (label: string, fraction: number) => {
    signal.throwIfAborted();
    onProgress({ label, percent: Math.round(100 * Math.min(1, fraction)) });
  };
  const names = ["harmony.wav", "drums.wav", "bass-notes.json"];
  const got: ArrayBuffer[] = [];
  for (const [i, name] of names.entries()) {
    tell("Bringing the song to this device", i / names.length);
    got.push(await song.file(name, { signal, onBytes: (loaded, total) => tell("Bringing the song to this device", (i + (total ? loaded / total : 0)) / names.length) }));
  }
  const instruments = readWav(got[0]);
  const drums = readWav(got[1]);
  const notes = readNotes(got[2]);
  const samples = new Float32Array(Math.max(instruments.length, drums.length));
  for (let i = 0; i < samples.length; i++) samples[i] = (instruments[i] ?? 0) + (drums[i] ?? 0);

  // The trained chord model does the chords; if it can't load, the built-in engine still drafts.
  let chordProbs: ChordProbs | undefined;
  try {
    tell("Loading the chord finder", 0.02);
    const frames = await cqtFrames(instruments, () => new Promise((r) => setTimeout(r, 0)));
    tell("Finding the chords", 0.15);
    chordProbs = await chordProbabilities(frames, (f) => tell("Finding the chords", 0.15 + 0.35 * f));
  } catch (e) {
    signal.throwIfAborted();
    console.warn("Chord model unavailable, using the built-in engine:", e);
  }
  const base = chordProbs ? 0.5 : 0.1;
  const analysis = await analyzeAudio(samples, {
    beatsPerBar,
    chordProbs,
    stems: { instruments, drums },
    onProgress: (fraction, stage) => tell(stage, base + (1 - base) * fraction),
  });
  signal.throwIfAborted();
  return { analysis, notes };
}
