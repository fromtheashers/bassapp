// Draws the road and the neck. The maths is from the design mock (docs/design/7-*.html):
// one row of frets seen from above, getting narrower with distance.
import { fretRange, STRING_NAMES, type Model, type Moment, type RoadNote } from "./model";

export interface Scene {
  model: Model;
  /** Beats from the first bar, with fraction. */
  beat: number;
  moment: Moment;
  /** Note being corrected. */
  picked: string | null;
  /** Let the neck slide to another range of frets rather than jump. */
  glide: boolean;
}

/** How quickly things shrink with distance, per beat at 8 beats ahead. */
const SLOPE = { wide: 0.15, narrow: 0.17 };
const THICK = [9.5, 8, 6, 4.5, 3];
const DOTS = [3, 5, 7, 9, 12, 15, 17, 19];

const isNarrow = (width: number) => width < 620;

const mix = (a: string, b: string, k: number) => {
  const n = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  const [x, y] = [n(a), n(b)];
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * k)).join()})`;
};

export class Road {
  private readonly c: CanvasRenderingContext2D;
  private readonly colour: Record<string, string>;
  private w = 0;
  private h = 0;
  private neckTop = 0;
  private horizon = 0;
  /** Where the far end of the road is, below the readouts. The page's styles decide. */
  private farEnd = 0;
  private slope = SLOPE.wide;
  private narrow = false;
  private nut = 0;
  /** Lowest and highest fret line in view; between two values while the neck slides. */
  private view: [number, number] | null = null;
  private drawnAt = 0;
  private hits: { id: string; x0: number; y0: number; x1: number; y1: number }[] = [];

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.c = canvas.getContext("2d")!;
    const css = getComputedStyle(document.documentElement);
    const names = ["screen", "road", "neck", "ink", "ink-2", "string-b", "string-e", "string-a", "string-d", "string-g"];
    this.colour = Object.fromEntries(names.map((n) => [n, css.getPropertyValue(`--${n}`).trim()]));
  }

  resize() {
    const ratio = Math.min(2, devicePixelRatio || 1);
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.w * ratio);
    this.canvas.height = Math.round(this.h * ratio);
    this.c.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.narrow = isNarrow(this.w);
    this.farEnd = parseFloat(getComputedStyle(this.canvas).getPropertyValue("--far-end")) || 0;
  }

  get frets() {
    return isNarrow(this.canvas.clientWidth) ? 7 : 12;
  }

  /** True while the neck is still sliding, so there is more to draw even with the music stopped. */
  draw({ model, beat, moment, picked, glide }: Scene): boolean {
    const { c, w, h, narrow, colour } = this;
    if (!w || !h) return false;
    const strings = model.strings;
    const colours = ["b", "e", "a", "d", "g"].slice(5 - strings).map((s) => colour[`string-${s}`]);
    const thick = THICK.slice(5 - strings);

    // ---- Where things go ----
    const full = narrow ? (strings === 5 ? 152 : 132) : strings === 5 ? 196 : 176;
    const neck = Math.min(full, Math.max(104, h * (narrow ? 0.34 : 0.32)));
    const yN = (this.neckTop = h - neck);
    this.slope = ((narrow ? SLOPE.narrow : SLOPE.wide) * 8) / model.ahead;
    const far = model.ahead + 0.4;
    const top = Math.min(this.farEnd, h * 0.4);
    const kFar = this.scale(far);
    this.horizon = (top - yN * kFar) / (1 - kFar);
    this.nut = narrow ? 44 : w * 0.07;
    const moving = this.slide(fretRange(model, moment, this.frets), glide);
    const x = (f: number) => this.fretX(f);
    const [base, last] = this.view!;
    const at = (px: number, d: number): [number, number] => {
      const k = this.scale(d);
      return [w * 0.52 + (px - w * 0.52) * k, this.horizon + (yN - this.horizon) * k];
    };
    const patch = (x0: number, x1: number, d0: number, d1: number, fill: string) => {
      c.beginPath();
      for (const [px, d] of [[x0, d0], [x1, d0], [x1, d1], [x0, d1]]) c.lineTo(...at(px, d));
      c.closePath();
      c.fillStyle = fill;
      c.fill();
    };
    const line = (a: [number, number], b: [number, number], style: string, width: number) => {
      c.beginPath();
      c.moveTo(...a);
      c.lineTo(...b);
      c.strokeStyle = style;
      c.lineWidth = width;
      c.stroke();
    };

    // ---- Road ----
    c.fillStyle = colour.screen;
    c.fillRect(0, 0, w, h);
    patch(0, w, 0, far, colour.road);
    const firstFret = Math.ceil(base);
    for (let f = firstFret; f <= last + 0.01; f++) line(at(x(f), 0), at(x(f), far), f ? "#2e3335" : "#7d8588", 1.5);
    if (base > 0) line(at(x(base), 0), at(x(base), far), "#7d8588", 1.5);
    model.barBeats.forEach((b) => {
      const d = b - beat;
      if (d >= 0 && d <= far) line(at(0, d), at(w, d), "#5b6265", 3 * this.scale(d));
    });

    // ---- Notes, far to near ----
    this.hits = [];
    const from = Math.max(0, (moment.note < 0 ? (moment.next < 0 ? model.notes.length : moment.next) : moment.note) - 4);
    let until = from;
    while (until < model.notes.length && model.notes[until].from - beat <= far - 0.5) until++;
    for (let i = until - 1; i >= from; i--) {
      const n = model.notes[i];
      const start = n.from - beat;
      const end = n.to - beat - 0.08;
      if (end <= 0) continue;
      this.note(n, start, end, far, { colours, patch, at, x, last, picked: n.id === picked, strings });
    }

    // ---- Chords at the right-hand end of each bar line ----
    model.bars.forEach((b, i) => {
      const d = model.barBeats[i] - beat;
      if (d < -0.2 || d > far - 0.6) return;
      const k = this.scale(d);
      const [ex, y] = at(w, d);
      const right = Math.min(ex - 6, w - 14);
      const size = Math.max(17, 38 * k * (narrow ? 0.62 : 1));
      const chord = b.chords[0]?.symbol ?? "N.C.";
      c.font = this.font(size);
      c.textAlign = "right";
      c.textBaseline = "alphabetic";
      const wide = c.measureText(chord).width;
      const fill = model.fills.some((f) => f.bar === i);
      const small = Math.max(14, 20 * k);
      c.font = this.font(small, 600);
      const all = wide + (fill ? c.measureText("Try a fill").width + 12 : 0);
      // On its own patch of road, so an open string crossing here can't run through it.
      c.fillStyle = colour.road;
      c.fillRect(right - all - 8, y - size * 0.98, all + 12, size * 0.98 - 1.5 * k);
      c.fillStyle = "#c3cacc";
      if (fill) c.fillText("Try a fill", right - wide - 12, y - size * 0.2);
      c.font = this.font(size);
      c.fillStyle = colour.ink;
      c.fillText(chord, right, y - size * 0.2);
    });

    this.neck(model, moment, colours, thick, last);
    return moving;
  }

  private note(
    n: RoadNote,
    start: number,
    end: number,
    far: number,
    o: {
      colours: string[];
      patch: (x0: number, x1: number, d0: number, d1: number, fill: string) => void;
      at: (x: number, d: number) => [number, number];
      x: (f: number) => number;
      last: number;
      picked: boolean;
      strings: 4 | 5;
    },
  ) {
    const { c, w, narrow, colour } = this;
    const { at, x } = o;
    const own = o.colours[n.string];
    const open = n.fret === 0;
    const near = Math.max(start, 0);
    const d1 = Math.min(open ? Math.min(near + 0.35, end) : end, far);
    // A note further along the neck than is shown waits at the edge until the neck moves to it.
    const slot = Math.min(o.last, Math.max(this.view![0] + 1, n.fret));
    const x0 = open ? 6 : x(slot - 1) + (narrow ? 3 : 5);
    const x1 = open ? w - 6 : x(slot) - (narrow ? 3 : 5);
    const k = this.scale(near);
    o.patch(x0, x1, near, d1, n.fill ? mix(colour.road, own, 0.36) : own);
    c.setLineDash(n.unsure ? [9 * k + 2, 6 * k + 2] : []);
    if (n.fill || n.unsure || o.picked) {
      c.lineWidth = (o.picked ? 6 : 4) * Math.max(0.5, k);
      c.strokeStyle = n.fill ? own : colour.ink;
      c.stroke();
    }
    c.setLineDash([]);

    const [ax, ay] = at(x0, near);
    const [bx] = at(x1, near);
    const [, ty] = at(x0, d1);
    const tall = ay - ty;
    this.hits.push({ id: n.id, x0: Math.min(ax, at(x0, d1)[0]), x1: Math.max(bx, at(x1, d1)[0]), y0: ty, y1: ay });

    const mark = n.unsure ? "?" : "";
    c.textAlign = "center";
    if (open) {
      const size = Math.max(15, 40 * k * (narrow ? 0.62 : 1));
      c.font = this.font(size);
      c.fillStyle = own;
      c.textBaseline = "alphabetic";
      c.textAlign = "left";
      c.fillText(`${STRING_NAMES[o.strings][n.string]} open${mark}`, Math.max(ax + 8, 10), ty - size * 0.2 - 1);
      return;
    }
    const label = `${STRING_NAMES[o.strings][n.string]}${n.fret}${mark}`;
    // As big as the block allows; blocks too thin to hold a word go without.
    const size = Math.min(52 * k * (narrow ? 0.75 : 1), tall * 1.05, ((bx - ax) * 1.5) / label.length);
    if (size < 9.5) return;
    c.font = this.font(size);
    c.fillStyle = n.fill ? "#ffffff" : colour.screen;
    c.textBaseline = "alphabetic";
    // Sits at the near end, where the note is read, along the slant of its fret.
    const base = ay - Math.max((tall - size * 0.72) / 2, 0) * Math.min(1, (size * 1.3) / tall);
    const lean = (ay - base + size * 0.36) / (ay - this.horizon);
    const mid = (ax + bx) / 2;
    c.fillText(label, mid + (w * 0.52 - mid) * lean, base);
  }

  private neck(model: Model, moment: Moment, colours: string[], thick: number[], last: number) {
    const { c, w, h, narrow, colour, nut } = this;
    const yN = this.neckTop;
    const [base] = this.view!;
    const x = (f: number) => this.fretX(f);
    c.fillStyle = colour.neck;
    c.fillRect(0, yN, w, h - yN);
    c.fillStyle = colour.ink;
    c.fillRect(0, yN - 2, w, 4);
    const gap = Math.max(8, (h - yN - (narrow ? 62 : 78)) / (model.strings - 1));
    const y = (s: number) => h - (narrow ? 41 : 51) - gap * s;
    for (let f = Math.max(1, Math.ceil(base)); f <= last + 0.01; f++) {
      c.fillStyle = "#454b4e";
      c.fillRect(x(f) - 1.5, yN + 2, 3, h - yN);
    }
    // At the bottom of the neck this is the nut; further up, the edge of what is shown.
    c.fillStyle = base < 0.01 ? "#dfe4e5" : "#7d8588";
    c.fillRect(nut - 4, yN + 2, base < 0.01 ? 7 : 4, h - yN);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = this.font(narrow ? 17 : 20);
    c.fillStyle = colour["ink-2"];
    const middle = (f: number) => (f ? (x(Math.max(base, f - 1)) + x(Math.min(f, last))) / 2 : nut / 2);
    for (const f of DOTS) if (f > base + 0.5 && f <= last + 0.01) c.fillText(String(f), middle(f), h - 11);
    colours.forEach((s, i) => {
      c.fillStyle = s;
      c.fillRect(0, y(i) - thick[i] / 2, w, thick[i]);
    });

    const r = Math.min(26, Math.max(7, gap * 0.57));
    const now = model.notes[moment.note];
    const next = model.notes[moment.next];
    const disc = (n: RoadNote, size: number, ring: number, edge: string, fill: string, ink: string, text: number) => {
      c.beginPath();
      c.arc(middle(n.fret), y(n.string), size, 0, 7);
      c.fillStyle = edge;
      c.fill();
      c.beginPath();
      c.arc(middle(n.fret), y(n.string), size - ring, 0, 7);
      c.fillStyle = fill;
      c.fill();
      c.fillStyle = ink;
      const name = model.nameOf(n.midi);
      c.font = this.font(name.length > 1 ? text * 0.8 : text);
      c.fillText(name, middle(n.fret), y(n.string) + 1);
    };
    const same = now && next && now.string === next.string && now.fret === next.fret;
    if (next && !same) disc(next, r * 0.86, narrow ? 3 : 4, colours[next.string], colour.neck, colours[next.string], r);
    if (now) disc(now, r + 4, 4, colour.neck, colour.ink, colour.screen, r * 1.35);
  }

  /** The note drawn at a point of the canvas, with some room around it for a finger. */
  hit(px: number, py: number): string | null {
    let best: { id: string; far: number } | null = null;
    for (const r of this.hits) {
      const dx = Math.max(r.x0 - px, 0, px - r.x1);
      const dy = Math.max(r.y0 - py, 0, py - r.y1);
      const far = Math.hypot(dx, dy);
      if (far <= 18 && (!best || far <= best.far)) best = { id: r.id, far };
    }
    return best?.id ?? null;
  }

  private scale(d: number): number {
    return 1 / (1 + Math.max(d, 0) * this.slope);
  }

  /** Frets get narrower up the neck, as on a real one. */
  private fretX(f: number): number {
    const [base, last] = this.view!;
    const end = this.w - (this.narrow ? 8 : this.w * 0.03);
    const p = (v: number) => 2 ** (-v / 12);
    return this.nut + ((end - this.nut) * (p(base) - p(f))) / (p(base) - p(last));
  }

  private slide(to: [number, number], glide: boolean): boolean {
    const now = performance.now();
    const passed = Math.min(100, now - this.drawnAt);
    this.drawnAt = now;
    if (!this.view || !glide) this.view = to;
    const k = 1 - Math.exp(-passed / 90);
    const next = this.view.map((v, i) => (Math.abs(to[i] - v) < 0.02 ? to[i] : v + (to[i] - v) * k)) as [number, number];
    this.view = next;
    return next[0] !== to[0] || next[1] !== to[1];
  }

  private font(size: number, weight = 700): string {
    return `${weight} ${size.toFixed(1)}px "Chakra Petch", system-ui, sans-serif`;
  }
}
