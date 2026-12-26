import { type RefObject, type SyntheticEvent } from "react";
import { mod12, noteName, parseKey, prefersFlats } from "@/lib/music/chords";
import styles from "./EditSongPage.module.css";

// The chords of the key, in the order a song usually leans on them.
const MAJOR: [number, string][] = [[0, ""], [5, ""], [7, ""], [9, "m"], [2, "m"], [4, "m"]];
const MINOR: [number, string][] = [[0, "m"], [8, ""], [10, ""], [3, ""], [5, "m"], [7, "m"]];

function keyChords(name: string): string[] {
  const key = parseKey(name);
  if (!key) return [];
  return (key.minor ? MINOR : MAJOR).map(([step, q]) => noteName(mod12(key.tonic + step), prefersFlats(key)) + q);
}

/** Symbols and chords as buttons, since | [ ] and . are buried on phone keyboards. */
export function ChartKeys({ textarea, value, onChange, songKey }: { textarea: RefObject<HTMLTextAreaElement | null>; value: string; onChange: (v: string) => void; songKey: string }) {
  const insert = (text: string) => {
    const box = textarea.current;
    if (!box) return;
    const before = value.slice(0, box.selectionStart);
    const after = value.slice(box.selectionEnd);
    const line = text.startsWith("[");
    const add = line
      ? `${before === "" || before.endsWith("\n") ? "" : "\n"}${text}\n`
      : `${before === "" || /\s$/.test(before) ? "" : " "}${text}${after.startsWith(" ") ? "" : " "}`;
    onChange(before + add + after);
    const caret = before.length + add.length;
    requestAnimationFrame(() => {
      box.focus();
      box.setSelectionRange(caret, caret);
    });
  };
  // Pressing a key mustn't take focus from the chart, or the phone keyboard closes.
  const keep = (e: SyntheticEvent) => e.preventDefault();
  return (
    <div className={styles.chartKeys} role="toolbar" aria-label="Chart symbols and chords">
      {["|", ".", ...keyChords(songKey), "[Verse]", "[Chorus]", "[Bridge]", "N.C."].map((k) => (
        <button key={k} type="button" className="key" onPointerDown={keep} onMouseDown={keep} onClick={() => insert(k)}>
          {k}
        </button>
      ))}
    </div>
  );
}
