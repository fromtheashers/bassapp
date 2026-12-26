import type { SongSummary } from "@/lib/types";

export type Sort = "title" | "artist" | "changed";

const by = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** Songs matching every word of the search, in the chosen order. */
export function shownSongs(songs: SongSummary[], query: string, sort: Sort): SongSummary[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return songs
    .filter((s) => words.every((w) => `${s.title} ${s.artist}`.toLowerCase().includes(w)))
    .sort((a, b) =>
      sort === "changed"
        ? b.updatedAt.localeCompare(a.updatedAt)
        : sort === "artist"
          ? // Songs with no artist go last, not first.
            Number(!a.artist) - Number(!b.artist) || by.compare(a.artist, b.artist) || by.compare(a.title, b.title)
          : by.compare(a.title, b.title),
    );
}
