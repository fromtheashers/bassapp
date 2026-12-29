import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { guessSong, type VideoFacts } from "@/lib/videoInfo";
import { youtubeId } from "@/lib/youtube";
import type { Song, SongSummary } from "@/lib/types";
import { api, listSongs, updateSong } from "../shared/api";
import { useWakeLock } from "../shared/useWakeLock";
import { PulseBars } from "../shared/PulseBars";
import { Choice, HelperNote, Problem } from "../shared/ui";
import { needsFiveStrings, runImport, STEPS, titleFromFile, type Audio, type Details, type Progress, type Step } from "./flow";
import { videoFacts } from "./videoFacts";
import { savedSong } from "./saved";
import { SpotifySearch } from "./SpotifySearch";
import styles from "./AddSongPage.module.css";

const NAMES: Record<Step, string> = {
  prepare: "Get the audio",
  separate: "Separate the bass",
  listen: "Find the bass notes",
  draft: "Work out the chords",
  save: "Save the song",
};

const EMPTY: Details = { title: "", artist: "", artworkUrl: "", spotifyUrl: "" };

type Phase = { kind: "form"; error?: string } | { kind: "working"; progress: Progress } | { kind: "low"; song: Song; busy?: boolean; error?: string };

export default function AddSongPage() {
  const navigate = useNavigate();
  const [link, setLink] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [details, setDetails] = useState<Details>(EMPTY);
  const [beatsPerBar, setBeats] = useState(4);
  const [strings, setStrings] = useState<4 | 5>(4);
  const [phase, setPhase] = useState<Phase>({ kind: "form" });
  const [looking, setLooking] = useState(false);
  const [over, setOver] = useState(false);
  const [songs, setSongs] = useState<SongSummary[]>([]);
  const askedSongs = useRef(false);
  const run = useRef<AbortController | null>(null);
  const latest = useRef(details);
  /** Fields the person typed or picked; nothing overwrites those. */
  const own = useRef(new Set<keyof Details>());
  useEffect(() => {
    latest.current = details;
  }, [details]);

  const videoId = youtubeId(link);
  const saved = savedSong(songs, videoId);
  const working = phase.kind === "working";
  useWakeLock(working);

  useEffect(() => () => run.current?.abort(), []);
  useEffect(() => {
    if (!working) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [working]);

  const fill = (found: Partial<Details>) =>
    setDetails((d) => {
      const next = { ...d };
      for (const k of Object.keys(EMPTY) as (keyof Details)[]) if (!own.current.has(k)) next[k] = found[k] ?? "";
      latest.current = next;
      return next;
    });

  // The song list is loaded once, to say when a link's song is already saved. Without it, nothing is said.
  useEffect(() => {
    if (!videoId || askedSongs.current) return;
    askedSongs.current = true;
    listSongs().then(setSongs, () => {});
  }, [videoId]);

  // A pasted link fills in the title and artist by itself.
  useEffect(() => {
    if (!videoId) return;
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      setLooking(true);
      const facts: VideoFacts | null = await videoFacts(videoId, api, stop.signal);
      if (stop.signal.aborted) return;
      setLooking(false);
      if (facts) {
        const g = guessSong(facts);
        fill({ title: g.title, artist: g.artist, spotifyUrl: g.spotifyUrl });
        if (g.beatsPerBar && [3, 4, 6].includes(g.beatsPerBar)) setBeats(g.beatsPerBar);
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      stop.abort();
      setLooking(false);
    };
  }, [videoId]);

  const choose = (f: File | undefined) => {
    if (!f) return;
    setFile(f);
    setLink("");
    setPhase({ kind: "form" });
    fill(titleFromFile(f.name));
  };

  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (!working) choose(e.dataTransfer.files[0]);
  };

  const type = (k: "title" | "artist", v: string) => {
    if (v) own.current.add(k);
    else own.current.delete(k);
    setDetails((d) => ({ ...d, [k]: v }));
  };

  const audio: Audio | null = file ? { kind: "file", file } : videoId ? { kind: "youtube", videoId } : null;

  const start = async (e: FormEvent) => {
    e.preventDefault();
    if (!audio) {
      setPhase({ kind: "form", error: link.trim() ? "That isn't a YouTube video link. Copy the link from the video's page, or choose a song file." : "Paste a YouTube link or choose a song file first." });
      return;
    }
    const stop = new AbortController();
    run.current = stop;
    setPhase({ kind: "working", progress: { step: "prepare", label: "Starting", percent: null } });
    try {
      const song = await runImport({
        audio,
        beatsPerBar,
        strings,
        details: () => latest.current,
        signal: stop.signal,
        onProgress: (progress) => !stop.signal.aborted && setPhase({ kind: "working", progress }),
      });
      if (run.current !== stop) return;
      if (song.strings === 4 && needsFiveStrings(song.bassNotes)) setPhase({ kind: "low", song });
      else void navigate(`/songs/${song.id}`);
    } catch (err) {
      if (stop.signal.aborted) return;
      console.warn(err);
      const why = err instanceof Error && err.message ? err.message : "Something went wrong.";
      setPhase({ kind: "form", error: `${why} Nothing was saved, and what you typed is still here.` });
    }
  };

  const cancel = () => {
    run.current?.abort();
    run.current = null;
    setPhase({ kind: "form" });
  };

  const switchToFive = async (song: Song) => {
    setPhase({ kind: "low", song, busy: true });
    try {
      await updateSong(song.id, { ...song, strings: 5 });
      void navigate(`/songs/${song.id}`);
    } catch (err) {
      setPhase({ kind: "low", song, error: err instanceof Error ? err.message : "That didn't save. Try again." });
    }
  };

  if (phase.kind === "low") {
    return (
      <div className={styles.page}>
        <h1>Add song</h1>
        <section className={`screen ${styles.stack}`}>
          <h2>“{phase.song.title}” is saved</h2>
          <p role="status">Some notes are lower than the low E. A 5-string bass can play them as written.</p>
          {phase.error && <Problem>{phase.error}</Problem>}
          <div className="row-wrap">
            <button type="button" className="btn btn-primary" disabled={phase.busy} onClick={() => void switchToFive(phase.song)}>
              Use 5 strings
            </button>
            <button type="button" className="btn" disabled={phase.busy} onClick={() => void navigate(`/songs/${phase.song.id}`)}>
              Keep 4 strings
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className={styles.page} onDragOver={(e) => e.preventDefault()} onDrop={drop}>
      <h1>Add song</h1>
      <HelperNote needed="Start it before adding a song." />
      {phase.kind === "working" && <Working progress={phase.progress} title={details.title} onCancel={cancel} />}
      <form className={`screen ${styles.stack}`} onSubmit={start} noValidate hidden={working}>
        <div>
          <label className="field">
            <span>YouTube link</span>
            <input
              className="input"
              type="url"
              inputMode="url"
              placeholder="https://www.youtube.com/watch?v=…"
              value={link}
              onChange={(e) => {
                setLink(e.target.value);
                setFile(null);
                setPhase({ kind: "form" });
              }}
            />
          </label>
          {/* Always there, so that a screen reader hears the message arrive. */}
          <p role="status" className={styles.saved}>
            {saved && (
              <>
                You already have this song: {saved.title}. <Link to={`/songs/${saved.id}`}>Open it</Link>
              </>
            )}
          </p>
        </div>
        <div className={styles.drop} data-over={over || undefined} onDragEnter={() => setOver(true)} onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}>
          <label className={`btn ${styles.file}`}>
            Choose a song file
            <input
              type="file"
              className="visually-hidden"
              accept="audio/*,video/mp4,.mp3,.m4a,.wav,.flac,.ogg,.opus,.webm,.aac"
              onChange={(e) => {
                choose(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          <span role="status">{file ? `Chosen: ${file.name}` : "Or drop a file here. Use this when a link doesn't work."}</span>
        </div>
        <div className={styles.fields}>
          <label className="field">
            <span>Title</span>
            <input className="input" value={details.title} maxLength={200} onChange={(e) => type("title", e.target.value)} />
          </label>
          <label className="field">
            <span>Artist</span>
            <input className="input" value={details.artist} maxLength={200} onChange={(e) => type("artist", e.target.value)} />
          </label>
        </div>
        {looking && <p role="status">Looking up the title and artist…</p>}
        {details.artworkUrl && (
          <figure className={styles.art}>
            <img src={details.artworkUrl} alt={`Artwork for ${details.title}`} />
            <figcaption>
              <a href={details.spotifyUrl} target="_blank" rel="noreferrer">
                Open in Spotify
              </a>
            </figcaption>
          </figure>
        )}
        <SpotifySearch
          onPick={(p) => {
            own.current = new Set(["title", "artist", "artworkUrl", "spotifyUrl"]);
            setDetails(p);
          }}
        />
        <div className={styles.choices}>
          <Choice label="Beats per bar" value={beatsPerBar} onChange={setBeats} options={[[4, "4"], [3, "3"], [6, "6"]]} />
          <Choice<4 | 5> label="Bass strings" value={strings} onChange={setStrings} options={[[4, "4"], [5, "5"]]} />
        </div>
        {phase.kind === "form" && phase.error && <Problem>{phase.error}</Problem>}
        <button type="submit" className={`btn btn-primary ${styles.go}`}>
          {phase.kind === "form" && phase.error ? "Try again" : "Prepare song"}
        </button>
        <p className={styles.fine}>Takes a few minutes. Keep this page open. The sound is saved privately when the song first opens, so it plays later without your home computer.</p>
      </form>
    </div>
  );
}

function Working({ progress, title, onCancel }: { progress: Progress; title: string; onCancel: () => void }) {
  const at = STEPS.indexOf(progress.step);
  return (
    <section className={`screen ${styles.stack}`} aria-label="Progress">
      <h2>Preparing {title ? `“${title}”` : "your song"}</h2>
      <ol className={styles.steps}>
        {STEPS.map((step, i) => (
          <li key={step} data-state={i < at ? "done" : i === at ? "now" : "next"} aria-current={i === at ? "step" : undefined}>
            <span className={styles.node} aria-hidden="true">
              {i < at ? (
                <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m3.5 8.5 3 3 6-7" />
                </svg>
              ) : (
                i + 1
              )}
            </span>
            <span>{NAMES[step]}</span>
            <span className="tnum">{i < at ? "Done" : i > at ? "Next" : progress.percent === null ? "Working" : `${Math.round(progress.percent)}%`}</span>
            {i === at && <PulseBars percent={progress.percent} className={styles.bar} />}
          </li>
        ))}
      </ol>
      <p role="status">{progress.label}</p>
      <button type="button" className={`btn ${styles.go}`} onClick={onCancel} disabled={progress.step === "save"}>
        Cancel
      </button>
    </section>
  );
}
