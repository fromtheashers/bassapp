import { type ReactNode } from "react";
import { Problem } from "../shared/ui";
import { placeWords, STRING_NAMES, type Model, type RoadNote } from "./model";
import styles from "./FixBar.module.css";

export type Fix =
  | { do: "string"; string: number }
  | { do: "fret" | "start" | "end"; by: 1 | -1 }
  | { do: "octave"; by: 1 | -1 }
  | { do: "delete" | "add" };

export type SaveState = { kind: "none" | "saving" | "saved" } | { kind: "failed"; message: string };

interface Props {
  model: Model;
  note: RoadNote | null;
  save: SaveState;
  canUndo: boolean;
  onStep: (by: 1 | -1) => void;
  onFix: (fix: Fix) => void;
  onUndo: () => void;
  onRetry: () => void;
  onDone: (keys: boolean) => void;
}

function Pair({ name, value, less, more, disabled, onStep }: { name: string; value?: ReactNode; less: string; more: string; disabled: boolean; onStep: (by: 1 | -1) => void }) {
  return (
    <div className={styles.pair} role="group" aria-label={name}>
      <span>{name}</span>
      <button type="button" className="key" aria-label={less} disabled={disabled} onClick={() => onStep(-1)}>
        <Arrow back />
      </button>
      {value !== undefined && <b>{value}</b>}
      <button type="button" className="key" aria-label={more} disabled={disabled} onClick={() => onStep(1)}>
        <Arrow />
      </button>
    </div>
  );
}

const Arrow = ({ back }: { back?: boolean }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" aria-hidden="true">
    <path d={back ? "M15 4 7 12l8 8" : "M9 4l8 8-8 8"} />
  </svg>
);

/** Takes the pedals' place while a wrong note is being put right. */
export function FixBar({ model, note, save, canUndo, onStep, onFix, onUndo, onRetry, onDone }: Props) {
  const none = !note;
  return (
    <section className={styles.bar} aria-label="Fix a note">
      <div className={`${styles.part} ${styles.which}`}>
        <button type="button" className="key" aria-label="Previous note" disabled={!model.notes.length} onClick={() => onStep(-1)}>
          <Arrow back />
        </button>
        <p>
          {note ? (
            <>
              <b>{model.nameOf(note.midi)}</b>
              <span>{placeWords(model, note)}</span>
              {note.unsure && <span>The app isn't sure of this one</span>}
            </>
          ) : (
            <span>{model.notes.length ? "Choose a note" : "No notes yet"}</span>
          )}
        </p>
        <button type="button" className="key" aria-label="Next note" disabled={!model.notes.length} onClick={() => onStep(1)}>
          <Arrow />
        </button>
      </div>
      <div className={`${styles.part} ${styles.strings}`} role="group" aria-label="String">
        <span>String</span>
        <div className={styles.keys}>
          {STRING_NAMES[model.strings].map((name, i) => (
            <button type="button" className="key" key={i} disabled={none} aria-pressed={note?.string === i} aria-label={`${name} string`} onClick={() => onFix({ do: "string", string: i })}>
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className={`${styles.part} ${styles.pairs}`}>
        <Pair name="Fret" value={note?.fret ?? "–"} less="One fret lower" more="One fret higher" disabled={none} onStep={(by) => onFix({ do: "fret", by })} />
        <Pair name="Octave" less="One octave lower" more="One octave higher" disabled={none} onStep={(by) => onFix({ do: "octave", by })} />
      </div>
      <div className={`${styles.part} ${styles.pairs}`}>
        <Pair name="Start" less="Start a little earlier" more="Start a little later" disabled={none} onStep={(by) => onFix({ do: "start", by })} />
        <Pair name="End" less="End a little earlier" more="End a little later" disabled={none} onStep={(by) => onFix({ do: "end", by })} />
      </div>
      <div className={styles.actions}>
        <button type="button" className="btn btn-small" onClick={() => onFix({ do: "add" })}>
          Add a note
        </button>
        <button type="button" className="btn btn-small" disabled={none} onClick={() => onFix({ do: "delete" })}>
          Delete
        </button>
        <button type="button" className="btn btn-small" disabled={!canUndo} onClick={onUndo}>
          Undo
        </button>
        <button type="button" className="btn btn-small btn-primary" onClick={(e) => onDone(e.detail === 0)}>
          Done
        </button>
      </div>
      <div className={styles.save}>
        {save.kind === "failed" ? (
          <>
            <Problem>{save.message} Your change is still on the screen.</Problem>
            <button type="button" className="btn btn-small" onClick={onRetry}>
              Save again
            </button>
          </>
        ) : (
          <p role="status">{save.kind === "saving" ? "Saving" : save.kind === "saved" ? "Saved" : "Changes save by themselves"}</p>
        )}
      </div>
    </section>
  );
}
