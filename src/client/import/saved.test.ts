import { describe, expect, it } from "vitest";
import type { SongSummary } from "@/lib/types";
import { savedSong } from "./saved";

const song = (id: string, source: SongSummary["source"]): SongSummary => ({ id, source, title: id, artist: "", artworkUrl: "", spotifyUrl: "", originalKey: "Em", bpm: 96, duration: 1, updatedAt: "" });

const songs = [song("file", { kind: "upload", sha256: "dQw4w9WgXcQ", fileName: "dQw4w9WgXcQ" }), song("link", { kind: "youtube", videoId: "dQw4w9WgXcQ" })];

describe("savedSong", () => {
  it("finds the song made from the same video", () => {
    expect(savedSong(songs, "dQw4w9WgXcQ")?.id).toBe("link");
  });

  it("finds nothing for another video, no video, or an empty list", () => {
    expect(savedSong(songs, "aaaaaaaaaaa")).toBeUndefined();
    expect(savedSong(songs, null)).toBeUndefined();
    expect(savedSong([], "dQw4w9WgXcQ")).toBeUndefined();
  });
});
