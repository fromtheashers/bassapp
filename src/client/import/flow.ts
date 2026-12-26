// One press of the button: prepare the song, draft the chart, save. Nothing is
// saved until everything before it has worked.
import { warmChordModel } from "@/lib/analysis/chordModel";
import { prepareSong, uploadSong, type PreparedSong, type Stage } from "@/lib/audio-source";
import type { Song, SongInput, SongSource } from "@/lib/types";
import { draftFrom } from "./analyse";
import { createSong } from "../shared/api";

export type Audio = { kind: "youtube"; videoId: string } | { kind: "file"; file: File };

/** What the person can type, read when it is time to save so late changes count. */
export interface Details {
  title: string;
  artist: string;
  artworkUrl: string;
  spotifyUrl: string;
}

export const STEPS = ["prepare", "separate", "listen", "draft", "save"] as const;
export type Step = (typeof STEPS)[number];

export interface Progress {
  step: Step;
  label: string;
  /** null when there is nothing to measure. */
  percent: number | null;
}

const HELPER_STEPS: Record<Stage, { step: Step; label: string }> = {
  waiting: { step: "prepare", label: "Waiting for your home computer" },
  fetching: { step: "prepare", label: "Getting the audio" },
  separating: { step: "separate", label: "Separating the bass" },
  listening: { step: "listen", label: "Finding the bass notes" },
};

export interface Deps {
  prepareSong: typeof prepareSong;
  uploadSong: typeof uploadSong;
  draftFrom: typeof draftFrom;
  createSong: typeof createSong;
  warmChordModel: typeof warmChordModel;
}

const real: Deps = { prepareSong, uploadSong, draftFrom, createSong, warmChordModel };

export interface Request {
  audio: Audio;
  beatsPerBar: number;
  strings: 4 | 5;
  details: () => Details;
  signal: AbortSignal;
  onProgress: (p: Progress) => void;
}

export async function runImport(req: Request, deps: Deps = real): Promise<Song> {
  const { audio, signal, onProgress } = req;
  const opts = {
    signal,
    onProgress: ({ stage, percent }: { stage: Stage; percent: number }) => {
      const sending = audio.kind === "file" && stage === "fetching";
      onProgress({ ...HELPER_STEPS[stage], ...(sending ? { label: "Sending the file to your home computer" } : {}), percent: stage === "waiting" ? null : percent });
    },
  };
  // Downloaded while the helper is busy, so the draft doesn't wait for it.
  deps.warmChordModel();
  onProgress({ step: "prepare", label: "Reaching your home computer", percent: null });
  let prepared: PreparedSong;
  let source: SongSource;
  if (audio.kind === "youtube") {
    source = { kind: "youtube", videoId: audio.videoId };
    prepared = await deps.prepareSong(source, opts);
  } else {
    const sent = await deps.uploadSong(audio.file, opts);
    prepared = sent.prepared;
    source = { kind: "upload", sha256: sent.sha256, fileName: audio.file.name };
  }
  const { analysis, notes } = await deps.draftFrom(prepared, req.beatsPerBar, signal, (p) => onProgress({ step: "draft", ...p }));
  signal.throwIfAborted();

  onProgress({ step: "save", label: "Saving the song", percent: null });
  const d = req.details();
  const input: SongInput = {
    title: d.title.trim() || (audio.kind === "file" ? titleFromFile(audio.file.name).title : "") || "Untitled song",
    artist: d.artist.trim(),
    source,
    artworkUrl: d.artworkUrl,
    spotifyUrl: d.spotifyUrl,
    originalKey: analysis.key,
    bpm: analysis.bpm,
    beatsPerBar: req.beatsPerBar,
    chart: analysis.chart,
    timings: analysis.timings,
    patterns: analysis.patterns,
    bassNotes: notes,
    strings: req.strings,
    notes: "",
    duration: prepared.duration,
  };
  return deps.createSong(input);
}

/** "Artist - Title.mp3" gives both; anything else is the title. */
export function titleFromFile(name: string): { title: string; artist: string } {
  const bare = name.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/_+/g, " ").replace(/^\d{1,3}[\s.-]+(?=\S)/, "").trim();
  const [first, ...rest] = bare.split(/\s+[-–—]\s+/);
  return rest.length ? { artist: first.trim(), title: rest.join(" - ").trim() } : { title: bare, artist: "" };
}

/** True when a 4-string bass can't reach some of the notes (below E1). */
export const needsFiveStrings = (notes: { midi: number }[]) => notes.some((n) => n.midi < 28);
