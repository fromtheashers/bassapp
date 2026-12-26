RUN: 20261226-0449-bass-practice-app
WORKSTREAM: WS-4: Practice screen

OBJECTIVE
The app teaches songs on bass guitar. This is its main screen: the notes to play come down a road towards the neck in time with the song, with the bass in, out or alone, slowed down, looped and with suggested fills.

TASK
In /home/user/bassapp, build the player in `src/lib/player/` and the practice page in `src/client/practice/`, replacing the placeholder `PracticePage.tsx`.

CONTEXT
The user chose this design after seeing seven. `DESIGN.md` states it, and the working mock is `docs/design/7-night-drive-with-pedals.html`: open it, press play, and match its look and layout. Its drawing maths (the script's `D.size` and `D.frame`) can be reused. DESIGN.md wins over the mock.
- React 19, TypeScript, CSS modules, vitest; alias `@/` = `src/`. No new packages. `signalsmith-stretch` 1.3 is installed (MIT, AudioWorklet).
- `/songs/:id` already has no site header; `main` there is an unpadded box as tall as the window. String colours and the other tokens are in `styles.css`.
- Audio is held in memory only. Never store it (no cache, IndexedDB or localStorage). The repo is public: no audio files or personal details.

What you build on (all done and tested)
- `getSong`, `updateSong` in `src/client/shared/api.ts`; `useWakeLock`; `ChartView` (has `activeEvent`, `onSeek`, `onLoopSection`); `Problem`, `Choice`, `HelperNote` in `shared/ui.tsx`; `buildView` in `src/lib/songView.ts`.
- `src/lib/audio-source`: `prepareSong(source, {signal, onProgress})` -> `{duration, file(name, {signal, onBytes})}`; `uploadSong(file)`; `SourceError.code` `offline | gone | busy | failed`. Files: `bass.flac` and `backing.flac` (44.1 kHz stereo; they add up to the original).
- `src/lib/bass`: `placeNotes`, `positionsFor`, `songBars` (bars and beats in seconds; bars vary in length), `suggestFills(song, level)` (notes run end to start and replace the song's own notes between `fill.start` and `fill.end`), `openStrings`. String 0 is the LOWEST string.

Player (`src/lib/player/`)
- Both tracks go through ONE stretch node as four channels, so they can't drift apart, then split into two gains. First prove that four channels work and stay aligned. If they don't, use guitar-app's stretcher in `src/lib/audio/` instead and say so.
- Full song, no bass, bass only: gain changes of about 15 ms, never a restart. With bass, at 100%, it should sound like the original: bypass or prove the stretcher is transparent enough at rate 1.
- Speed 50% to 100% in steps of 5, at the original pitch. Loop a section without a gap. Seek. Position comes from the audio clock with output latency allowed for, never from timers.
- The same interface works with no audio loaded: a silent clock, so the notes and chords can be practised while the helper is off. When audio arrives later it can take over at the same position.
- Suggested fills can be heard: a simple plucked bass made with Web Audio. When Fills is on and the bass is audible, the fill plays in place of the recorded bass for its span; with no bass, the span stays silent for the user to play.
- Keep the drawing at 60 frames a second: no React render per frame.

Page
- Opens at once with chart and notes, while the audio is prepared behind it: real stage and percent on the screen, in a place that doesn't hide the road. When it fails: what happened, a way to try again, and silent practice still works. `gone` (an uploaded song): ask for the file; if the chosen file is a different one (its sha256 differs from the song's), say so and don't use it.
- Layout, keys, colours, pedals and sizes: as in DESIGN.md. The Fills pedal steps Off, Easy, Medium, Advanced (key 5), and shows the word. Loop loops the section playing now; the song map also seeks. Keys must not fire while typing in a field or with a modifier held; Space on a focused button must not act twice.
- Notes the app is unsure of (confidence below about 0.5 and not edited) get the dashed outline and `?`. Unplayable notes (`playable: false`) say so.
- A `Chart` button on the screen opens the full chord chart over the road: current bar marked, tap a bar to go there, and a list of the suggested fills with name, why, and a "Hear it" button that plays from the bar before with the bass on, then puts the settings back. Escape closes it and focus returns. The song's own notes text shows here, and links to Songs and Edit are reachable from the practice page.
- Fix a wrong note: with playback paused, choose a note on the road (or step through notes by keyboard), then change its string and fret, move its pitch, shift its start or end a little, delete it, or add one. Saves through `updateSong` with `edited: true`; it must survive a reload. Undo the last change. Re-place the notes around it with `placeNotes`. If saving fails, say so and keep the change on screen.
- A song without bass notes or timings still opens, with a plain message and a link to the editor.
- Remember speed, bass choice and fill level on this device (localStorage).
- Accessible: the canvas has a text equivalent (current note, next note, bar, chord); when paused and stepping, the note is announced; not announced continuously while playing.
- Before UI work read: `/root/.claude/plugins/synced/f17bb386-f647-4063-aaa3-8ee5453a8909_59201f89-44ef-4607-a6eb-859361144381/emil-design-eng/skills/emil-design-eng/SKILL.md`; in `/home/user/fromtheashers/guitar-app/.claude/skills/`: `design-taste-frontend/references/app-screens.md`, `impeccable/reference/{operate,craft-floor}.md`. The user asked for these.
- Wording: plain, short, sentence case. No jargon.

INPUTS
- /home/user/bassapp/.claude/codebase-index/INDEX.md (read first), DESIGN.md, the mock
- src/lib/{types,songView}.ts, src/lib/bass/index.ts, src/lib/audio-source/index.ts, src/client/shared/{api.ts,ui.tsx,ChartView.tsx}, src/client/{App.tsx,App.module.css,styles.css}
- node_modules/signalsmith-stretch/README.md

SCOPE
Writable: `src/client/practice/`, `src/lib/player/`
Read-only: everything else. If a shared file has a bug that blocks you, report it.
Permitted special actions: run a local dev server and the helper here, and stop both afterwards by process id. Use `/tmp/claude-0/s/572774142280/scratchpad/ws4/` for everything temporary. A repo `.dev.vars` is gitignored; delete it at the end. No commit, push, install, login or deploy.

OUTPUT
As above, with tests. You have about 60 turns: batch commands. Order: prove the four-channel player, then the screen, then note fixing, then polish.

ACCEPTANCE CRITERIA
1. Bass and backing stay within 5 ms of each other after 3 minutes at 100% and at 60% speed.
2. Switching full, no bass and bass only does not stop playback.
3. In a browser test, the highlighted note and bar match the song data at 10 sampled times, within 60 ms, at 100% and at 60%, and after a seek and a loop.
4. A wrong note can be moved, re-pitched or deleted, and stays fixed after a reload.
5. Everything is reachable by keyboard and nothing overflows at DESIGN.md's five sizes.
6. With bass at 100%, the output matches bass plus backing (state the measured difference).
7. Every song with at least two sections offers fills at three levels, each shown on the road and heard.
8. With the helper off, the screen still opens and plays silently, and says how to start the helper.
9. The screen matches DESIGN.md, with 4 and 5 strings, and runs at about 60 frames a second at 1440x900 with a full song of notes.

VERIFICATION
- `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` pass.
- Criteria 1 and 6: measure with an OfflineAudioContext in Chromium if the stretch node supports it, or by recording the node's output, using click tracks generated in code. Don't wait 3 real minutes if it can be rendered faster.
- Browser tests with Playwright (`require('playwright')`; Chromium is installed; name scripts `.cjs`; start it with `--autoplay-policy=no-user-gesture-required`). The previous worker's scripts in `/tmp/claude-0/s/572774142280/scratchpad/ws5/` show how to stub the helper (`stub.cjs`), set the helper's row in the local database (`row.sh`) and use the real one (`real.cjs`, `gen.py`); read them, don't change them. Do one run with the real helper's FLAC files.
- Screenshots at the five sizes in `ws4/shots/`: playing, paused with a note chosen, chart open, preparing, failed, helper off, 5 strings, a high note above fret 12, a fill on the road. Look at them next to the mock and fix what is worse.
- `node /home/user/fromtheashers/guitar-app/.claude/skills/design-taste-frontend/scripts/inspect.mjs <page> --app --out <dir in ws4>`: 0 failures, or explain each. The solid pedal edge (`button-fx`) is intended.

STOP CONDITIONS
Stop and report BLOCKED if neither stretcher can keep the two tracks aligned, or if something needs a new package.
