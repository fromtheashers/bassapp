import { useCallback, useEffect, useRef, useState } from "react";
import { helperStatus, loadSaved, pack, prepareSong, saveSound, SourceError, uploadSong, type PreparedSong, type Stage } from "@/lib/audio-source";
import type { Player } from "@/lib/player";
import type { Song } from "@/lib/types";

export type AudioPhase =
  | { kind: "preparing"; label: string; percent: number | null }
  | { kind: "ready" }
  | { kind: "failed"; message: string; helperOff: boolean; needsFile: boolean };

const LABELS: Record<Stage, string> = {
  waiting: "Waiting for your home computer",
  fetching: "Getting the audio",
  separating: "Separating the bass",
  listening: "Finding the bass notes",
};
const LOADING: AudioPhase = { kind: "preparing", label: "Loading the sound", percent: null };
const REACHING: AudioPhase = { kind: "preparing", label: "Reaching your home computer", percent: null };

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

/** Gets the song's sound into the player, behind the practice screen: the saved one, or else from the home helper, which is then saved. */
export function useAudio(song: Song, player: Player) {
  const [phase, setPhase] = useState<AudioPhase>(LOADING);
  const job = useRef<AbortController | null>(null);
  const { id, source } = song;
  const needsFile = useRef(false);

  const start = useCallback(
    (prepare: (signal: AbortSignal, onProgress: (p: { stage: Stage; percent: number }) => void) => Promise<PreparedSong>, trySaved: boolean) => {
      job.current?.abort();
      const control = new AbortController();
      job.current = control;
      const { signal } = control;
      const show = (p: AudioPhase) => !signal.aborted && setPhase(p);

      /** True when the saved sound is playing. False when there is none that works, null when it can't be told. */
      const playSaved = async (): Promise<boolean | null> => {
        const saved = await loadSaved(id, { signal, onBytes: (loaded, total) => show({ kind: "preparing", label: "Loading the sound", percent: (100 * loaded) / total }) }).catch(() => undefined);
        signal.throwIfAborted();
        if (!saved) return saved === null ? false : null;
        show({ kind: "preparing", label: "Nearly ready", percent: null });
        return player.loadTracks(saved.bass, saved.backing).then(
          () => true,
          () => false,
        );
      };

      const run = async () => {
        const played = trySaved ? await playSaved() : false;
        signal.throwIfAborted();
        if (played) return show({ kind: "ready" });
        if (trySaved) show(REACHING);
        const ready = await prepare(signal, ({ stage, percent }) => show({ kind: "preparing", label: LABELS[stage], percent: stage === "waiting" ? null : percent }));
        // Both files together make one percentage.
        const got = { bass: [0, 1], backing: [0, 1] };
        const get = (name: "bass" | "backing") =>
          ready.file(`${name}.flac`, {
            signal,
            onBytes: (loaded, total) => {
              got[name] = [loaded, total];
              if (got.bass[0] && got.backing[0]) show({ kind: "preparing", label: "Loading the sound", percent: (100 * (got.bass[0] + got.backing[0])) / (got.bass[1] + got.backing[1]) });
            },
          });
        show({ kind: "preparing", label: "Loading the sound", percent: 0 });
        const [bass, backing] = await Promise.all([get("bass"), get("backing")]);
        signal.throwIfAborted();
        show({ kind: "preparing", label: "Nearly ready", percent: null });
        const file = played === false ? pack({ bass, backing }) : null;
        await player.loadTracks(bass, backing).catch(() => {
          throw new SourceError("This browser couldn't open the sound. Try again, or use another browser.", "failed");
        });
        show({ kind: "ready" });
        if (file) void saveSound(id, source, file);
      };
      run().catch(async (e: unknown) => {
        if (signal.aborted) return;
        control.abort(); // stop the other file
        const known = e instanceof SourceError ? e : null;
        if (known?.code === "gone") needsFile.current = true;
        const off = known?.code === "offline" && (await helperStatus().then((s) => !s.online, () => false));
        if (job.current !== control) return;
        setPhase({
          kind: "failed",
          message: known?.message ?? "Something went wrong getting the sound. Try again.",
          helperOff: off,
          needsFile: needsFile.current,
        });
      });
      return control;
    },
    [player, id, source],
  );

  const fetchSong = useCallback(() => start((signal, onProgress) => prepareSong(source, { signal, onProgress }), true), [start, source]);

  useEffect(() => {
    const control = fetchSong();
    return () => {
      control.abort();
      job.current?.abort();
    };
  }, [fetchSong]);

  const retry = () => {
    needsFile.current = false;
    setPhase(LOADING);
    fetchSong();
  };

  /** Sends an uploaded song's file again, once it is known to be the same one. */
  const chooseFile = (file: File) => {
    setPhase({ kind: "preparing", label: "Checking the file", percent: null });
    start(async (signal, onProgress) => {
      const wrong = new SourceError(`“${file.name}” isn't the file this song was made from. Choose ${source.kind === "upload" ? `“${source.fileName}”` : "the same file"}.`, "gone");
      if (source.kind !== "upload") throw wrong;
      const sha = hex(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
      signal.throwIfAborted();
      if (sha !== source.sha256) throw wrong;
      const sent = await uploadSong(file, {
        signal,
        onProgress: (p) => (p.stage === "fetching" && !signal.aborted ? setPhase({ kind: "preparing", label: "Sending the file to your home computer", percent: p.percent }) : onProgress(p)),
      });
      if (sent.sha256 !== source.sha256) throw wrong;
      needsFile.current = false;
      return sent.prepared;
    }, false);
  };

  return { phase, retry, chooseFile };
}
