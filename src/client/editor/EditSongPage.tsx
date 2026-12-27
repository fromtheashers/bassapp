import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { prepareSong, SourceError, uploadSong, type PreparedSong } from "@/lib/audio-source";
import { parseChart } from "@/lib/music/chart";
import { ALL_KEYS, ALL_MINOR_KEYS, buildView } from "@/lib/songView";
import type { Song, SongInput, SongSource } from "@/lib/types";
import { draftFrom } from "../import/analyse";
import { ApiError, getSong, updateSong } from "../shared/api";
import { ChartView } from "../shared/ChartView";
import { useWakeLock } from "../shared/useWakeLock";
import { PulseBars } from "../shared/PulseBars";
import { Choice, HelperNote, Problem } from "../shared/ui";
import { ChartKeys } from "./ChartKeys";
import { inputOf, redrafted, withChart, withStrings } from "./draft";
import styles from "./EditSongPage.module.css";

const words = (e: unknown) => (e instanceof Error && e.message ? e.message : "That didn't work. Try again.");

export default function EditSongPage() {
  const { id = "" } = useParams();
  const [song, setSong] = useState<Song | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    getSong(id, stop.signal).then(setSong, (e: unknown) => !stop.signal.aborted && setError(words(e)));
    return () => stop.abort();
  }, [id]);
  if (error)
    return (
      <div className="screen">
        <Problem>{error}</Problem>
        <p>
          <Link to="/">Back to your songs</Link>
        </p>
      </div>
    );
  if (!song || song.id !== id) return <p className="muted">Loading the song…</p>;
  return <Editor key={song.id} song={song} />;
}

const storageKey = (id: string) => `song-draft:${id}`;

/** Unsaved changes are also kept on this device (text only), so going back doesn't lose them. */
function readBackup(song: Song): SongInput | null {
  try {
    const kept = JSON.parse(localStorage.getItem(storageKey(song.id)) ?? "null") as { from: string; draft: SongInput } | null;
    return kept && kept.from === song.updatedAt ? kept.draft : null;
  } catch {
    return null;
  }
}

function writeBackup(id: string, from: string, draft: SongInput | null) {
  try {
    if (draft) localStorage.setItem(storageKey(id), JSON.stringify({ from, draft }));
    else localStorage.removeItem(storageKey(id));
  } catch {
    // Storage may be full or switched off; the warning on leaving still works.
  }
}

