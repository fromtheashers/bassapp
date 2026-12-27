import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { suggestFills, type Fill, type FillLevel } from "@/lib/bass";
import { buildView } from "@/lib/songView";
import type { Song } from "@/lib/types";
import { ChartView } from "../shared/ChartView";
import { Choice } from "../shared/ui";
import type { Model } from "./model";
import { useNow, type NowStore } from "./now";
import { FILLS } from "./settings";
import styles from "./ChartPanel.module.css";

/** What `onKey` in Practice.tsx does. */
const KEYS: [keys: string[], action: string][] = [
  [["Space"], "Play or pause"],
  [["1"], "Change the bass"],
  [["2"], "Slower"],
  [["3"], "Faster"],
  [["4"], "Loop this section"],
  [["5"], "Change the fills"],
  [["Left", "Right"], "Back or forward a bar"],
  [["Up", "Down"], "Next or previous note, when paused with the chart closed"],
];

interface Props {
  song: Song;
  model: Model;
  now: NowStore;
  level: FillLevel;
  looped: number | null;
  /** Id of the fill being played as an example. */
  hearing: string | null;
  /** The sound is still loading, so there is nothing to hear yet. */
  waiting: boolean;
  onSeek: (time: number) => void;
  onLoop: (section: number) => void;
  onHear: (fill: Fill) => void;
  onClose: (keys: boolean) => void;
}

/** The whole song's chords and fills, over the road. Playing carries on behind it. */
export const ChartPanel = memo(function ChartPanel({ song, model, now, level: chosen, looped, hearing, waiting, onSeek, onLoop, onHear, onClose }: Props) {
  const [level, setLevel] = useState(chosen);
  const bar = useNow(now, (n) => n.bar);
  const panel = useRef<HTMLElement>(null);
  const fills = useMemo(() => suggestFills(song, level), [song, level]);

  const { view, events } = useMemo(() => {
    const view = buildView(song, { mode: "advanced", key: song.originalKey, capo: 0, numbers: false, instrument: "bass" });
    // Bars without a time of their own get the one worked out for the road.
    let i = 0;
    let event = -1;
    const events: number[] = [];
    for (const s of view.sections)
      for (const b of s.bars) {
        const timed = model.bars[i++];
        if (timed) Object.assign(b, { start: Math.max(0, timed.start), end: timed.end });
        event = b.events[0]?.index ?? event;
        events.push(event);
      }
    view.sections.forEach((s) => Object.assign(s, { start: s.bars[0]?.start ?? null }));
    return { view, events };
  }, [song, model]);

  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
    panel.current?.querySelector("li[data-active]")?.scrollIntoView({ block: "center" });
  }, []);

  return (
    <section ref={panel} tabIndex={-1} className={styles.panel} role="dialog" aria-label="Chord chart">
      <div className={styles.inner}>
        <header className={styles.head}>
          <h2>Chord chart</h2>
          <p className="muted">{[song.artist, `Key of ${song.originalKey}`, song.bpm ? `${song.bpm} beats a minute` : ""].filter(Boolean).join(", ")}</p>
          <button type="button" className={`btn btn-small ${styles.close}`} onClick={(e) => onClose(e.detail === 0)}>
            Close
          </button>
        </header>
        <div className={styles.columns}>
          <div>
            <ChartView view={view} beatsPerBar={song.beatsPerBar} activeEvent={events[bar] ?? -1} onSeek={onSeek} onLoopSection={onLoop} loopedSection={looped} />
          </div>
          <div className={styles.side}>
            {song.notes.trim() && (
              <section>
                <h3>Notes</h3>
                <p className={styles.notes}>{song.notes}</p>
              </section>
            )}
            <section>
              <h3>Suggested fills</h3>
              <Choice<FillLevel> label="How hard" value={level} options={FILLS.slice(1) as [FillLevel, string][]} onChange={setLevel} />
              {waiting && fills.length > 0 && <p className="muted">You can hear these when the sound has loaded.</p>}
              {fills.length ? (
                <ol className={styles.fills}>
                  {fills.map((f) => (
                    <li key={f.id}>
                      <div>
                        <b>{f.name}</b>
                        <span className="muted">
                          End of {model.bars[f.bar]?.sectionLabel}, bar {(model.bars[f.bar]?.barInSection ?? 0) + 1}
                        </span>
                      </div>
                      <button type="button" className="btn btn-small" disabled={waiting} aria-pressed={hearing === f.id} aria-label={hearing === f.id ? "Stop" : `Hear it: ${f.name}`} onClick={() => onHear(f)}>
                        {hearing === f.id ? "Stop" : "Hear it"}
                      </button>
                      <p>{f.why}</p>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="muted">No fills yet. They go between sections, so the chart needs at least two sections with chord times.</p>
              )}
            </section>
            <section className={styles.shortcuts}>
              <h3>Keys</h3>
              <dl>
                {KEYS.map(([keys, action]) => (
                  <div key={action}>
                    <dt>
                      {keys.map((k) => (
                        <kbd key={k}>{k}</kbd>
                      ))}
                    </dt>
                    <dd>{action}</dd>
                  </div>
                ))}
              </dl>
              <p className="muted">A foot pedal that sends key presses can use these too.</p>
            </section>
            <Link className={`btn btn-small ${styles.edit}`} to={`/songs/${song.id}/edit`}>
              Edit this song
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
});
