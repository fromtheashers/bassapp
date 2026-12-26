import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prepareSong, uploadSong, type SourceError } from ".";

const HELPER = "https://helper.example";
const ready = { version: 1, duration: 12, device: "cpu", model: "m", files: [{ name: "drums.wav", bytes: 3 }] };
type Step = () => Response | Promise<Response>;

/** Answers helper requests from a script, and records what was asked. */
function stub(script: Record<string, Step[]>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${url.replace(HELPER, "")}`;
    calls.push(key);
    if (key === "POST /api/passes") return Response.json({ url: HELPER, ticket: "t" });
    const steps = script[key];
    if (!steps?.length) return new Response(null, { status: 204 });
    return (steps.length > 1 ? steps.shift()! : steps[0])();
  });
  return calls;
}

const drop: Step = () => Promise.reject(new TypeError("network"));
const job: Step = () => Response.json({ id: "j1" });
const working: Step = () => Response.json({ stage: "separating", percent: 40 }, { status: 202 });
const done: Step = () => Response.json(ready);
const gone: Step = () => new Response("gone", { status: 404 });
const youtube = { kind: "youtube", videoId: "dQw4w9WgXcQ" } as const;
const upload = { kind: "upload", sha256: "a".repeat(64), fileName: "x.mp3" } as const;

const settle = async <T>(p: Promise<T>) => {
  const result = p.then(
    (value) => ({ value, error: undefined }),
    (error: SourceError) => ({ value: undefined, error }),
  );
  await vi.runAllTimersAsync();
  return result;
};

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("prepareSong", () => {
  it("reports progress, rides out dropped polls and fetches files", async () => {
    const calls = stub({ "POST /jobs": [job], "GET /jobs/j1": [drop, drop, working, done], "GET /jobs/j1/drums.wav": [() => new Response("abc")] });
    const seen: string[] = [];
    const { value } = await settle(prepareSong(youtube, { onProgress: (p) => seen.push(`${p.stage} ${p.percent}`) }));
    expect(seen).toEqual(["separating 40"]);
    expect(new TextDecoder().decode((await settle(value!.file("drums.wav"))).value)).toBe("abc");
    expect(calls.filter((c) => c.startsWith("DELETE"))).toEqual([]);
  });

  it("gives up after several failed polls and cancels the job", async () => {
    const calls = stub({ "POST /jobs": [job], "GET /jobs/j1": [drop] });
    const { error } = await settle(prepareSong(youtube));
    expect(error?.code).toBe("offline");
    expect(calls.filter((c) => c === "GET /jobs/j1")).toHaveLength(4);
    expect(calls).toContain("DELETE /jobs/j1");
  });

  it("says gone for an upload the helper has forgotten", async () => {
    stub({ "POST /jobs": [gone] });
    expect((await settle(prepareSong(upload))).error?.code).toBe("gone");
  });

  it("prepares a forgotten YouTube song again, with progress", async () => {
    const calls = stub({ "POST /jobs": [job], "GET /jobs/j1": [done, working, done], "GET /jobs/j1/drums.wav": [gone, () => new Response("abc")] });
    const seen: number[] = [];
    const { value } = await settle(prepareSong(youtube, { onProgress: (p) => seen.push(p.percent) }));
    const file = await settle(value!.file("drums.wav"));
    expect(new TextDecoder().decode(file.value)).toBe("abc");
    expect(calls.filter((c) => c === "POST /jobs")).toHaveLength(2);
    expect(seen).toEqual([40]);
  });

  it("passes on busy and the helper's own reason", async () => {
    stub({ "POST /jobs": [() => new Response("busy", { status: 503 })] });
    expect((await settle(prepareSong(youtube))).error?.code).toBe("busy");
    stub({ "POST /jobs": [job], "GET /jobs/j1": [() => new Response("ERROR: Private video", { status: 502 })] });
    expect((await settle(prepareSong(youtube))).error?.message).toBe("That video is private.");
    stub({ "POST /jobs": [job], "GET /jobs/j1": [() => new Response("That file has no sound.", { status: 502 })] });
    expect((await settle(prepareSong(youtube))).error?.message).toBe("That file has no sound.");
  });

  it("cancels the helper's job when aborted, but not one already finished", async () => {
    const calls = stub({ "POST /jobs": [job], "GET /jobs/j1": [working] });
    const stop = new AbortController();
    const result = prepareSong(youtube, { signal: stop.signal, onProgress: () => stop.abort() }).catch((e: Error) => e);
    await vi.runAllTimersAsync();
    expect(await result).toMatchObject({ name: "AbortError" });
    expect(calls).toContain("DELETE /jobs/j1");

    const after = stub({ "POST /jobs": [job], "GET /jobs/j1": [done] });
    const later = new AbortController();
    await settle(prepareSong(youtube, { signal: later.signal }));
    later.abort();
    expect(after.filter((c) => c.startsWith("DELETE"))).toEqual([]);
  });

  it("uploads a file and returns its fingerprint", async () => {
    stub({ "POST /uploads": [() => Response.json({ id: "j1", sha256: "b".repeat(64) })], "GET /jobs/j1": [done] });
    const { value } = await settle(uploadSong(new File(["x"], "x.mp3")));
    expect(value?.sha256).toBe("b".repeat(64));
    expect(value?.prepared.duration).toBe(12);
  });
});
