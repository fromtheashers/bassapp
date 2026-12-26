import { memo } from "react";
import { clock, offNeckWords, placeWords, STRING_NAMES, type Model } from "./model";
import { useNow, type NowStore } from "./now";
import styles from "./Practice.module.css";

interface Props {
  model: Model;
  now: NowStore;
}

/** Top left of the road: the note to play, where it is, and the one after. */
export const NoteReadout = memo(function NoteReadout({ model, now, id }: Props & { id: string }) {
  const note = model.notes[useNow(now, (n) => n.note)];
  const next = model.notes[useNow(now, (n) => n.next)];
  const shown = note ?? next;
  const doubt = (n: typeof note) => (n.unsure ? "?" : "");
  let where = "";
  let then = "";
  if (note) {
    where = placeWords(model, note) + doubt(note);
    if (next) then = next.string === note.string && next.fret === note.fret ? "Then the same again" : `Then ${placeWords(model, next)}${doubt(next)}`;
  } else if (next) {
    where = "Rest";
    then = `Then ${placeWords(model, next)}${doubt(next)}`;
  } else if (model.notes.length) where = "No more notes";
  const off = shown ? offNeckWords(model, shown) : "";
  return (
    <div className={styles.left} id={id}>
      {shown && (
        <b className={styles.note} data-string={note ? STRING_NAMES[model.strings][note.string] : undefined}>
          {model.nameOf(shown.midi)}
        </b>
      )}
      <p className={styles.where}>{where}</p>
      <p className={styles.then}>{then}</p>
      {off && <p className={styles.off}>{off}</p>}
    </div>
  );
});

/** Top right: the section, the bar, and this line's chords. */
export const ChordReadout = memo(function ChordReadout({ model, now }: Props) {
  const at = useNow(now, (n) => n.bar);
  const bar = model.bars[at];
  if (!bar) return null;
  const line = Math.floor(bar.barInSection / 4) * 4;
  const first = bar.index - bar.barInSection + line;
  const bars = model.bars.slice(first, Math.min(first + 4, first - line + bar.barsInSection));
  return (
    <>
      <p className={styles.place}>
        {bar.sectionLabel}, bar {bar.barInSection + 1} of {bar.barsInSection}
      </p>
      <ol className={styles.chords}>
        {bars.map((b) => (
          <li key={b.index} aria-current={b === bar || undefined}>
            {b.chords.map((c) => c.symbol ?? "N.C.").join(" ")}
          </li>
        ))}
      </ol>
    </>
  );
});

/** One block per section, as wide as the section is long. */
export const SongMap = memo(function SongMap({ model, now, onSection }: Props & { onSection: (section: number) => void }) {
  const at = useNow(now, (n) => n.section);
  return (
    <nav className={styles.map} aria-label="Song sections" style={{ ["--count" as string]: model.sections.length }}>
      {model.sections.map((s, i) => (
        <button type="button" key={i} aria-label={`Go to ${s.label}`} aria-current={i === at || undefined} style={{ flexGrow: s.end - s.start }} onClick={() => onSection(i)}>
          <span>{s.label}</span>
        </button>
      ))}
    </nav>
  );
});

export function PlayTime({ now, end }: { now: NowStore; end: number }) {
  const second = useNow(now, (n) => n.second);
  return (
    <>
      {clock(second)}
      <span className={styles.total}> of {clock(end)}</span>
    </>
  );
}
