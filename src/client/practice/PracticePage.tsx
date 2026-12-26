import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import type { Song } from "@/lib/types";
import { ApiError, getSong } from "../shared/api";
import { Problem } from "../shared/ui";
import { Practice } from "./Practice";
import styles from "./Practice.module.css";

export default function PracticePage() {
  const { id = "" } = useParams();
  return <Loader key={id} id={id} />;
}

function Loader({ id }: { id: string }) {
  const [song, setSong] = useState<Song | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const control = new AbortController();
    getSong(id, control.signal).then(setSong, (e: unknown) => {
      if (!control.signal.aborted) setError(e instanceof ApiError ? e.message : "That didn't work. Try again.");
    });
    return () => control.abort();
  }, [id, attempt]);

  if (song) return <Practice song={song} />;
  return (
    <div className={styles.waiting}>
      {error ? (
        <>
          <Problem>{error}</Problem>
          <div className="row-wrap">
            <button
              type="button"
              className="btn btn-small"
              onClick={() => {
                setError(null);
                setAttempt(attempt + 1);
              }}
            >
              Try again
            </button>
            <Link to="/" className="btn btn-small">
              Songs
            </Link>
          </div>
        </>
      ) : (
        <p className="muted">Opening the song</p>
      )}
    </div>
  );
}
