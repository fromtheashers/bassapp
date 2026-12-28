import { useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { SPEED_STEP, type Mix } from "@/lib/player";
import type { NowStore } from "./now";
import { PlayTime } from "./Readouts";
import { FILLS, MIXES, type FillChoice } from "./settings";
import styles from "./Practice.module.css";

interface Props {
  now: NowStore;
  mix: Mix;
  speed: number;
  /** Name of the section going round, or null. */
  loop: string | null;
  fills: FillChoice;
  fillCount: number;
  playing: boolean;
  /** Set while the sound is on its way and play has to wait. */
  loading: { percent: number | null } | null;
  end: number;
  onMix: (mix: Mix) => void;
  onSpeed: (by: 1 | -1) => void;
  onLoop: () => void;
  onFills: () => void;
  onPlay: () => void;
}

function Pedal({ name, lit, className, children }: { name: string; lit: boolean; className: string; children: ReactNode }) {
  return (
    <div className={`${styles.pedal} ${className}`} data-lit={lit || undefined}>
      <h2>{name}</h2>
      <span className={styles.lamp} aria-hidden="true" />
      {children}
    </div>
  );
}

const percent = (speed: number) => `${Math.round(speed * 100)}%`;

/** A tap pushes the number up or down. A key press, and any other change, just shows the new one. */
function Speed({ speed, onSpeed }: Pick<Props, "speed" | "onSpeed">) {
  const [tap, setTap] = useState<{ from: number; by: 1 | -1 } | null>(null);
  const step = (by: 1 | -1) => (e: MouseEvent) => {
    setTap(e.detail > 0 ? { from: speed, by } : null); // detail is 0 when a key pressed the button
    onSpeed(by);
  };
  const pushed = tap && Math.round((speed - tap.from) * 100) === Math.round(tap.by * SPEED_STEP * 100);
  return (
    <Pedal name="Speed" lit className={styles.speed}>
      <div className={styles.dial}>
        <button type="button" className={styles.foot} aria-label="Slower" aria-keyshortcuts="2" onClick={step(-1)}>
          <Sign d="M5 12h14" />
        </button>
        <output aria-label="Speed">
          <span key={speed} data-from={pushed ? percent(tap.from) : undefined} style={pushed ? ({ "--by": tap.by } as CSSProperties) : undefined} onAnimationEnd={() => setTap(null)}>
            {percent(speed)}
          </span>
        </output>
        <button type="button" className={styles.foot} aria-label="Faster" aria-keyshortcuts="3" onClick={step(1)}>
          <Sign d="M5 12h14M12 5v14" />
        </button>
      </div>
    </Pedal>
  );
}

/** The five pedals under the screen. */
export function Pedals({ now, mix, speed, loop, fills, fillCount, playing, loading, end, onMix, onSpeed, onLoop, onFills, onPlay }: Props) {
  const fillWord = FILLS.find(([f]) => f === fills)![1];
  return (
    <section className={styles.pedals} aria-label="Controls">
      <Pedal name="Bass" lit className={styles.bass}>
        <div className={styles.three} role="group" aria-label="Bass" aria-keyshortcuts="1">
          {MIXES.map(([m, word]) => (
            <button type="button" key={m} aria-pressed={m === mix} onClick={() => onMix(m)}>
              {word}
            </button>
          ))}
        </div>
      </Pedal>
      <Speed speed={speed} onSpeed={onSpeed} />
      <Pedal name="Loop" lit={loop !== null} className={styles.loop}>
        <span className={styles.value}>{loop ?? "Off"}</span>
        <button type="button" className={styles.foot} aria-pressed={loop !== null} aria-label="Loop this section" aria-keyshortcuts="4" onClick={onLoop} />
      </Pedal>
      <Pedal name="Fills" lit={fills !== "off"} className={styles.fills}>
        <span className={styles.value}>{fills !== "off" && !fillCount ? "None here" : fillWord}</span>
        <button type="button" className={styles.foot} aria-label={`Suggested fills: ${fillWord}. Change`} aria-keyshortcuts="5" onClick={onFills} />
      </Pedal>
      <Pedal name="Play" lit={playing} className={styles.play}>
        {loading ? (
          <button type="button" className={styles.loading} aria-label="Play, still loading" aria-disabled="true">
            Loading
            <span>{loading.percent === null ? "…" : `${Math.round(loading.percent)}%`}</span>
          </button>
        ) : (
          <>
            <span className={styles.value}>
              <PlayTime now={now} end={end} />
            </span>
            <button type="button" className={styles.foot} aria-label={playing ? "Pause" : "Play"} aria-keyshortcuts="Space" onClick={onPlay}>
              <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d={playing ? "M5 3h5v18H5zM14 3h5v18h-5z" : "M6 3l15 9-15 9z"} />
              </svg>
            </button>
          </>
        )}
      </Pedal>
    </section>
  );
}

const Sign = ({ d }: { d: string }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" aria-hidden="true">
    <path d={d} />
  </svg>
);
