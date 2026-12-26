import { useEffect, useRef } from "react";
import type { Player } from "@/lib/player";
import { beatAt, momentAt, type Model } from "./model";
import type { NowStore } from "./now";
import { Road } from "./road";
import styles from "./Practice.module.css";

interface Props {
  model: Model;
  player: Player;
  now: NowStore;
  picked: string | null;
  describedBy: string;
  /** Called with a note's id when one is pressed while paused. */
  onPick: (id: string) => void;
}

/** The canvas, drawn once a frame outside React. */
export function RoadView({ model, player, now, picked, describedBy, onPick }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const road = useRef<Road>(null);
  const latest = useRef({ model, picked });
  const stale = useRef(true);

  useEffect(() => {
    latest.current = { model, picked };
    stale.current = true;
  }, [model, picked]);

  useEffect(() => {
    const el = canvas.current!;
    const drawing = (road.current = new Road(el));
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const redraw = () => {
      drawing.resize();
      stale.current = true;
    };
    const size = new ResizeObserver(redraw);
    size.observe(el);
    void document.fonts.ready.then(redraw);

    let frame = 0;
    let shown = NaN;
    const each = () => {
      frame = requestAnimationFrame(each);
      const time = player.position();
      if (time === shown && !stale.current) return;
      shown = time;
      const { model, picked } = latest.current;
      const moment = momentAt(model, time);
      now.set({ ...moment, second: Math.floor(time) });
      const { playing } = player.getState();
      const beat = beatAt(model.beats, time);
      // With reduced motion the road steps from beat to beat.
      stale.current = drawing.draw({ model, picked, moment, beat: calm.matches && playing ? Math.floor(beat + 1e-3) : beat, glide: playing && !calm.matches });
    };
    each();
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
    };
  }, [player, now]);

  return (
    <canvas
      ref={canvas}
      className={styles.canvas}
      role="img"
      aria-label="Notes coming down the road to the neck of the bass"
      aria-describedby={describedBy}
      onClick={(e) => {
        if (player.getState().playing) return;
        const box = e.currentTarget.getBoundingClientRect();
        const id = road.current?.hit(e.clientX - box.left, e.clientY - box.top);
        if (id) onPick(id);
      }}
    />
  );
}
