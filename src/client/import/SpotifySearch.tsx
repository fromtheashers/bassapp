import { useState } from "react";
import { api, ApiError } from "../shared/api";
import { Problem } from "../shared/ui";
import styles from "./AddSongPage.module.css";

export interface SpotifyPick {
  title: string;
  artist: string;
  artworkUrl: string;
  spotifyUrl: string;
}

const SETUP = "Spotify search isn't set up yet. You don't need it. To turn it on, follow docs/spotify-setup.md in the project's files.";

/** Optional: fills in the title, artist and artwork. It never brings any audio. */
export function SpotifySearch({ onPick }: { onPick: (p: SpotifyPick) => void }) {
  const [query, setQuery] = useState("");
  const [state, setState] = useState<{ results?: SpotifyPick[]; setup?: boolean; error?: string; busy?: boolean }>({});

  const search = async () => {
    if (!query.trim()) return;
    setState({ busy: true });
    try {
      const r = await api<{ configured: boolean; results: SpotifyPick[] }>(`/api/spotify/search?q=${encodeURIComponent(query.trim())}`);
      setState(r.configured ? { results: r.results } : { setup: true });
    } catch (err) {
      setState({ error: err instanceof ApiError ? err.message : "Search didn't work. Try again." });
    }
  };

  return (
    <details className={styles.spotify}>
      <summary>Find the title, artist and artwork on Spotify (optional)</summary>
      {/* Not a form: this sits inside the add-song form, so Enter is handled here. */}
      <div className={styles.searchRow} role="search">
        <label className="field">
          <span>Song or artist</span>
          <input
            className="input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              void search();
            }}
          />
        </label>
        <button type="button" className="btn" onClick={() => void search()} disabled={state.busy || !query.trim()}>
          {state.busy ? "Searching…" : "Search"}
        </button>
      </div>
      {state.setup && <p role="status">{SETUP}</p>}
      {state.error && <Problem>{state.error}</Problem>}
      {state.results && state.results.length === 0 && <p role="status">Spotify found nothing. Try fewer words.</p>}
      {state.results && state.results.length > 0 && (
        <ul className={styles.results} aria-label="Spotify results">
          {state.results.map((r) => (
            <li key={r.spotifyUrl}>
              {r.artworkUrl && <img src={r.artworkUrl} alt="" width="64" />}
              <span className={styles.resultName}>
                <b>{r.title}</b>
                <span>{r.artist}</span>
                <a href={r.spotifyUrl} target="_blank" rel="noreferrer">
                  Open in Spotify
                </a>
              </span>
              <button type="button" className="key" onClick={() => onPick(r)} aria-label={`Use ${r.title} by ${r.artist}`}>
                Use
              </button>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
