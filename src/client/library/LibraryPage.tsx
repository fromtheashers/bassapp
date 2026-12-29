import { useEffect, useState, useSyncExternalStore } from "react";
import { Link } from "react-router";
import { getSaves, onSaves } from "@/lib/audio-source";
import type { SongSummary } from "@/lib/types";
import { ApiError, deleteSong, getSounds, listSongs, type Sounds } from "../shared/api";
import { Choice, HelperNote, Problem } from "../shared/ui";
import { shownSongs, type Sort } from "./list";
import { storageLine, storageWarning } from "./storage";
import styles from "./LibraryPage.module.css";

const words = (e: unknown) => (e instanceof ApiError ? e.message : "That didn't work. Try again.");

export default function LibraryPage() {
  const [songs, setSongs] = useState<SongSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("title");
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    const stop = new AbortController();
    listSongs(stop.signal).then(
      (list) => {
        setError(null);
        setSongs(list);
      },
      (e: unknown) => !stop.signal.aborted && setError(words(e)),
    );
    return () => stop.abort();
  }, [round]);

  // Asked again whenever a song or a saved sound comes or goes.
  const [sounds, setSounds] = useState<Sounds | null>(null);
  const saves = useSyncExternalStore(onSaves, getSaves);
  const savedNow = [...saves.values()].filter((s) => s.state === "saved").length;
  const count = songs?.length;
  useEffect(() => {
    if (count === undefined) return;
    const stop = new AbortController();
    getSounds(stop.signal).then(setSounds, () => {}); // the list works without it
    return () => stop.abort();
  }, [count, savedNow]);
  const warning = sounds && storageWarning(sounds);

  /** Whether a song plays without the home computer, in words. */
  const soundOf = (id: string) => {
    const save = saves.get(id);
    if (save?.state === "saving") return `Saving the sound ${save.percent}%`;
    if (sounds?.songIds.includes(id)) return "Sound saved";
    if (save?.state === "failed") return `Sound not saved. ${save.message}`;
    return sounds && "Sound not saved yet";
  };

  const remove = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      await deleteSong(id);
      setSongs((all) => all && all.filter((s) => s.id !== id));
      setAsking(null);
    } catch (e) {
      setError(words(e));
    } finally {
      setBusy(false);
    }
  };

  const shown = songs ? shownSongs(songs, query, sort) : [];

  return (
    <div className={styles.page}>
      <h1>Songs</h1>
      <HelperNote needed="Songs marked “Sound saved” still play. The others, and adding songs, need it." />
      {warning && <Problem>{warning}</Problem>}
      {error && (
        <div className="row-wrap">
          <Problem>{error}</Problem>
          {!songs && (
            <button type="button" className="btn" onClick={() => setRound((r) => r + 1)}>
              Try again
            </button>
          )}
        </div>
      )}
      {!songs ? (
        !error && <p className="muted">Loading your songs…</p>
      ) : songs.length === 0 ? (
        <section className={`screen ${styles.empty}`}>
          <h2>No songs yet</h2>
          <p>Paste a YouTube link or choose a song file. The app finds the bass line and the chords, ready to practise.</p>
          <Link to="/add" className="btn btn-primary">
            Add your first song
          </Link>
        </section>
      ) : (
        <>
          <div className={styles.tools}>
            <label className={`field ${styles.search}`}>
              <span>Search by title or artist</span>
              <input className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <Choice<Sort> label="Sort by" value={sort} onChange={setSort} options={[["title", "Title"], ["artist", "Artist"], ["changed", "Last changed"]]} />
          </div>
          <div className="screen">
            {shown.length === 0 ? (
              <p>No song matches “{query}”. Check the spelling or clear the search.</p>
            ) : (
              <ul className={styles.list} aria-label="Songs">
                {shown.map((s) => (
                  <li key={s.id} className={styles.row}>
                    <Link to={`/songs/${s.id}`} className={styles.open}>
                      <span className={styles.title}>{s.title}</span>
                      <span className={styles.meta}>
                        {s.artist && <span>{s.artist}</span>}
                        <span>Key of {s.originalKey}</span>
                        {s.bpm > 0 && <span className="tnum">{s.bpm} BPM</span>}
                        {soundOf(s.id) && <span className="tnum">{soundOf(s.id)}</span>}
                      </span>
                    </Link>
                    {asking === s.id ? (
                      <div className={styles.ask} role="group" aria-label={`Delete ${s.title}`}>
                        <p>Delete “{s.title}”? This can't be undone.</p>
                        <button type="button" className="key" disabled={busy} onClick={() => void remove(s.id)}>
                          {busy ? "Deleting…" : "Delete"}
                        </button>
                        <button type="button" className="key" disabled={busy} autoFocus onClick={() => setAsking(null)}>
                          Keep it
                        </button>
                      </div>
                    ) : (
                      <div className={styles.actions}>
                        <Link to={`/songs/${s.id}/edit`} className="key" aria-label={`Edit ${s.title}`}>
                          Edit
                        </Link>
                        <button type="button" className="key" aria-label={`Delete ${s.title}`} onClick={() => setAsking(s.id)}>
                          Delete
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
          {sounds && (
            <p className="muted tnum">
              {storageLine(sounds)}
              {songs.some((x) => !sounds.songIds.includes(x.id)) && " To save a song's sound, open it once with your home computer on."}
            </p>
          )}
        </>
      )}
    </div>
  );
}
