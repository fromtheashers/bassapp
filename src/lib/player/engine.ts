// The sound: one voice that carries both tracks as four channels (bass left and right,
// backing left and right), split afterwards into two gains.
//
//   At 100%:   one buffer source, which is the recording itself, untouched.
//   Slower:    one stretch node, which keeps the pitch.
//
// All four channels always go through the same node, so the tracks can't drift apart.

import createStretch, { type StretchNode } from "signalsmith-stretch";
import stretchUrl from "signalsmith-stretch?url";
import { pluckSamples } from "./pluck";
import type { FillEvent, Stretch } from "./timeline";

export type Mix = "full" | "backing" | "bass";

/** Gains settle within about 15 ms: too quick to hear, too slow to click. */
const SETTLE = 0.004;
const FADE = 0.05;
export const SAMPLE_RATE = 44100;

const LEVELS: Record<Mix, { bass: number; backing: number }> = {
  full: { bass: 1, backing: 1 },
  backing: { bass: 0, backing: 1 },
  bass: { bass: 1, backing: 0 },
};

interface Voice {
  gain: GainNode;
  /** Context time it starts being heard. */
  at: number;
  stop(at: number): void;
}

export class Engine {
  private readonly input: GainNode;
  private readonly bass: GainNode;
  private readonly backing: GainNode;
  /** The recorded bass only; turned down while a fill plays in its place. */
  private readonly recorded: GainNode;
  private readonly fills: GainNode;
  private readonly out: GainNode;

  private song: AudioBuffer | null = null;
  private stretch: { node: StretchNode; gain: GainNode; latency: number } | null = null;
  private loading: Promise<void> | null = null;
  private voice: Voice | null = null;
  private plucks = new Map<number, AudioBuffer>();
  private notes: { at: number; end: number; gain: GainNode; source: AudioBufferSourceNode }[] = [];

  constructor(readonly ctx: BaseAudioContext, mix: Mix = "full") {
    const four: GainOptions = { channelCount: 4, channelCountMode: "explicit", channelInterpretation: "discrete" };
    this.input = new GainNode(ctx, four);
    this.bass = new GainNode(ctx, { gain: LEVELS[mix].bass });
    this.backing = new GainNode(ctx, { gain: LEVELS[mix].backing });
    this.recorded = new GainNode(ctx);
    this.fills = new GainNode(ctx, { gain: 0.9 });
    this.out = new GainNode(ctx);
    const split = new ChannelSplitterNode(ctx, { numberOfOutputs: 4 });
    this.input.connect(split);
    const pair = (left: number, to: AudioNode) => {
      const merge = new ChannelMergerNode(ctx, { numberOfInputs: 2 });
      split.connect(merge, left, 0);
      split.connect(merge, left + 1, 1);
      merge.connect(to);
    };
    pair(0, this.recorded);
    pair(2, this.backing);
    this.recorded.connect(this.bass);
    this.fills.connect(this.bass);
    this.bass.connect(this.out);
    this.backing.connect(this.out);
    this.out.connect(ctx.destination);
  }

  get duration(): number {
    return this.song?.duration ?? 0;
  }

  get hasSong(): boolean {
    return this.song !== null;
  }

  setSong(bass: AudioBuffer, backing: AudioBuffer) {
    this.song = joinTracks(bass, backing);
  }

  /** Gets the slow-down ready. It holds its own copy of the song, so it is only made when wanted. */
  prepareStretch(): Promise<void> {
    if (this.stretch || !this.song) return Promise.resolve();
    this.loading ??= this.makeStretch(this.song).catch((e: unknown) => {
      this.loading = null;
      throw e;
    });
    return this.loading;
  }

  private async makeStretch(song: AudioBuffer) {
    // The library's own way of loading breaks once the site's code is made smaller, so point it at the file.
    createStretch.moduleUrl = stretchUrl;
    // It needs an input to exist, even with nothing connected, or it stops for good the first time it is paused.
    const node = await createStretch(this.ctx, { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [4] });
    const channels: Float32Array<ArrayBuffer>[] = [];
    for (let c = 0; c < 4; c++) {
      channels.push(song.getChannelData(c).slice());
      await new Promise((r) => setTimeout(r)); // keeps the notes moving while it copies
    }
    await node.addBuffers(channels, channels.map((c) => c.buffer));
    const latency = await node.latency();
    const gain = new GainNode(this.ctx, { gain: 0, channelCount: 4, channelCountMode: "explicit", channelInterpretation: "discrete" });
    node.connect(gain).connect(this.input);
    this.stretch = { node, gain, latency };
  }

  /** Resolves once the given speed can be played. */
  async prepareStretchIf(rate: number) {
    if (rate !== 1) await this.prepareStretch();
  }

  ready(rate: number): boolean {
    return this.song === null || rate === 1 || this.stretch !== null;
  }

  /** The soonest a change can be heard. */
  soonest(rate: number): number {
    const now = this.ctx.currentTime;
    if (rate === 1 || !this.stretch || !this.song) return now + 0.04;
    // The recording may already be set to hand over to the stretch node at a moment to come. Keep to it, or there is a gap.
    const { gain, latency } = this.stretch;
    if (this.voice?.gain === gain && this.voice.at > now + latency / 2 + 0.01) return this.voice.at;
    return now + latency + 0.04;
  }