function Editor({ song }: { song: Song }) {
  const [saved, setSaved] = useState(() => inputOf(song));
  const [from, setFrom] = useState(song.updatedAt);
  const [backup, setBackup] = useState(() => readBackup(song));
  const [draft, setDraft] = useState(saved);
  /** The last version whose chart read without errors: times are carried over from it. */
  const [clean, setClean] = useState(saved);
  const [status, setStatus] = useState<{ busy?: boolean; ok?: string; error?: string }>({});
  const chartBox = useRef<HTMLTextAreaElement>(null);
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);

  const set = <K extends keyof SongInput>(k: K, v: SongInput[K]) => {
    setStatus({});
    setDraft((d) => ({ ...d, [k]: v }));
  };

  const changeChart = (next: SongInput) => {
    const timed = withChart(clean, next);
    setStatus({});
    setDraft(timed);
    if (parseChart(timed.chart, timed.beatsPerBar).errors.length === 0) setClean(timed);
  };

  const view = useMemo(() => buildView(draft, { mode: "advanced", key: draft.originalKey, capo: 0, numbers: false }), [draft]);

  useEffect(() => {
    if (!backup) writeBackup(song.id, from, dirty ? draft : null);
  }, [backup, dirty, draft, from, song.id]);

  // Closing the tab, reloading, or following a link with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const unload = (e: BeforeUnloadEvent) => e.preventDefault();
    const click = (e: MouseEvent) => {
      const leaving = (e.target as Element).closest?.("a[href]:not([target]), [data-leaves]");
      if (leaving && !window.confirm("Leave without saving your changes?")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", unload);
    window.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("click", click, true);
    };
  }, [dirty]);

  const save = async () => {
    setStatus({ busy: true });
    try {
      const next = await updateSong(song.id, draft);
      const input = inputOf(next);
      writeBackup(song.id, from, null);
      setFrom(next.updatedAt);
      setSaved(input);
      setDraft(input);
      setClean(input);
      setStatus({ ok: "Saved." });
    } catch (e) {
      setStatus({ error: `${e instanceof ApiError ? e.message : "That didn't save."} Your changes are still here.` });
    }
  };

  const applyDraft = (next: SongInput) => {
    setDraft(next);
    setClean(next);
  };

  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <h1>{saved.title}</h1>
        <div className="row-wrap">
          <Link to={`/songs/${song.id}`} className="btn">
            Practise
          </Link>
          <button type="button" className="btn btn-primary" disabled={status.busy || !dirty || Boolean(backup)} onClick={() => void save()}>
            {status.busy ? "Saving…" : dirty ? "Save changes" : "Saved"}
          </button>
        </div>
      </div>
      {status.error && <Problem>{status.error}</Problem>}
      {status.ok && <p role="status">{status.ok}</p>}
      <HelperNote needed="You can edit and save. Practising and drafting again need it." />
      {backup && (
        <div className="screen row-wrap">
          <p>You have changes to this song that were never saved.</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              applyDraft(backup);
              setBackup(null);
            }}
          >
            Bring them back
          </button>
          <button type="button" className="btn" onClick={() => setBackup(null)}>
            Throw them away
          </button>
        </div>
      )}

      <fieldset className={styles.all} disabled={Boolean(backup)}>
        <section className={`screen ${styles.details}`} aria-label="Song details">
          <label className={`field ${styles.wide}`}>
            <span>Title</span>
            <input className="input" value={draft.title} maxLength={200} onChange={(e) => set("title", e.target.value)} />
          </label>
          <label className={`field ${styles.wide}`}>
            <span>Artist</span>
            <input className="input" value={draft.artist} maxLength={200} onChange={(e) => set("artist", e.target.value)} />
          </label>
          <label className="field">
            <span>Key</span>
            <select className="select" value={draft.originalKey} onChange={(e) => set("originalKey", e.target.value)}>
              {[...new Set([draft.originalKey, ...ALL_KEYS, ...ALL_MINOR_KEYS])].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Tempo (beats a minute)</span>
            <input className="input tnum" type="number" min={0} max={300} value={draft.bpm || ""} onChange={(e) => set("bpm", Math.min(300, Math.max(0, Math.round(Number(e.target.value) || 0))))} />
          </label>
          <Choice label="Beats per bar" value={draft.beatsPerBar} onChange={(v) => changeChart({ ...draft, beatsPerBar: v })} options={[[4, "4"], [3, "3"], [6, "6"]]} />
          <Choice<4 | 5> label="Bass strings" value={draft.strings} onChange={(v) => applyDraft(withStrings(draft, v))} options={[[4, "4"], [5, "5"]]} />
          {draft.artworkUrl && (
            <figure className={styles.art}>
              <img src={draft.artworkUrl} alt={`Artwork for ${draft.title}`} />
              {draft.spotifyUrl && (
                <figcaption>
                  <a href={draft.spotifyUrl} target="_blank" rel="noreferrer">
                    Open in Spotify
                  </a>
                </figcaption>
              )}
            </figure>
          )}
        </section>

        <div className={styles.columns}>
          <section className={`screen ${styles.stack}`}>
            <label className="field">
              <span>Chart. Put | between bars, and a section name in [ ].</span>
              <textarea ref={chartBox} className={`textarea ${styles.chart}`} value={draft.chart} spellCheck={false} autoCapitalize="off" autoCorrect="off" onChange={(e) => changeChart({ ...draft, chart: e.target.value })} />
            </label>
            <ChartKeys textarea={chartBox} value={draft.chart} songKey={draft.originalKey} onChange={(chart) => changeChart({ ...draft, chart })} />
            {view.errors.length > 0 && (
              <div className={styles.stack}>
                {view.errors.slice(0, 8).map((e, i) => (
                  <Problem key={i}>
                    Line {e.line}: {e.message}
                  </Problem>
                ))}
              </div>
            )}
            <label className="field">
              <span>Your notes</span>
              <textarea className={`textarea ${styles.notes}`} value={draft.notes} maxLength={5000} onChange={(e) => set("notes", e.target.value)} />
            </label>
          </section>
          <section className={`screen ${styles.stack}`} aria-label="Preview">
            <h2>Preview</h2>
            <ChartView view={view} beatsPerBar={draft.beatsPerBar} />
          </section>
        </div>

        <DraftAgain draft={draft} onDraft={applyDraft} />
      </fieldset>
    </div>
  );
}

