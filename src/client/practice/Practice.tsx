import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import { Link } from "react-router";
import { suggestFills, type Fill, type FillLevel } from "@/lib/bass";
import { Player, SPEED_STEP, SLOWEST } from "@/lib/player";
import type { Song } from "@/lib/types";
import { useWakeLock } from "../shared/useWakeLock";
import { AudioStrip } from "./AudioStrip";
import { ChartPanel } from "./ChartPanel";
import { add, byOctave, moveEnd, moveStart, moveString, NUDGE, remove, setFret } from "./edits";
import { FixBar, type Fix } from "./FixBar";
import { buildModel, momentAt, placeWords, type RoadNote } from "./model";
import { NowStore } from "./now";
import { Pedals } from "./Pedals";
import { ChordReadout, NoteReadout, SongMap } from "./Readouts";
import { RoadView } from "./RoadView";
import { FILLS, MIXES, readSettings, writeSettings, type Settings } from "./settings";
import { useAudio } from "./useAudio";
import { useNoteFixes } from "./useNoteFixes";
import styles from "./Practice.module.css";

const NO_FILLS: Fill[] = [];
const after = <T,>(list: [T, string][], value: T): T => list[(list.findIndex(([v]) => v === value) + 1) % list.length][0];

export function Practice({ song: stored }: { song: Song }) {
  const [settings, setSettings] = useState(readSettings);
  const { speed, mix, fills: level } = settings;
  const change = (c: Partial<Settings>) => {
    const next = { ...settings, ...c };
    setSettings(next);
    writeSettings(next);
  };

  const fixes = useNoteFixes(stored);
  const song = useMemo(() => ({ ...stored, bassNotes: fixes.notes }), [stored, fixes.notes]);
  const [player] = useState(() => new Player({ duration: buildModel(stored, NO_FILLS).end, speed, mix }));
  const [now] = useState(() => new NowStore());
  const { playing, duration, blocked, hasSound } = useSyncExternalStore(player.subscribe, player.getState);
  const audio = useAudio(stored, player);
  /** The sound is on its way. Playing now would be silent, so play waits for it. Once the sound has failed, silent practice is allowed. */
  const waiting = audio.phase.kind === "preparing" && !hasSound && !playing;

  const [loopSection, setLoopSection] = useState<number | null>(null);
  const [chartOpen, setChartOpen] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  /** A fill being played as an example, and where to go back to afterwards. */
  const [example, setExample] = useState<{ fill: Fill; back: number } | null>(null);

  const suggested = useMemo(() => (level === "off" ? NO_FILLS : suggestFills(song, level)), [song, level]);
  const onRoad = useMemo(() => (fixing ? NO_FILLS : example ? [example.fill] : suggested), [fixing, example, suggested]);
  const model = useMemo(() => buildModel(song, onRoad), [song, onRoad]);
  const looped = loopSection === null ? undefined : model.sections[loopSection];
  const pickedNote = picked === null ? null : (model.notes.find((n) => n.id === picked) ?? null);

  // ---- The player follows the screen ----
  useWakeLock(playing || waiting);
  useEffect(() => () => player.dispose(), [player]);
  useEffect(() => player.setFills(onRoad), [player, onRoad]);
  useEffect(() => player.setMix(example ? "full" : mix), [player, example, mix]);
  useEffect(() => player.setSpeed(speed), [player, speed]);
  const loopStart = example || !looped ? null : Math.max(0, looped.start);
  const loopEnd = looped ? Math.min(looped.end, duration || Infinity) : 0;
  useEffect(() => player.setLoop(loopStart === null ? null : { start: loopStart, end: loopEnd }), [player, loopStart, loopEnd]);

  const barsNow = useRef(model.bars);
  useEffect(() => {
    barsNow.current = model.bars;
  }, [model.bars]);
  useEffect(() => {
    if (!example) return;
    const { fill, back } = example;
    const bars = barsNow.current;
    const beat = (bars[fill.bar].end - bars[fill.bar].start) / bars[fill.bar].beats.length;
    player.seek(bars[fill.bar - 1]?.start ?? 0);
    void player.play();
    // It plays into the next bar, so the note the fill leads to is heard as well.
    const until = fill.end + 2 * beat;
    const timer = setInterval(() => {
      if (player.getState().playing && player.position() < until) return;
      player.pause();
      player.seek(back);
      setExample(null);
    }, 50);
    return () => clearInterval(timer);
  }, [player, example]);

  // ---- Actions ----
  const chartButton = useRef<HTMLButtonElement>(null);
  const fixButton = useRef<HTMLButtonElement>(null);
  const controls = useRef<HTMLDivElement>(null);

  const togglePlay = () => {
    if (playing) return player.pause();
    if (waiting) return;
    setFixing(false);
    setPicked(null);
    void player.play();
  };
  const seekTo = useCallback(
    (time: number) => {
      if (example) {
        player.pause();
        setExample(null);
      }
      setPicked(null);
      // A loop goes with you to the section you choose.
      setLoopSection((s) => (s === null ? null : momentAt(model, time).section));
      player.seek(time);
    },
    [player, model, example],
  );
  const toSection = useCallback((i: number) => seekTo(Math.max(0, model.sections[i].start)), [model, seekTo]);
  const toggleLoop = () => {
    const { section } = momentAt(model, player.position());
    setLoopSection(loopSection === null && section >= 0 ? section : null);
  };
  const loopFromChart = useCallback(
    (i: number) => {
      if (i !== loopSection && momentAt(model, player.position()).section !== i) toSection(i);
      setLoopSection(i === loopSection ? null : i);
    },
    [loopSection, model, player, toSection],
  );
  const moveBar = (by: 1 | -1) => {
    const time = player.position();
    const { bar } = momentAt(model, time);
    if (bar < 0) return seekTo(Math.max(0, time + 2 * by));
    // Back goes to the start of this bar first, then to the one before.
    const intoBar = time - model.bars[bar].start;
    const to = model.bars[by > 0 ? bar + 1 : intoBar > 0.5 * speed ? bar : bar - 1] ?? (by > 0 ? null : model.bars[0]);
    if (to) seekTo(Math.max(0, to.start));
  };
  const setSpeed = (s: number) => change({ speed: Math.round(100 * Math.min(1, Math.max(SLOWEST, s))) / 100 });

  const pick = (n: RoadNote | undefined) => {
    if (!n) return;
    setPicked(n.id);
    player.seek(n.start);
  };
  const stepNote = (by: 1 | -1) => {
    const time = player.position();
    const i = pickedNote ? model.notes.indexOf(pickedNote) : -1;
    if (i >= 0) return pick(model.notes[i + by]);
    const next = model.notes.findIndex((n) => n.start > time + 1e-3);
    if (by > 0) pick(model.notes[next]);
    else pick(model.notes.findLast((n) => n.start < time - 1e-3));
  };
  const startFixing = (id?: string) => {
    if (playing) player.pause();
    const own = buildModel(song, NO_FILLS);
    const { note, next } = momentAt(own, player.position());
    pick(own.notes.find((n) => n.id === id) ?? own.notes[note] ?? own.notes[next]);
    setChartOpen(false);
    setFixing(true);
  };
  const stopFixing = (keys: boolean) => {
    setFixing(false);
    setPicked(null);
    if (keys) requestAnimationFrame(() => fixButton.current?.focus());
  };
  useEffect(() => {
    if (fixing) controls.current?.focus({ preventScroll: true });
  }, [fixing]);

  const fix = (f: Fix) => {
    const { strings } = song;
    const list = song.bassNotes;
    let id = picked;
    let next: typeof list | null = null;
    if (f.do === "add") {
      id = crypto.randomUUID();
      const time = player.position();
      const { bar } = momentAt(model, time);
      const b = model.bars[bar];
      next = add(list, pickedNote, time, b ? (b.end - b.start) / b.beats.length / 2 : 0.25, strings, id);
    } else if (pickedNote) {
      if (f.do === "string") next = moveString(list, pickedNote, f.string, strings);
      if (f.do === "fret") next = setFret(list, pickedNote, pickedNote.fret + f.by, strings);
      if (f.do === "octave") next = byOctave(list, pickedNote, f.by, strings);
      if (f.do === "start") next = moveStart(list, pickedNote, f.by * NUDGE);
      if (f.do === "end") next = moveEnd(list, pickedNote, f.by * NUDGE);
      if (f.do === "delete") {
        next = remove(list, pickedNote.id);
        const i = model.notes.indexOf(pickedNote);
        id = (model.notes[i + 1] ?? model.notes[i - 1])?.id ?? null;
      }
    }
    if (!next) return;
    fixes.change(next);
    setPicked(id);
    const moved = next.find((n) => n.id === id);
    if (moved) player.seek(moved.start);
  };

  const hear = useCallback(
    (fill: Fill) => {
      const back = example?.back ?? player.position();
      player.pause();
      if (example) player.seek(back);
      setExample(example?.fill.id === fill.id ? null : { fill, back });
    },
    [player, example],
  );
  const closeChart = useCallback((keys: boolean) => {
    setChartOpen(false);
    if (keys) requestAnimationFrame(() => chartButton.current?.focus());
  }, []);

  // ---- Keys ----
  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.defaultPrevented) return;
    const on = e.target instanceof Element ? e.target : null;
    if (on?.closest("input, textarea, select, [contenteditable]:not([contenteditable=false])")) return;
    const press = (act: () => void, repeats = false) => {
      e.preventDefault();
      if (!e.repeat || repeats) act();
    };
    switch (e.key) {
      case " ":
        // A focused button gets its own press from the space bar.
        if (!on?.closest("button, a, summary, label")) press(togglePlay);
        break;
      case "1": press(() => change({ mix: after(MIXES, mix) })); break;
      case "2": press(() => setSpeed(speed - SPEED_STEP), true); break;
      case "3": press(() => setSpeed(speed + SPEED_STEP), true); break;
      case "4": press(toggleLoop); break;
      case "5": press(() => change({ fills: after(FILLS, level) })); break;
      case "ArrowLeft": press(() => moveBar(-1), true); break;
      case "ArrowRight": press(() => moveBar(1), true); break;
      case "ArrowUp": if (!playing && !chartOpen) press(() => stepNote(1), true); break;
      case "ArrowDown": if (!playing && !chartOpen) press(() => stepNote(-1), true); break;
      case "Escape":
        if (chartOpen) press(() => closeChart(true));
        else if (fixing) press(() => stopFixing(true));
    }
  };
  const latestKey = useRef(onKey);
  useEffect(() => {
    latestKey.current = onKey;
  });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => latestKey.current(e);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  /** A button pressed by mouse or finger lets go of the focus, so the space bar plays instead of pressing it again. */
  const letGo = (e: MouseEvent) => {
    if (e.detail > 0 && document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
  };

  const bar = pickedNote && model.bars[momentAt(model, pickedNote.start).bar];
  return (
    <div className={styles.page} onClick={letGo} data-fixing={fixing || undefined}>
      <section className={styles.amp} aria-label="Song">
        <div className={styles.top}>
          <Link to="/" className={styles.back}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
              <path d="M15 4 7 12l8 8" />
            </svg>
            <span>Songs</span>
          </Link>
          <h1 className={styles.title}>{song.title}</h1>
          <SongMap model={model} now={now} onSection={toSection} />
          <button
            type="button"
            ref={chartButton}
            className={`key ${styles.chartButton}`}
            aria-expanded={chartOpen}
            onClick={(e) => (chartOpen ? closeChart(e.detail === 0) : setChartOpen(true))}
          >
            Chart
          </button>
        </div>
        <AudioStrip song={song} audio={audio} hasBars={model.bars.length > 0} blocked={blocked} />
        <div className={styles.road}>
          <RoadView model={model} player={player} now={now} picked={fixing ? picked : null} describedBy="now-note now-bar" onPick={startFixing} />
          <NoteReadout model={model} now={now} id="now-note" />
          <div className={styles.right}>
            <div id="now-bar">
              <ChordReadout model={model} now={now} />
            </div>
            {!playing && !fixing && (
              <button type="button" ref={fixButton} className={`key ${styles.fixButton}`} onClick={() => startFixing()}>
                Fix a note
              </button>
            )}
          </div>
          {chartOpen && (
            <ChartPanel
              song={song}
              model={model}
              now={now}
              level={level === "off" ? "easy" : (level satisfies FillLevel)}
              looped={loopSection}
              hearing={example?.fill.id ?? null}
              waiting={waiting}
              onSeek={seekTo}
              onLoop={loopFromChart}
              onHear={hear}
              onClose={closeChart}
            />
          )}
        </div>
      </section>
      <div ref={controls} tabIndex={-1} className={styles.controls}>
        {fixing ? (
          <FixBar model={model} note={pickedNote} save={fixes.save} canUndo={fixes.canUndo} onStep={stepNote} onFix={fix} onUndo={fixes.undo} onRetry={() => void fixes.retry()} onDone={stopFixing} />
        ) : (
          <Pedals
            now={now}
            mix={mix}
            speed={speed}
            loop={looped ? looped.label : null}
            fills={level}
            fillCount={suggested.length}
            playing={playing}
            loading={waiting && audio.phase.kind === "preparing" ? { percent: audio.phase.percent } : null}
            end={duration}
            onMix={(m) => change({ mix: m })}
            onSpeed={(by) => setSpeed(speed + by * SPEED_STEP)}
            onLoop={toggleLoop}
            onFills={() => change({ fills: after(FILLS, level) })}
            onPlay={togglePlay}
          />
        )}
      </div>
      <p className="visually-hidden" role="status">
        {audio.phase.kind === "ready" ? "The sound is ready to play." : ""}
      </p>
      <p className="visually-hidden" aria-live="polite">
        {!playing && pickedNote ? `${model.nameOf(pickedNote.midi)}, ${placeWords(model, pickedNote)}.${pickedNote.unsure ? " The app isn't sure of this one." : ""}${bar ? ` ${bar.sectionLabel}, bar ${bar.barInSection + 1}.` : ""}` : ""}
      </p>
    </div>
  );
}
