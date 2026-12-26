# Improvements

## Measured
- Main calculations for a 4-minute song: 0.5 to 8 ms each. For a 10-minute song: at most 28 ms. Nothing to gain.
- Waiting after the helper finishes, on a first visit at 20 Mbit/s: **11.9 s** (12.0, 11.9), nearly all of it downloading the chord
  finder (14.8 MB and 9.5 MB). Command: `node imp/warm.cjs` against `vite preview`, with a stand-in helper that takes 16 s.

IMP-1 · Performance
Finding: the chord finder is only downloaded once the helper has finished (`import/analyse.ts`, `chordModel.ts` `load`).
Change: start loading it when the import starts.
Impact: High. About 10 s less waiting each time the browser doesn't already have it.
Risk: Low. If the early load fails, it is tried again at the usual moment.
Verification: the command above, before and after; same key and chart.
Decision: EXECUTE. Additive, inside this run's files.

IMP-2 · User experience
Finding: adding a YouTube link that is already saved prepares it again for minutes and makes a second copy (`AddSongPage.tsx`).
Change: say "You already have this song" with a link to open it. Adding it again stays possible.
Impact: Medium. Saves minutes and keeps the list tidy.
Risk: Low. A message only.
Verification: browser check with a saved and an unsaved link.
Decision: EXECUTE. Additive.

IMP-3 · User experience
Finding: keys 1 to 5, the arrows and Space work the whole screen, and a foot pedal can use them, but nothing says so.
Change: a short key list in the Chart panel, and `aria-keyshortcuts` on the controls.
Impact: Medium. Playing hands-free is the point of these keys.
Risk: Low.
Verification: browser check and screenshots.
Decision: EXECUTE. Additive.

## Results (checked by the orchestrator)
- IMP-1: KEPT. 11.9 s to 1.0 s (0.9, 1.1), same command, same key and chart.
- IMP-2: KEPT. Browser check re-run, 0 failures.
- IMP-3: KEPT. The list matches the code. Now also shown on tablets, which the brief had hidden by mistake.
- With all three in: 196 site tests, 18 helper tests, 31 Python tests, lint, types, build and audit pass. 38 practice checks, 15 import
  checks and the sound measurements pass.
- To undo one, copy its files from `baseline/` back over the originals, without the `.txt` ending.

## Recommended, not executed
IMP-4 · Performance. Send compressed sound (about 6 MB a song in place of about 40 MB) if the home connection's upload is slow.
Decision: RECOMMEND. Changes the helper's format and the "sounds like the original" promise. Decide after trying a real song.

IMP-5 · User experience. Warn about unsaved chart edits on the browser's Back button.
Decision: RECOMMEND. Changes how the site's pages are wired. Unsaved text is already kept and offered again.

IMP-6 · Performance. Free the sound's second copy when playing slowed down (about 170 MB for a 4-minute song, an estimate).
Decision: RECOMMEND. Needs trying on a real phone first.
