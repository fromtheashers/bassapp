// The editor's unsaved copy, and what "Draft again" changes.
import type { Draft } from "../import/analyse";
import { parseChart } from "@/lib/music/chart";
import type { Song, SongInput, SongSource } from "@/lib/types";
import { keepCorrections, remapTimings, restring } from "./remap";

export function inputOf(song: Song): SongInput {
  const input: Partial<Song> = { ...song };
  delete input.id;
  delete input.createdAt;
  delete input.updatedAt;
  return input as SongInput;
}

/** Changes the chart text, keeping each chord change's time. `base` is the last chart that read cleanly. */
export function withChart(base: SongInput, next: SongInput): SongInput {
  const before = parseChart(base.chart, base.beatsPerBar);
  const after = parseChart(next.chart, next.beatsPerBar);
  return { ...next, timings: remapTimings(before, base.timings, after, next.beatsPerBar, next.bpm) };
}

export const withStrings = (d: SongInput, strings: 4 | 5): SongInput => ({ ...d, strings, bassNotes: restring(d.bassNotes, d.strings, strings) });

/** A new draft from the audio. The title, your notes and your corrected bass notes stay. */
export function redrafted(d: SongInput, { analysis, notes }: Draft, source: SongSource, duration: number): SongInput {
  return {
    ...d,
    source,
    duration,
    originalKey: analysis.key,
    bpm: analysis.bpm,
    chart: analysis.chart,
    timings: analysis.timings,
    patterns: analysis.patterns,
    bassNotes: keepCorrections(d.bassNotes, notes),
  };
}
