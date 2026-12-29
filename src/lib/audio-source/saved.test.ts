import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSaves, loadSaved, pack, saveSound, unpack } from "./saved";

const bytes = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
const text = (b: ArrayBuffer) => new TextDecoder().decode(b);
const video = { kind: "youtube", videoId: "dQw4w9WgXcQ" } as const;

/** Answers each upload in turn; 0 is a dropped connection. */
function answers(...list: [number, string?][]) {
  const seen: string[] = [];
  vi.stubGlobal("XMLHttpRequest", class {
    upload: { onprogress?: (e: object) => void } = {};
    status = 0;
    responseText = "";
    onload = () => {};
    onerror = () => {};
    open(method: string, url: string) {
      seen.push(`${method} ${url}`);
    }
    setRequestHeader() {}
    send() {
      const [status, body = "{}"] = list.shift()!;
      this.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 2 });
      Object.assign(this, { status, responseText: body });
      queueMicrotask(() => (status ? this.onload() : this.onerror()));
    }
  });
  return seen;
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the saved file", () => {
  it("gives both tracks back as they were, even once the player has used up the originals", async () => {
    const tracks = { bass: bytes("low"), backing: bytes("the rest") };
    const file = pack(tracks);
    structuredClone(tracks, { transfer: [tracks.bass, tracks.backing] });
    const back = unpack(await file.arrayBuffer());
    expect([text(back.bass), text(back.backing)]).toEqual(["low", "the rest"]);
  });

  it("refuses a damaged one", async () => {
    const whole = await pack({ bass: bytes("low"), backing: bytes("rest") }).arrayBuffer();
    for (const bad of [new ArrayBuffer(0), new ArrayBuffer(8), whole.slice(0, 6), whole.slice(0, 7)]) expect(() => unpack(bad)).toThrow(/damaged/);
  });

  it("loads with progress, and says null when there is none", async () => {
    const file = await pack({ bass: bytes("low"), backing: bytes("rest") }).arrayBuffer();
    vi.stubGlobal("fetch", async () => new Response(file, { headers: { "content-length": "11" } }));
    const seen: number[][] = [];
    expect(text((await loadSaved("s", { onBytes: (...p) => seen.push(p) }))!.backing)).toBe("rest");
    expect(seen.at(-1)).toEqual([11, 11]);
    for (const none of [() => new Response(null, { status: 404 }), () => new Response("damaged")]) {
      vi.stubGlobal("fetch", async () => none());
      expect(await loadSaved("s")).toBeNull();
    }
    vi.stubGlobal("fetch", async () => new Response(null, { status: 500 }));
    await expect(loadSaved("s")).rejects.toThrow("500");
  });
});

describe("saving", () => {
  const save = async (id: string) => {
    const done = saveSound(id, video, new Blob(["x"]));
    expect(getSaves().get(id)).toEqual({ state: "saving", percent: 50 });
    await vi.runAllTimersAsync();
    await done;
    return getSaves().get(id);
  };

  it("tries again after a dropped connection, and never twice at once", async () => {
    const seen = answers([0], [503], [200]);
    const first = save("a");
    await saveSound("a", video, new Blob(["x"]));
    expect(await first).toEqual({ state: "saved" });
    expect(seen).toEqual(Array(3).fill("PUT /api/songs/a/sound"));
  });

  it("stops at once, with the reason, when storage is full", async () => {
    const seen = answers([507, '{"error":"Your sound storage is full."}']);
    expect(await save("b")).toEqual({ state: "failed", message: "Your sound storage is full." });
    expect(seen).toHaveLength(1);
  });

  it("gives up after three drops", async () => {
    const seen = answers([0], [0], [0]);
    expect(await save("c")).toMatchObject({ state: "failed" });
    expect(seen).toHaveLength(3);
  });
});
