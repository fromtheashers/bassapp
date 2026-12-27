import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Player } from "./player";

vi.mock("./engine", () => ({
  SAMPLE_RATE: 44100,
  Engine: class {
    prepareStretchIf = async () => {};
    ready = () => true;
    soonest = () => 0;
    play() {}
    stop() {}
    setSong() {}
    clearFills() {}
    addFills() {}
    dispose() {}
  },
}));

let allowed: boolean;
/** What the phone's sound was set to when the sound card was opened. */
let openedAs: string | undefined;
const session = { type: "auto" };

beforeEach(() => {
  vi.useFakeTimers();
  allowed = true;
  openedAs = undefined;
  session.type = "auto";
  vi.stubGlobal("navigator", { audioSession: session });
  vi.stubGlobal(
    "AudioContext",
    class {
      state = "suspended";
      currentTime = 0;
      onstatechange: (() => void) | null = null;
      constructor() {
        openedAs = session.type;
      }
      // A browser that holds sound back never answers.
      resume = () => (allowed ? Promise.resolve(void (this.state = "running")) : new Promise(() => {}));
      close = async () => {};
    },
  );
  vi.stubGlobal(
    "OfflineAudioContext",
    class {
      decodeAudioData = async () => ({ duration: 60 });
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const loaded = async () => {
  const player = new Player({ duration: 60 });
  await player.loadTracks(new ArrayBuffer(0), new ArrayBuffer(0));
  return player;
};
const play = async (player: Player) => {
  void player.play();
  await vi.advanceTimersByTimeAsync(1100);
};

it("asks an iPhone to play like a music app, so the silent switch doesn't mute it", async () => {
  const player = await loaded();
  expect(session.type).toBe("auto"); // opening a song doesn't stop other music
  await play(player);
  expect(openedAs).toBe("playback");
  player.dispose();
  expect(session.type).toBe("auto");
});

it("says when the browser holds the sound back, until it lets go", async () => {
  const player = await loaded();
  allowed = false;
  await play(player);
  expect(player.getState()).toMatchObject({ playing: true, blocked: true });
  player.pause();
  expect(player.getState().blocked).toBe(false);
  allowed = true;
  await play(player);
  expect(player.getState()).toMatchObject({ playing: true, blocked: false });
  player.dispose();
});

it("says so when the sound arrives while already playing", async () => {
  allowed = false;
  const player = new Player({ duration: 60 });
  await play(player);
  expect(player.getState().blocked).toBe(false); // nothing to hear yet
  void player.loadTracks(new ArrayBuffer(0), new ArrayBuffer(0));
  await vi.advanceTimersByTimeAsync(1100);
  expect(player.getState().blocked).toBe(true);
  player.dispose();
});
