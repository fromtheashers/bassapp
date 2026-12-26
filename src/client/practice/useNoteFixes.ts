import { useCallback, useEffect, useRef, useState } from "react";
import type { BassNote, Song, SongInput } from "@/lib/types";
import { ApiError, updateSong } from "../shared/api";
import type { SaveState } from "./FixBar";

const WAIT_MS = 500;

function inputOf(song: Song, bassNotes: BassNote[]): SongInput {
  const input: Partial<Song> = { ...song, bassNotes };
  delete input.id;
  delete input.createdAt;
  delete input.updatedAt;
  return input as SongInput;
}

/** The song's notes with the user's corrections: shown at once, saved a moment later, and undone one by one. */
export function useNoteFixes(song: Song) {
  const [notes, setNotes] = useState(song.bassNotes);
  const [undo, setUndo] = useState<BassNote[][]>([]);
  const [save, setSave] = useState<SaveState>({ kind: "none" });
  const work = useRef({ notes: song.bassNotes, saved: song.bassNotes, busy: false, timer: 0 });

  const send = useCallback(async () => {
    const w = work.current;
    clearTimeout(w.timer);
    if (w.busy || w.notes === w.saved) return;
    w.busy = true;
    // One at a time and always the latest, so an older save can't land on top of a newer one.
    while (w.notes !== w.saved) {
      const sending = w.notes;
      setSave({ kind: "saving" });
      try {
        await updateSong(song.id, inputOf(song, sending));
        w.saved = sending;
        setSave({ kind: "saved" });
      } catch (e) {
        setSave({ kind: "failed", message: e instanceof ApiError ? e.message : "That didn't save." });
        break;
      }
    }
    w.busy = false;
  }, [song]);

  const show = useCallback(
    (next: BassNote[]) => {
      const w = work.current;
      w.notes = next;
      setNotes(next);
      clearTimeout(w.timer);
      w.timer = window.setTimeout(() => void send(), WAIT_MS);
    },
    [send],
  );

  const change = useCallback(
    (next: BassNote[]) => {
      const before = work.current.notes;
      setUndo((u) => [...u.slice(-49), before]);
      show(next);
    },
    [show],
  );

  const undoLast = useCallback(() => {
    if (!undo.length) return;
    setUndo(undo.slice(0, -1));
    show(undo[undo.length - 1]);
  }, [undo, show]);

  // Leaving the page saves what is waiting; closing the tab asks first if it can't be saved.
  useEffect(() => {
    const w = work.current;
    const leaving = (e: BeforeUnloadEvent) => {
      if (w.notes === w.saved) return;
      void send();
      e.preventDefault();
    };
    window.addEventListener("beforeunload", leaving);
    return () => {
      window.removeEventListener("beforeunload", leaving);
      void send();
    };
  }, [send]);

  return { notes, change, undo: undoLast, canUndo: undo.length > 0, save, retry: send };
}
