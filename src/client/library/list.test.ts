import { describe, expect, it } from "vitest";
import type { SongSummary } from "@/lib/types";
import { shownSongs } from "./list";

const song = (title: string, artist: string, updatedAt: string) => ({ title, artist, updatedAt }) as SongSummary;
const songs = [song("Beta", "Zed", "2"), song("alpha", "Mo", "1"), song("Gamma", "", "3")];
const titles = (q: string, sort: "title" | "artist" | "changed") => shownSongs(songs, q, sort).map((s) => s.title);

describe("shownSongs", () => {
  it("sorts by title, artist and last changed", () => {
    expect(titles("", "title")).toEqual(["alpha", "Beta", "Gamma"]);
    expect(titles("", "artist")).toEqual(["alpha", "Beta", "Gamma"]);
    expect(titles("", "changed")).toEqual(["Gamma", "Beta", "alpha"]);
  });

  it("searches title and artist", () => {
    expect(titles("zed", "title")).toEqual(["Beta"]);
    expect(titles("MO alp", "title")).toEqual(["alpha"]);
    expect(titles("nothing", "title")).toEqual([]);
  });
});
