STATUS: DONE

Nobody has listened to it by ear: every audio result below is a measurement in headless Chromium. Please have a person listen to slowed-down playback and a loop.

DELIVERABLES
- /home/user/bassapp/src/lib/player/: the player. `engine.ts` plays bass and backing as one four-channel source. `player.ts` handles play, seek, speed, bass choice, loop and fills. `timeline.ts` holds position maths, `pluck.ts` the plucked bass for fills, plus types and tests.
- /home/user/bassapp/src/client/practice/: the practice page. It has the road and neck (canvas), readouts, song map, pedals, chord chart with fills and "Hear it", note fixing with undo, sound preparing/failed/helper-off states, remembered settings, and tests.

ACCEPTANCE CRITERIA
1. Bass and backing within 5 ms after 3 minutes: MET. Largest gap 0.0227 ms at 100% and at 60%, the same at 180 s (189 clicks over 190 s, OfflineAudioContext).
2. Switching bass doesn't stop playback: MET. Position moved 0.752 s in 0.752 s, with no new start.
3. Highlighted note and bar match the song: MET. 10/10 samples right at 100%, at 60%, after a seek, and in a loop at 60% and 100%. Screen was at most 9 ms from the audio clock.
4. Notes can be moved, re-pitched and deleted, and stay fixed after reload: MET. Adding and undo also survive. A failed save keeps the change and can be retried.
5. Keyboard and no overflow: MET. Tab reached every control with a visible focus ring: 18 on the practice view, 26 in fixing, 82 in the chart (checked at one window size). `shots.cjs` found 0 page or control overflows over 11 states at five sizes. Some labels shorten; see OPEN ISSUES.
6. With bass at 100% equals bass plus backing: MET. Difference -150.8 dB with test tracks and -154.1 dB with the real helper's FLACs.
7. Fills at three levels, on the road and heard: MET on the test song. It has 7 sections and got 6 fills at each level; fill peak about 0.46 with the recorded bass at 0 during it. Not every possible song was tried.
8. Helper off: MET. The page opens, plays silently and shows "How to start it". Sound later takes over at the same place (0 ms jump).
9. Matches DESIGN.md, 4 and 5 strings, about 60 fps: MET. 60.2 fps at 1440x900 with a 1:57 song (95% of frames within 17.8 ms; worst 31.8 ms on dev, 20.8 ms on the production build). I compared the screenshots with the mock by eye.

MEASUREMENTS
- Not applicable (no baseline in the brief).

VERIFICATION RUN
Scripts are in /tmp/claude-0/s/572774142280/scratchpad/ws4/ and need `NODE_PATH=/usr/local/lib/node_modules_global`.
- `npm test`: 21 files, 190 tests passed.
- `npm run lint`, `npm run typecheck`: no errors shown.
- `npm run build`: built. One wrangler warning about proxy variables in this environment.
- `node audio.cjs`: criteria 1 and 6 as above. The live player missed no clicks at 100%, 60%, 70%, after a seek or in loops; largest placement error 6.6 ms.
- `node criteria.cjs` (dev server): 38 passed, 0 failures.
- `BASE=http://localhost:5197 node criteria.cjs` (production build): 38 passed, 0 failures. An earlier run stopped partway because my test script looked up a component by name, which the build shortens. I changed the script, not the app.
- `BASE=http://localhost:5197 node prodsound.cjs`: production output audible at 100% and 60%, 0 of 40 quiet readings each.
- `node real.cjs` (real helper, `Walking Home.wav`): real separation, FLACs loaded in 34 s. After matching volume, output differs from the original file by -81.2 dB. The keyboard slow-down here went to 90%, not 60%.
- `node shots.cjs`: "0 bad". Screenshots in `ws4/shots/`; `sheet-*.png` are the overviews.
- `node keys.cjs`: keyboard result above. `node rm.cjs`: with reduced motion the road steps (7 pictures in 2.5 s) instead of scrolling.
- `inspect.mjs <page> --app`, run on saved copies of three views, does NOT reach 0 failures: practice 1, fixing 2, chart 3 plus 1 warning. All explained:
  - `heavy-shadow` (all three) and `button-fx` (fixing, chart): the solid pedal edge from the design.
  - `covered-text` (chart): the open chart covers the road on purpose.
  - `no-data-hue` warning (chart): the chord chart is neutral.

FILES CHANGED
- /home/user/bassapp/src/client/practice/: `PracticePage.tsx` (replaced). New: `Practice.tsx`, `Practice.module.css`, `Pedals.tsx`, `Readouts.tsx`, `RoadView.tsx`, `road.ts`, `model.ts`, `model.test.ts`, `now.ts`, `edits.ts`, `edits.test.ts`, `useNoteFixes.ts`, `useAudio.ts`, `AudioStrip.tsx`, `FixBar.tsx`, `FixBar.module.css`, `ChartPanel.tsx`, `ChartPanel.module.css`, `settings.ts`
- /home/user/bassapp/src/lib/player/ (all new): `engine.ts`, `player.ts`, `timeline.ts`, `timeline.test.ts`, `pluck.ts`, `pluck.test.ts`, `signalsmith.d.ts`, `index.ts`
- Outside git: `npm run build` refreshed `dist/`. In the local database I deleted my three leftover test songs and left five older ones ("Walking Home" x2, "A Very Long Song Title..." x3) that predate my work.
- The dev server, preview server and helper are stopped, and `.dev.vars` is deleted.

ASSUMPTIONS
- At 100% the recording plays untouched, because the stretcher audibly changes sound even at normal speed (error about 3 dB above the signal). It is used only below 100%.
- Edits save by themselves. Start and end move in 0.03 s steps. Fixing controls take the pedals' place.
- During a rest the coming note shows in grey with "Rest".
- With "No bass", a fill's span is silent for the user to play, as briefed.
- A loop follows the user when they jump to another section. "Hear it" ends paused at the earlier place.
- On short phones the "Then..." line is hidden, and in phone fix mode the song map and large note are hidden, so the road has room.
- The neck moves up for high notes. A distant note outside the shown frets waits at the edge.

OPEN ISSUES / QUESTION FOR ORCHESTRATOR
- The local `helper_status` row was overwritten for testing and its original value was not kept. It now holds `https://stub.invalid` with last-seen 0, so the helper shows as off until a real one reports in.
- In the real-helper run the site refused the helper's own address report with a 400, so I set that row by hand. I did not find out why; helper-to-site registration is therefore untested here.
- Real-helper output was 3 dB quieter than the original. The test file is mono, which may be the cause; I did not confirm it.
- Memory, by estimate: about 170 MB for a 4-minute song, roughly double once slowed down. Not tried on a real phone.
- Small visual limits: "Intro" is cut to "Int..." at 1280 and 820 wide, and further beside a long title. Section labels are hidden on phones, where very short sections are narrower than 44 px. With 5 strings, the current and next note discs overlap slightly when they fall on neighbouring strings at the same fret.
- The codebase map and `status.md` still need updating, and nothing is committed.
