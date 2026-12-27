import { Link } from "react-router";
import type { Song } from "@/lib/types";
import { HelperNote, Problem } from "../shared/ui";
import type { useAudio } from "./useAudio";
import styles from "./Practice.module.css";

interface Props {
  song: Song;
  audio: ReturnType<typeof useAudio>;
  hasBars: boolean;
  /** The song is loaded and playing, but the browser won't let the sound out. */
  blocked: boolean;
}

/** One line above the road: how the sound is coming along, or what is missing. Gone when all is well. */
export function AudioStrip({ song, audio, hasBars, blocked }: Props) {
  const { phase, retry, chooseFile } = audio;
  const lacks = !song.bassNotes.length && !hasBars ? "bass notes or chord times" : !song.bassNotes.length ? "bass notes" : !hasBars ? "chord times" : null;
  if (phase.kind === "ready" && !lacks && !blocked) return null;
  return (
    <div className={styles.strip}>
      {lacks && (
        <div className={styles.line}>
          <p>This song has no {lacks} yet.</p>
          <Link to={`/songs/${song.id}/edit`}>Open the editor</Link>
        </div>
      )}
      {blocked && (
        <div className={styles.line}>
          <Problem>This device is holding the sound back. Press pause, then play again.</Problem>
        </div>
      )}
      {phase.kind === "preparing" && (
        <div className={styles.line}>
          <p role="status">{phase.label}</p>
          {phase.percent !== null && (
            <>
              <span className={styles.meter} aria-hidden="true">
                <span style={{ transform: `scaleX(${phase.percent / 100})` }} />
              </span>
              <span>{Math.round(phase.percent)}%</span>
            </>
          )}
        </div>
      )}
      {phase.kind === "failed" && (
        <div className={styles.line}>
          {phase.helperOff ? <HelperNote needed="You can still practise without sound." /> : <Problem>{phase.message}</Problem>}
          {phase.needsFile && (
            <label className={`key ${styles.file}`}>
              Choose the file
              <input
                type="file"
                accept="audio/*,video/mp4"
                className="visually-hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) chooseFile(file);
                }}
              />
            </label>
          )}
          {!phase.needsFile && (
            <button type="button" className="key" onClick={retry}>
              Try again
            </button>
          )}
        </div>
      )}
    </div>
  );
}
