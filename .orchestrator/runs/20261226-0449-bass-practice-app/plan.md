# Executive plan: 20261226-0449-bass-practice-app

## Objective
A web app that takes a song file you own and turns it into a bass lesson: the notes to play on a fretboard, the chords, suggested fills, and the song with its bass removed or on its own. It starts from guitar-app's code, so chords, beats and charts are not rebuilt.

## Success criteria
1. Uploading an MP3, WAV or FLAC produces a bass track, a no-bass track, a chord chart and a bass line with no manual step in between.
2. During playback the fretboard shows the current note and the next one (string and fret), and the chart highlights the current bar.
3. One control switches between full song, no bass and bass only without a gap or restart; full song sounds the same as the upload.
4. Playback runs at 50% to 100% speed at the original pitch, and any section can loop.
5. Every song with at least two sections offers fills at easy, medium and advanced level, and each can be shown on the fretboard and heard.
6. Spotify search fills in title, artist and artwork. With no Spotify keys set, everything else still works.
7. `npm test`, `npm run lint`, `npm run build` and the Python tests all pass, and `npm audit --omit=dev` shows no known issue in `next`.

## Scope
In: file upload, bass separation, bass line detection with corrections, chord chart with corrections, 4- and 5-string bass, fretboard and scrolling tab, fills, slow-down, looping, Spotify search, Windows and Mac setup.
Out (non-goals): audio from Spotify or YouTube, playing Spotify inside the app, public hosting, accounts, phone app, key changes, lyrics, setlists.

## Assumptions
- You can supply song files you own. Bass removal needs the audio itself, and Spotify does not provide it.
- Version 1 is for you, on your own computer, in the browser. Song files stay on that computer. Sharing with students would be a second phase.
- Your computer is probably the Windows PC that guitar-app's helper runs on. The app uses an NVIDIA card when it is free, and otherwise the processor (about 1.5 times the song's length, once per song, by Demucs's own figure).
- You own guitar-app and are happy for its code to be copied here. This repo is public, so the copied code will be public too.

## Workstreams
| ID | Workstream | Deliverable | Model | Reason for model | Depends on | Writable files |
|---|---|---|---|---|---|---|
| WS-1 | Foundation | Running Next.js app with guitar-app's chord, beat, chart and design code moved over; song storage on disk; shared data types | opus | Everything else builds on these types, and unpicking the YouTube and database code needs judgement | none | root config files, `scripts/`, `public/`, `src/lib/{music,analysis,store}/`, `src/lib/*.ts`, `src/components/shared/`, `src/app/{layout,globals,page}*` |
| WS-2 | Audio worker | Python program: song file in, bass and no-bass tracks plus detected bass notes out | opus | Note detection is the least certain part and needs measuring and tuning | none | `worker/` |
| WS-3 | Bass engine | Turns notes into string and fret positions, and writes fills from the chords | opus | Playable fingerings and musical fills need judgement | WS-1 | `src/lib/bass/` |
| WS-4 | Practice screen | Player with full / no bass / bass only, speed and looping; fretboard; tab; chart; fills; note correction | opus | Exact audio sync and the main screen's design | WS-1, WS-3, WS-5 | `src/app/songs/[id]/page*`, `src/components/player/`, `src/lib/player/` |
| WS-5 | Library, import and setup | Song list, upload with progress, automatic chart draft, chart editor, Spotify search, setup scripts | sonnet | Well specified, and follows guitar-app's existing patterns | WS-1, WS-2 | `src/app/page*`, `src/app/import/`, `src/app/songs/[id]/edit/`, `src/app/api/`, `src/components/library/`, `src/lib/{jobs,spotify}/`, `setup/`, `docs/`, `README.md` |

