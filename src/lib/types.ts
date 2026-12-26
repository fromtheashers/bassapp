import type { StrumPattern } from "./music/strum";

export interface BassNote {
  id: string;
  start: number; end: number;      // seconds
  midi: number;                    // E1 = 28
  confidence: number;              // 0..1
  string?: number; fret?: number;  // user's chosen position; string 0 = lowest string
  edited?: boolean;
}
export type SongSource =
  | { kind: "youtube"; videoId: string }
  | { kind: "upload"; sha256: string; fileName: string };
export interface Song {
  id: string; title: string; artist: string;
  source: SongSource;
  artworkUrl: string; spotifyUrl: string;   // "" when unknown
  originalKey: string; bpm: number; beatsPerBar: number;
  chart: string; timings: (number | null)[]; // seconds per chord-change event, null when not timed yet; see chart.ts
  patterns: Record<string, StrumPattern>;   // from music/strum
  bassNotes: BassNote[]; strings: 4 | 5;
  notes: string; duration: number;
  createdAt: string; updatedAt: string;
}
export type SongInput = Omit<Song, "id" | "createdAt" | "updatedAt">;
export type SongSummary = Pick<Song, "id"|"title"|"artist"|"artworkUrl"|"spotifyUrl"|"originalKey"|"bpm"|"duration"|"source"|"updatedAt">;