/** Runs the whole analysis again. The result can be undone, and isn't saved until you save. */
function DraftAgain({ draft, onDraft }: { draft: SongInput; onDraft: (d: SongInput) => void }) {
  const [state, setState] = useState<{ working?: { label: string; percent: number | null }; error?: string; gone?: boolean; undo?: SongInput; asking?: boolean }>({});
  const run = useRef<AbortController | null>(null);
  const latest = useRef(draft);
  useEffect(() => {
    latest.current = draft;
  }, [draft]);
  useEffect(() => () => run.current?.abort(), []);
  useWakeLock(Boolean(state.working));

  const go = async (file?: File) => {
    const stop = new AbortController();
    run.current = stop;
    const say = (label: string, percent?: number | null) => !stop.signal.aborted && setState({ working: { label, percent: percent ?? null } });
    say("Reaching your home computer");
    const LABELS = { waiting: "Waiting for your home computer", fetching: "Getting the audio", separating: "Separating the bass", listening: "Finding the bass notes" };
    const opts = { signal: stop.signal, onProgress: (p: { stage: keyof typeof LABELS; percent: number }) => say(LABELS[p.stage], p.stage === "waiting" ? null : p.percent) };
    try {
      let prepared: PreparedSong;
      let source: SongSource = latest.current.source;
      if (file) {
        const sent = await uploadSong(file, opts);
        prepared = sent.prepared;
        source = { kind: "upload", sha256: sent.sha256, fileName: file.name };
      } else prepared = await prepareSong(source, opts);
      const result = await draftFrom(prepared, latest.current.beatsPerBar, stop.signal, (p) => say(p.label, p.percent));
      const before = latest.current;
      onDraft(redrafted(before, result, source, prepared.duration));
      setState({ undo: before });
    } catch (e) {
      if (!stop.signal.aborted) setState({ error: words(e), gone: e instanceof SourceError && e.code === "gone" });
    }
  };

  return (
    <section className={`screen ${styles.stack}`} aria-labelledby="again">
      <h2 id="again">Draft again</h2>
      {state.working ? (
        <>
          <div className={styles.wait}>
            <p role="status">{state.working.label}</p>
            <PulseBars percent={state.working.percent} className={styles.bars} />
            {state.working.percent !== null && <span className="tnum">{Math.round(state.working.percent)}%</span>}
          </div>
          <button
            type="button"
            className="btn"
            onClick={() => {
              run.current?.abort();
              setState({});
            }}
          >
            Cancel
          </button>
        </>
      ) : (
        <>
          <p>Listens to the song again and writes a new chart. Bass notes you have corrected are kept. Nothing is saved until you press Save changes.</p>
          {state.error && <Problem>{state.error}</Problem>}
          {state.gone && (
            <label className="field">
              <span>Choose the song file again</span>
              <input className="input" type="file" accept="audio/*,video/mp4" onChange={(e) => e.target.files?.[0] && void go(e.target.files[0])} />
            </label>
          )}
          {state.undo && (
            <p role="status">The new draft is in place. Check it, then save.</p>
          )}
          <div className="row-wrap">
            {state.asking ? (
              <>
                <p>This replaces the chart and its timing. Carry on?</p>
                <button type="button" className="btn" onClick={() => void go()}>
                  Replace the chart
                </button>
                <button type="button" className="btn" onClick={() => setState({})}>
                  Keep the chart
                </button>
              </>
            ) : (
              <button type="button" className="btn" onClick={() => setState({ asking: true })}>
                Draft again
              </button>
            )}
            {state.undo && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  onDraft(state.undo!);
                  setState({});
                }}
              >
                Undo the new draft
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