## Execution order
Wave 1: WS-1, WS-2 (parallel; files do not overlap, and the worker's output format is fixed below)
Wave 2: WS-3, WS-5 (parallel; files do not overlap. `src/app/page*` passes from WS-1 to WS-5)
Wave 3: WS-4

Worker output format (fixed now so WS-1 and WS-2 can run together):
- Command: `python -m bassworker process --input <file> --out <song folder>`; progress on stdout as one JSON object per line, `{"stage","percent"}`.
- Files: `stems/bass.flac`, `stems/backing.flac` (original minus bass, so the two add back up to the original), `analysis/harmony.wav` and `analysis/drums.wav` (22,050 Hz mono, for the chord and beat code), `bass-notes.json` = `{version, tuningCents, notes: [{start, end, midi, confidence}]}`, times in seconds.
- Song folder: `data/songs/<id>/` with `song.json` and the uploaded file. `data/` is never committed.

Permitted special actions: WS-1 may run `npm install` for the listed packages; WS-2 may create `worker/.venv` and install its Python packages. The orchestrator commits to `claude/lucid-albattani-ppdjyz` after each accepted wave.

## Acceptance criteria per workstream
WS-1
1. guitar-app's tests for the copied music, analysis and glance code pass unchanged here.
2. No file imports `pg`, or refers to YouTube, the helper, tickets or the cloud audio service.
3. `next` is 16.5.3 or later, and `npm audit --omit=dev` lists no `next` issue.
4. Saving, loading, listing and deleting a song on disk is covered by tests; an ID that tries to escape the song folder is rejected.
5. `npm test`, `npm run lint` and `npm run build` pass. The server listens on 127.0.0.1 by default.

WS-2
1. The command above writes every listed file for WAV, MP3 and FLAC input, and exits non-zero with a plain message for a bad file.
2. `bass.flac` plus `backing.flac` matches the original within -60 dB.
3. On generated bass lines with known notes (E1 to G3, 60 to 160 BPM), at least 90% of notes are found with the right pitch and start within 50 ms, with no more than 10% extra.
4. It uses `htdemucs_ft` on a free NVIDIA card and `htdemucs` otherwise, and says which.

WS-3
1. Every note from E1 (B0 on 5-string) up to fret 20 gets a playable position; out-of-range notes are flagged, not dropped.
2. On the fixture lines, no jump over 5 frets happens when a closer position exists.
3. Fills use only chord tones, scale tones or a half-step approach into the next chord, fit exactly in the last one or two beats of the bar, and lead to the next chord's root, third or fifth.
4. The same song and level always give the same fills. All of this is covered by tests.

WS-4
1. Bass and backing stay within 5 ms of each other after 3 minutes at 100% and at 60% speed.
2. Switching full, no bass and bass only does not stop playback.
3. In a browser test, the highlighted note and bar match the song data at 10 sampled times, within 60 ms.
4. A wrong note can be moved, re-pitched or deleted, and stays fixed after a reload.
5. Everything is reachable by keyboard and nothing overflows at 390 px and 1440 px wide.

WS-5
1. Upload to finished song works in a browser test with the worker stubbed, and in one real run.
2. A failed or cancelled import says what to do next and leaves no half-made song in the library.
3. The Spotify secret never reaches the browser. With no keys, the search box explains how to set it up.
4. Artwork is shown uncropped, with a link back to Spotify.
5. `setup/` scripts exist for Windows and Mac, and the README lists every step you do yourself.

## Risks and mitigations
- Bass note detection will make mistakes, mostly on slides, ghost notes, fast runs and synth bass: corrections are built in, low-confidence notes are marked, and you try 3 real songs before we call it done.
- The bass may leave faint traces in the no-bass track: use the stronger model on a graphics card, and keep the model replaceable.
- This cloud session blocks `huggingface.co`, where the Demucs model files are: you approve it when WS-2 starts. If not, real separation is only tested on your computer.
- Demucs's author says the licence of its model files is unclear: fine to learn with at home, but it must be settled before any public or paid version.
- Spotify's new developer terms start on 7 January 2027: use search only, and re-read the terms before switching it on.
- The time-stretch library may not handle four channels as expected: WS-4 proves this first. The fallback is guitar-app's own stretcher.

## Decisions taken
- Upload files as the audio source. Rejected: Spotify, whose terms bar copying its music and feeding it to AI models, and guitar-app's YouTube download, because YouTube's terms don't allow it. Trade-off: you need a file for each song.
- Spotify for search and artwork only. Rejected: playing Spotify beside the scrolling notes, because its policy bars syncing its recordings to visuals. Trade-off: no in-app Spotify player.
- Run on your computer. Rejected: guitar-app's Vercel, Neon and tunnel setup, which exists because it never stores audio; a practice app has to keep the separated tracks. Trade-off: that computer must be on.
- Copy guitar-app's code instead of sharing it. Rejected: a shared package. Trade-off: a fix in one app has to be repeated in the other.
- Keep guitar-app's in-browser chord recognition. Rejected: a new Python chord tool. Trade-off: chords are drafted while the import page is open.
- pYIN (in librosa) for bass notes. Rejected: Basic Pitch, last released in 2024. Trade-off: one note at a time, so double stops show as a single note.
- Fills written by music rules. Rejected: an AI model. Trade-off: less surprising, but always in key, repeatable and free.

## Improvement pass
Status: ON
After delivery checks pass, up to 3 low-risk application performance and user experience improvements are executed inside the files this run creates or changes. Changes to interfaces, schema, indexes, dependencies, configuration, security or user flows are listed as recommendations, not executed.

## Cost
5 delivery workers: 4 opus, 1 sonnet. Up to 3 improvement workers. Revision budget: 1 round per workstream.
