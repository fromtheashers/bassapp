// Where in the song we are at any moment of a clock. Playback is a list of stretches
// of steady playing; a change (seek, speed, loop) is a new stretch that starts a moment
// ahead, so the sound and the position switch at the same instant.

export interface Loop {
  start: number;
  end: number;
}

export interface Stretch {
  /** Clock time it begins. */
  at: number;
  /** Song time it begins from. */
  from: number;
  /** 0 while paused. */
  rate: number;
  loop: Loop | null;
}

/** Song time of a stretch at a clock time. Before it begins, it waits at its start. */
export function songTime(s: Stretch, clock: number): number {
  if (!s.rate) return s.from;
  const p = s.from + Math.max(0, clock - s.at) * s.rate;
  if (!s.loop || s.from >= s.loop.end || p < s.loop.end) return p;
  return s.loop.start + ((p - s.loop.start) % (s.loop.end - s.loop.start));
}

export class Timeline {
  private list: Stretch[] = [{ at: -Infinity, from: 0, rate: 0, loop: null }];

  /** Adds a stretch, replacing any that would begin at the same time or later. */
  push(s: Stretch) {
    while (this.list.length && this.list[this.list.length - 1].at >= s.at) this.list.pop();
    this.list.push(s);
  }

  /** Forgets everything before: stopped, or moved to another clock. */
  reset(s: Stretch) {
    this.list = [s];
  }

  /** The stretch being heard at a clock time. */
  current(clock: number): Stretch {
    let i = this.list.length - 1;
    while (i > 0 && this.list[i].at > clock) i--;
    return this.list[i];
  }

  at(clock: number): number {
    return songTime(this.current(clock), clock);
  }

  /** Drops stretches that ended before a clock time. */
  prune(clock: number) {
    while (this.list.length > 1 && this.list[1].at <= clock) this.list.shift();
  }

  latest(): Stretch {
    return this.list[this.list.length - 1];
  }
}

/** A fill to play in place of the recorded bass. */
export interface FillSpan {
  start: number;
  end: number;
  notes: { start: number; end: number; midi: number }[];
}

export type FillEvent =
  | { at: number; type: "duck"; on: boolean }
  | { at: number; type: "note"; midi: number; seconds: number };

/**
 * What the fills need between two clock times: the recorded bass turned down and up
 * again, and the notes, wherever the loop puts them. `fills` are in order and don't overlap.
 */
export function fillEvents(s: Stretch, fills: FillSpan[], from: number, to: number, first: boolean): FillEvent[] {
  const out: FillEvent[] = [];
  if (!s.rate) return out;
  let clock = Math.max(from, s.at);
  let song = songTime(s, clock);
  const inside = (p: number) => fills.some((f) => p >= f.start - 1e-6 && p < f.end - 1e-6);
  if (first) out.push({ at: clock, type: "duck", on: inside(song) });
  for (let guard = 0; clock < to && guard < 10_000; guard++) {
    const loop = s.loop && s.from < s.loop.end ? s.loop : null;
    const wrap = loop ? clock + (loop.end - song) / s.rate : Infinity;
    const until = Math.min(to, wrap);
    const songEnd = song + (until - clock) * s.rate;
    const when = (p: number) => clock + (p - song) / s.rate;
    // Half-open, so nothing is played twice where two windows meet.
    const due = (p: number) => p >= song - 1e-9 && p < songEnd - 1e-9;
    for (const f of fills) {
      if (f.end < song || f.start >= songEnd) continue;
      if (due(f.start)) out.push({ at: when(f.start), type: "duck", on: true });
      for (const n of f.notes) if (due(n.start)) out.push({ at: when(n.start), type: "note", midi: n.midi, seconds: (n.end - n.start) / s.rate });
      if (due(f.end)) out.push({ at: when(f.end), type: "duck", on: fills.some((g) => g !== f && Math.abs(g.start - f.end) < 1e-6) });
    }
    clock = until;
    song = songEnd;
    if (loop && until === wrap) {
      song = loop.start;
      if (clock < to) out.push({ at: clock, type: "duck", on: inside(song) });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}