  /** Switches to a new stretch of playing at `s.at`, crossfading from whatever is playing. */
  play(s: Stretch) {
    if (!this.song) return;
    const now = this.ctx.currentTime;
    let old = this.voice;
    // A voice still waiting to start when the next one is asked for is never heard.
    if (old && old.at > now && old.gain !== this.stretch?.gain) {
      old.stop(now);
      old = null;
    }
    const next = s.rate === 1 ? this.playRecording(this.song, s) : this.playStretched(s);
    if (old && old.gain !== next.gain) old.stop(s.at);
    this.voice = next;
  }

  private playRecording(song: AudioBuffer, s: Stretch): Voice {
    const source = new AudioBufferSourceNode(this.ctx, { buffer: song });
    if (s.loop && s.from < s.loop.end) Object.assign(source, { loop: true, loopStart: s.loop.start, loopEnd: s.loop.end });
    const gain = new GainNode(this.ctx, { gain: 0, channelCount: 4, channelCountMode: "explicit", channelInterpretation: "discrete" });
    source.connect(gain).connect(this.input);
    source.start(s.at, s.from);
    gain.gain.setTargetAtTime(1, s.at, SETTLE);
    source.onended = () => gain.disconnect();
    return {
      gain,
      at: s.at,
      stop: (at) => {
        gain.gain.setTargetAtTime(0, at, SETTLE);
        source.stop(at + FADE);
      },
    };
  }

  private playStretched(s: Stretch): Voice {
    const { node, gain } = this.stretch!;
    const loop = s.loop && s.from < s.loop.end ? s.loop : { start: 0, end: 0 };
    void node.schedule({ active: true, output: s.at, input: s.from, rate: s.rate, loopStart: loop.start, loopEnd: loop.end });
    const playing = this.voice?.gain === gain;
    if (!playing) {
      gain.gain.cancelScheduledValues(this.ctx.currentTime);
      gain.gain.setTargetAtTime(1, s.at, SETTLE);
    }
    return {
      gain,
      at: playing ? this.voice!.at : s.at,
      stop: (at) => {
        gain.gain.cancelScheduledValues(this.ctx.currentTime);
        gain.gain.setTargetAtTime(0, at, SETTLE);
        void node.schedule({ active: false, output: at + FADE });
      },
    };
  }

  /** Silence, at once. */
  stop() {
    const now = this.ctx.currentTime;
    this.voice?.stop(now);
    this.voice = null;
    this.clearFills(now);
  }

  setMix(mix: Mix) {
    const now = this.ctx.currentTime;
    this.bass.gain.setTargetAtTime(LEVELS[mix].bass, now, SETTLE);
    this.backing.gain.setTargetAtTime(LEVELS[mix].backing, now, SETTLE);
  }

  /** Forgets planned fills from `at` on, and lets notes that are ringing then die away. */
  clearFills(at: number) {
    this.recorded.gain.cancelScheduledValues(at);
    for (const n of this.notes) {
      if (n.end <= at) continue;
      n.gain.gain.cancelScheduledValues(at);
      n.gain.gain.setTargetAtTime(0, at, SETTLE);
      n.source.stop(Math.max(at, n.at) + FADE);
    }
    this.notes = [];
  }

  addFills(events: FillEvent[]) {
    const now = this.ctx.currentTime;
    this.notes = this.notes.filter((n) => n.end > now);
    for (const e of events) {
      if (e.type === "duck") this.recorded.gain.setTargetAtTime(e.on ? 0 : 1, e.at, SETTLE);
      else this.pluck(e.midi, e.at, e.seconds);
    }
  }

  private pluck(midi: number, at: number, seconds: number) {
    let buffer = this.plucks.get(midi);
    if (!buffer) {
      buffer = new AudioBuffer({ length: Math.round(2.5 * this.ctx.sampleRate), sampleRate: this.ctx.sampleRate });
      buffer.copyToChannel(pluckSamples(midi, this.ctx.sampleRate), 0);
      this.plucks.set(midi, buffer);
    }
    const source = new AudioBufferSourceNode(this.ctx, { buffer });
    const gain = new GainNode(this.ctx);
    source.connect(gain).connect(this.fills);
    source.start(at);
    const end = at + seconds;
    // The finger comes off just before the next note.
    gain.gain.setTargetAtTime(0, Math.max(at, end - 0.02), 0.012);
    source.stop(end + 0.08);
    source.onended = () => gain.disconnect();
    this.notes.push({ at, end: end + 0.08, gain, source });
  }

  dispose() {
    this.stop();
    void this.stretch?.node.dropBuffers();
    this.stretch?.node.disconnect();
    this.out.disconnect();
    this.stretch = null;
    this.song = null;
  }
}

/** One buffer with four channels: bass left and right, backing left and right. */
function joinTracks(bass: AudioBuffer, backing: AudioBuffer): AudioBuffer {
  const joined = new AudioBuffer({ length: Math.max(bass.length, backing.length), numberOfChannels: 4, sampleRate: bass.sampleRate });
  [bass, backing].forEach((track, t) => {
    for (const side of [0, 1]) joined.copyToChannel(track.getChannelData(Math.min(side, track.numberOfChannels - 1)), t * 2 + side);
  });
  return joined;
}
