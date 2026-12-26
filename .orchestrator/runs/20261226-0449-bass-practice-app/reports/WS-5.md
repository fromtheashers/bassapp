STATUS: DONE

DELIVERABLES
(all under /home/user/bassapp)
- src/client/library/: song list with search, sort, open, edit, delete with inline confirmation, empty state and helper-off note; list.ts and test.
- src/client/import/: Add song page (link, file picker and drop, optional Spotify, progress, cancel, 5-string offer); flow.ts, analyse.ts, videoFacts.ts, SpotifySearch.tsx; flow test.
- src/client/editor/: edit page with preview, line errors, chart keys, Draft again with undo, unsaved-change warning; remap.ts (remapTimings, restring, keepCorrections), draft.ts; test.
- src/client/shared/ui.tsx (+ css): Problem, Choice, HelperNote. Shared styles restyled to DESIGN.md.
- src/client/{App.tsx,App.module.css,App.test.tsx,styles.css}, index.html: new shell and tokens including the five string colours. The header is hidden on /songs/:id, where main is a 100dvh box with no padding (for the practice screen).
- src/server/routes/{index,helper,videoInfo,spotify}.ts and routes.test.ts.
- src/lib/audio-source/index.ts (+ test): the fixed interfaces exactly as specified.
- README.md and docs/spotify-setup.md.

Mid-task addition (4/5 string switch): done as restring() in src/client/editor/remap.ts, tested in remap.test.ts. 4 to 5 adds 1. 5 to 4 subtracts 1, and a low-B note loses string and fret but keeps the note and its edited flag as it was.

ACCEPTANCE CRITERIA
1. YouTube and upload to finished song: MET. Stubbed-helper browser run (scratchpad/ws5/stub.cjs) 15/15 PASS, including both. A real upload with the real helper (real.cjs) finished in about 31 s with title and artist from the file name, key G, 99 BPM (generated at 100), chart Em C G D as generated, and bass notes MIDI 28/36/31/38.
2. Search, sort, delete asks, failed or cancelled import: MET. Same run; song count unchanged after a failure and after a cancel, and the job was DELETEd.
3. Helper offline: MET. Saved song opened in the editor and showed the start steps.
4. Secrets stay off the browser; Spotify unconfigured explains setup: MET. Route tests; grep of dist/client found none; browser check passed.
5. Artwork uncropped with Spotify link: MET. Aspect ratio 1, radius 0px, link to open.spotify.com.
6. prepareSong after eviction: MET. audioSource.test.ts: YouTube is prepared again with progress; an upload reports "gone". Unit-tested only.
7. README lists the user's steps: MET. The helper and Spotify steps are linked, not repeated.
8. DESIGN.md and inspector: MET with explained failures. No horizontal overflow, cut-off control or target under 44px at the five sizes. Each page still has 1 FAIL, button-fx: this is the solid 7px pedal edge DESIGN.md requires. Remaining WARNs: hero-void (short pages); panel-void on edit (the preview of a short chart is shorter than the chart box; the last CSS change went back to top-aligned columns after that run, which trades it for an uneven-bottoms warning); no-data-hue (DESIGN.md reserves colour for strings).

MEASUREMENTS
- Not applicable

VERIFICATION RUN
- npm test: 17 files, 161 tests passed
- npm run lint: clean
- npm run typecheck: clean (an earlier error in src/lib/bass, the other worker's folder, has since gone)
- npm run build: succeeded
- Playwright: screenshots in /tmp/claude-0/s/572774142280/scratchpad/ws5/shots/ at 1440x900 and 390x844. I reviewed them on contact sheets. The delete-confirmation wrap, page gutter and narrow-phone title size were adjusted afterwards.
- inspect.mjs --app on songs, add, edit (DOM snapshots) and sign-in: results under criterion 8
- grep of dist/client for the test token, passcode and secret names: none found
- The 15 browser checks ran before the last change to restring's edited flag (unit tests re-run after) and a CSS-only column alignment revert.

FILES CHANGED
- README.md, docs/spotify-setup.md, index.html
- src/client/{App.tsx,App.module.css,App.test.tsx,styles.css}
- src/client/{library,import,editor}/
- src/client/shared/{ui.tsx,ui.module.css,SignInPage.tsx,SignInPage.module.css,ChartView.module.css,SongGlance.module.css,ChordDiagram.module.css}
- src/server/routes/
- src/lib/audio-source/

ASSUMPTIONS
- The pass request body is {kind: "youtube"|"upload"|"uploaded", id}.
- A chord replaced one for one between unchanged chords keeps the old time.
- Unsaved editor text is also kept in localStorage (no audio) and offered again on return.
- Section renaming from the preview was not copied; section names are edited in the chart text.
- The README's wrangler behaviour (first deploy creates the database by name; migrations find it without database_id) comes from reading node_modules/wrangler 4.177.0. No login or deploy was run.

OPEN ISSUES / QUESTION FOR ORCHESTRATOR
- The browser Back button does not warn about unsaved edits, because blocking it needs a data router in src/client/main.tsx, which was outside my scope. Links, Sign out, reload and tab close do warn, and the draft is kept.
- Real YouTube fetching and the first deploy are untested. The helper's /video-info and a dropped tunnel were only stubbed.
- The codebase map needs entries for the new files.
- The local D1 (.wrangler) still holds my test songs and a helper_status row pointing at https://stub.invalid. The repo .dev.vars and the copy the build put in dist/ are deleted, and my dev server and helper are stopped.
- A `node helper.mjs` process (pid 2128, started 13:54 from scratchpad/live, a folder since deleted) is still running. I did not start it and left it alone.
