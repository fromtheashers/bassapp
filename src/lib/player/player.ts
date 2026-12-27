// Plays a song: speed, loop, seek, which track is heard, and suggested fills. Without
// any audio it runs on a silent clock with the same controls, and the sound takes over
// where the notes are once it arrives.

import { Engine, SAMPLE_RATE, type Mix } from "./engine";
import { fillEvents, songTime, Timeline, type FillSpan, type Loop } from "./timeline";

export interface PlayerState {
  playing: boolean;
  /** 0.5 to 1. */
  speed: number;
  mix: Mix;
  loop: Loop | null;
  /** Both tracks are loaded. */
  hasSound: boolean;
  /** Playing, with the tracks loaded, but the browser won't let the sound out. */
  blocked: boolean;
  duration: number;
}

/** Safari's way of saying what a page's sound is for. Other browsers don't have it. */
interface AudioSession {
  type: "auto" | "playback";
}
const soundIs = (type: AudioSession["type"]) => {
  const session = (navigator as Navigator & { audioSession?: AudioSession }).audioSession;
  if (session) session.type = type;
};

export const SLOWEST = 0.5;
export const SPEED_STEP = 0.05;
/** Fills are planned this far ahead: a hidden tab only gets to run once a second. */
const PLAN_AHEAD = 1.6;
const TICK_MS = 100;

export class Player {
  private state: PlayerState;
  private listeners = new Set<() => void>();
  private timeline = new Timeline();
  private ctx: AudioContext | null = null;
  private engine: Engine | null = null;
  private tracks: { bass: AudioBuffer; backing: AudioBuffer } | null = null;
  /** True while the sound card's clock drives the song; false on the silent clock. */
  private onAudio = false;
  private fills: FillSpan[] = [];
  private plannedTo = 0;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private heardAt = { audio: 0, wall: 0 };
  /** Goes up with every play and pause, so work that finishes late can tell it is too late. */
  private run = 0;
  private life = 0;

  constructor(options: { duration: number; speed?: number; mix?: Mix }) {
    this.state = { playing: false, speed: options.speed ?? 1, mix: options.mix ?? "full", loop: null, hasSound: false, blocked: false, duration: options.duration };
  }

  // ---- What the page reads ----

