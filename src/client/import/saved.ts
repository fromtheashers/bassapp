import type { SongSummary } from "@/lib/types";

/** The saved song made from this YouTube video, if there is one. */
export function savedSong(songs: readonly SongSummary[], videoId: string | null): SongSummary | undefined {
  if (!videoId) return undefined;
  return songs.find((s) => s.source.kind === "youtube" && s.source.videoId === videoId);
}
