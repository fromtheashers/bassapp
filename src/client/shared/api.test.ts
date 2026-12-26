import { afterEach, expect, it, vi } from "vitest";
import type { SongInput } from "@/lib/types";
import { getSong, updateSong } from "./api";

afterEach(() => vi.unstubAllGlobals());

/** A site whose saves finish when told to. */
function site() {
  const log: string[] = [];
  const finish: ((status: number) => void)[] = [];
  vi.stubGlobal("fetch", (_path: string, init: RequestInit) => {
    log.push(init.method ?? "GET");
    if (init.method !== "PUT") return Promise.resolve(Response.json({ id: "a" }));
    return new Promise((r) => finish.push((status) => r(Response.json({}, { status }))));
  });
  return { log, finish };
}
const song = {} as SongInput;

it("opens a song only after its saves have landed, one queued behind another included", async () => {
  const { log, finish } = site();
  const twice = updateSong("a", song).then(() => updateSong("a", song));
  const opened = getSong("a");
  await getSong("b"); // another song doesn't wait
  expect(log).toEqual(["PUT", "GET"]);
  finish[0](200);
  await vi.waitFor(() => expect(finish).toHaveLength(2));
  finish[1](200);
  await Promise.all([twice, opened]);
  expect(log).toEqual(["PUT", "GET", "PUT", "GET"]);
});

it("still opens when the save failed", async () => {
  const { finish } = site();
  const save = updateSong("a", song);
  const opened = getSong("a");
  finish[0](500);
  await expect(save).rejects.toThrow();
  await expect(opened).resolves.toEqual({ id: "a" });
});