  getState = () => this.state;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };

  /** The song time being heard right now. */
  position(): number {
    return Math.min(this.timeline.at(this.heard()), this.state.duration || Infinity);
  }

  // ---- Controls ----

  async play() {
    if (this.state.playing) return;
    let from = this.position();
    if (this.state.duration && from >= this.state.duration - 0.05) from = 0;
    if (this.state.loop && (from < this.state.loop.start || from >= this.state.loop.end)) from = this.state.loop.start;
    this.set({ playing: true });
    this.timeline.reset({ at: -Infinity, from, rate: 0, loop: null });
    const run = ++this.run;
    const running = await this.openAudio();
    if (running) await this.engine?.prepareStretchIf(this.state.speed).catch(() => {});
    if (run !== this.run) return; // paused again, or something else happened meanwhile
    this.useClock(running);
    this.set({ blocked: !running && this.state.hasSound });
    this.launch(this.position());
    this.ticker ??= setInterval(this.tick, TICK_MS);
  }

  pause() {
    if (!this.state.playing) return;
    this.run++;
    this.hold(this.position());
    this.set({ playing: false, blocked: false });
  }

  seek(time: number) {
    const to = Math.max(0, Math.min(time, this.state.duration || Infinity));
    if (this.launched()) this.launch(to);
    else this.timeline.reset({ at: -Infinity, from: to, rate: 0, loop: null });
  }

  setSpeed(speed: number) {
    const s = Math.round(Math.min(1, Math.max(SLOWEST, speed)) * 100) / 100;
    if (s === this.state.speed) return;
    this.set({ speed: s });
    if (!this.launched()) return;
    if (!this.onAudio || this.engine!.ready(s)) return this.launch();
    // The first time it slows down, carry on at the old speed for the moment it takes to get ready.
    const run = this.run;
    void this.engine!.prepareStretch().then(() => {
      if (run === this.run && this.launched()) this.launch();
    });
  }

  setMix(mix: Mix) {
    this.set({ mix });
    this.engine?.setMix(mix);
  }

  /** Repeats a part of the song. Outside it, playing jumps to its start. */
  setLoop(loop: Loop | null) {
    const whole = (t: number) => Math.round(t * SAMPLE_RATE) / SAMPLE_RATE;
    const next = loop && loop.end - loop.start > 0.1 ? { start: whole(loop.start), end: whole(loop.end) } : null;
    // Where playing is about to be, which after a seek is not yet what is heard.
    const at = this.timeline.at(this.launched() ? Math.max(this.now(), this.timeline.latest().at) : Infinity);
    this.set({ loop: next });
    const outside = next && (at < next.start || at >= next.end);
    if (this.launched()) this.launch(outside ? next.start : undefined);
    else if (outside) this.seek(next.start);
  }

  /** The fills to play instead of the recorded bass. An empty list plays the song as it is. */
  setFills(fills: FillSpan[]) {
    this.fills = [...fills].sort((a, b) => a.start - b.start);
    if (this.launched() && this.onAudio) this.planFills(this.ctx!.currentTime + 0.01);
  }

  /** Adds the sound. If the song is already playing silently, the sound joins in at the same place. */
  async loadTracks(bass: ArrayBuffer, backing: ArrayBuffer) {
    const life = this.life;
    const decoder = new OfflineAudioContext(2, 1, SAMPLE_RATE);
    const [a, b] = await Promise.all([decoder.decodeAudioData(bass), decoder.decodeAudioData(backing)]);
    if (life !== this.life) return;
    const duration = Math.max(a.duration, b.duration);
    this.tracks = { bass: a, backing: b };
    if (this.engine) this.giveTracks();
    this.set({ hasSound: true, duration });
    if (!this.launched()) return;
    const run = this.run;
    const running = await this.openAudio();
    if (running) await this.engine?.prepareStretchIf(this.state.speed).catch(() => {});
    if (run !== this.run || !this.launched()) return;
    if (!running) return this.set({ blocked: true });
    this.useClock(true);
    this.launch();
  }

  /** Lets go of the sound and the song. Playing again after this starts from nothing. */
  dispose() {
    this.life++;
    this.run++;
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
    this.engine?.dispose();
    this.engine = null;
    this.tracks = null;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.onAudio = false;
    this.timeline.reset({ at: -Infinity, from: 0, rate: 0, loop: null });
    soundIs("auto");
    this.set({ playing: false, hasSound: false, blocked: false });
  }

  // ---- Clocks ----

  /** The clock changes are planned on. */
  private now(): number {
    return this.onAudio ? this.ctx!.currentTime : performance.now() / 1000;
  }

  /** The time on that clock of the sound leaving the speaker now. */
  private heard(): number {
    const wall = performance.now() / 1000;
    if (!this.onAudio) return wall;
    const ctx = this.ctx!;
    // Phones and Bluetooth can be a quarter of a second behind; the browser says how far.
    let audio = ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0);
    const stamp = ctx.getOutputTimestamp?.();
    if (stamp?.contextTime && stamp.performanceTime) {
      const exact = stamp.contextTime + wall - stamp.performanceTime / 1000;
      if (exact <= ctx.currentTime + 0.05 && exact > ctx.currentTime - 1) audio = exact;
    }
    // The audio clock moves in steps. Run smoothly between them, always pulled back to it.
    const passed = wall - this.heardAt.wall;
    const smooth = this.heardAt.audio + passed;
    const off = audio - smooth;
    const t = Math.abs(off) > 0.06 || passed > 0.5 ? audio : smooth + off * (1 - Math.exp(-passed / 0.2));
    this.heardAt = { audio: t, wall };
    return t;
  }

  private useClock(audio: boolean) {
    if (audio === this.onAudio) return;
    const from = this.position();
    const { rate, loop } = this.timeline.current(this.heard());
    this.onAudio = audio;
    this.heardAt = { audio: 0, wall: -Infinity };
    this.timeline.reset({ at: rate ? this.heard() : -Infinity, from, rate, loop });
  }

  /** Starts the sound card's clock. False when the browser has none or won't let it run. */
  private async openAudio(): Promise<boolean> {
    if (typeof AudioContext === "undefined") return false;
    // Without this an iPhone treats the song as a sound effect, and its silent switch mutes it.
    soundIs("playback");
    if (!this.ctx) {
      const ctx = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: "interactive" });
      this.ctx = ctx;
      this.engine = new Engine(ctx, this.state.mix);
      if (this.tracks) this.giveTracks();
      // A phone call or another app can take the sound away. Stop rather than run on without it.
      ctx.onstatechange = () => {
        if (ctx.state !== "running" && this.onAudio && this.launched()) this.pause();
      };
    }
    const ctx = this.ctx;
    if (ctx.state !== "running") await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 1000))]);
    return ctx.state === "running";
  }

  private giveTracks() {
    this.engine!.setSong(this.tracks!.bass, this.tracks!.backing);
    this.tracks = null;
  }

  // ---- Playing ----

  private launched(): boolean {
    return this.state.playing && this.timeline.latest().rate > 0;
  }

  /** Plays on from `from`, or from wherever the song is, with the current speed and loop. */
  private launch(from?: number) {
    const speed = this.onAudio && !this.engine!.ready(this.state.speed) ? 1 : this.state.speed;
    const at = this.onAudio ? this.engine!.soonest(speed) : this.now();
    const { loop } = this.state;
    const next = { at, from: from ?? this.timeline.at(at), rate: speed, loop: null as Loop | null };
    next.loop = loop && next.from < loop.end ? loop : null;
    this.timeline.push(next);
    if (!this.onAudio) return;
    this.engine!.play(next);
    this.planFills(at);
  }

  private hold(at: number) {
    this.engine?.stop();
    this.timeline.reset({ at: -Infinity, from: at, rate: 0, loop: null });
  }

  /** Plans the fills again from a clock time on. */
  private planFills(from: number) {
    this.engine!.clearFills(from);
    this.plannedTo = from + PLAN_AHEAD;
    this.engine!.addFills(fillEvents(this.timeline.latest(), this.fills, from, this.plannedTo, true));
  }

  private tick = () => {
    if (!this.launched()) return;
    const heard = this.heard();
    this.timeline.prune(heard);
    const { duration, loop } = this.state;
    if (!loop && duration && songTime(this.timeline.current(heard), heard) >= duration) {
      this.run++;
      this.hold(duration);
      this.set({ playing: false, blocked: false });
      return;
    }
    if (!this.onAudio) return;
    const to = this.now() + PLAN_AHEAD;
    if (to <= this.plannedTo) return;
    this.engine!.addFills(fillEvents(this.timeline.latest(), this.fills, this.plannedTo, to, false));
    this.plannedTo = to;
  };

  private set(change: Partial<PlayerState>) {
    this.state = { ...this.state, ...change };
    for (const fn of this.listeners) fn();
  }
}
