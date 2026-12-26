# Executive plan: 20261226-0449-bass-practice-app

## Objective
A web app that turns a YouTube link into a bass lesson: the notes to play on a fretboard, the chords, suggested fills, and the song with its bass removed or on its own. It gets audio the way guitar-app does, and starts from guitar-app's code, so chords, beats and charts are not rebuilt.

## Success criteria
1. Pasting a YouTube link produces a bass track, a no-bass track, a chord chart and a bass line with no manual step in between. An uploaded MP3, WAV, FLAC or M4A gives the same result as a backup.
2. During playback the fretboard shows the current note and the next one (string and fret), and the chart highlights the current bar.
3. One control switches between full song, no bass and bass only without a gap or restart; full song sounds the same as the original audio.
4. Playback runs at 50% to 100% speed at the original pitch, and any section can loop.
5. Every song with at least two sections offers fills at easy, medium and advanced level, and each can be shown on the fretboard and heard.
6. A YouTube link fills in title and artist, as in guitar-app. Spotify search can fill in title, artist and artwork instead; with no Spotify keys set, everything else still works.
7. Audio from YouTube is held in memory only and never written to disk, as in guitar-app.
8. `npm test`, `npm run lint`, `npm run build` and the Python tests all pass, and `npm audit --omit=dev` shows no known issue in `next`.

## Scope
In: audio from a YouTube link, file upload as a backup, bass separation, bass line detection with corrections, chord chart with corrections, 4- and 5-string bass, fretboard and scrolling tab, fills, slow-down, looping, Spotify search, Windows and Mac setup.
Out (non-goals): audio from Spotify, playing Spotify or the YouTube video inside the app, public hosting, accounts, phone app, key changes, lyrics, setlists.

## Assumptions
- Getting audio "the same way" means guitar-app's method: yt-dlp on your home computer, over your home connection, with the audio kept in memory. The app runs on that same computer, so guitar-app's tunnel, passwords and cloud service are not needed.
- Version 1 is for you, on your own computer, in the browser. Sharing with students would be a second phase.
- Your computer is probably the Windows PC that guitar-app's helper runs on. The app uses an NVIDIA card when it is free, and otherwise the processor (about 1.5 times the song's length each time a song is prepared, by Demucs's own figure).
- You own guitar-app and are happy for its code to be copied here. This repo is public, so the copied code will be public too.

## Workstreams
| ID | Workstream | Deliverable | Model | Reason for model | Depends on | Writable files |
|---|---|---|---|---|---|---|
| WS-1 | Foundation | Running Next.js app with guitar-app's chord, beat, chart, YouTube-link and design code moved over; saved songs on disk; shared data types | opus | Everything else builds on these types, and unpicking the hosting and database code needs judgement | none | root config files, `scripts/`, `public/`, `src/lib/{music,analysis,store}/`, `src/lib/*.ts`, `src/components/shared/`, `src/app/{layout,globals,page}*` |
| WS-2 | Audio worker | Python program: audio in, bass and no-bass tracks plus detected bass notes out, all in memory | opus | Note detection is the least certain part and needs measuring and tuning | none | `worker/` |
| WS-3 | Bass engine | Turns notes into string and fret positions, and writes fills from the chords | opus | Playable fingerings and musical fills need judgement | WS-1 | `src/lib/bass/` |
| WS-4 | Practice screen | Player with full / no bass / bass only, speed and looping; fretboard; tab; chart; fills; note correction | opus | Exact audio sync and the main screen's design | WS-1, WS-3, WS-5 | `src/app/songs/[id]/page*`, `src/components/player/`, `src/lib/player/` |
| WS-5 | Library, audio and setup | Song list, YouTube fetch with progress, upload backup, in-memory track store, automatic chart draft, chart editor, Spotify search, setup scripts | opus | Raised from sonnet: it now joins downloading, memory limits and failure handling | WS-1, WS-2 | `src/app/page*`, `src/app/import/`, `src/app/songs/[id]/edit/`, `src/app/api/`, `src/components/library/`, `src/lib/{jobs,audio-source,spotify}/`, `setup/`, `docs/`, `README.md` |

## Execution order
Wave 1: WS-1, WS-2 (parallel; files do not overlap, and the worker's output format is fixed below)
Wave 2: WS-3, WS-5 (parallel; files do not overlap. `src/app/page*` passes from WS-1 to WS-5)
Wave 3: WS-4

Worker format (fixed now so WS-1 and WS-2 can run together):
- Command: `python -m bassworker process`. Audio bytes in any common format arrive on stdin. Progress goes to stderr as one JSON object per line, `{"stage","percent"}`.
- Output on stdout: one JSON line `{"version", "files": [{"name","bytes"}]}`, then the files back to back in that order.
- Files: `bass.flac`, `backing.flac` (original minus bass, so the two add back up to the original), `harmony.wav` and `drums.wav` (22,050 Hz mono, for the chord and beat code), `bass-notes.json` = `{version, tuningCents, notes: [{start, end, midi, confidence}]}`, times in seconds.
- Saved on disk: `data/songs/<id>/song.json` (YouTube ID, chart, timings, bass notes, corrections), plus the source file for uploads only. `data/` is never committed.
- Kept in memory: separated tracks for the 3 most recent songs, until the app closes. Opening another song fetches and separates it again; its chart, notes and corrections are already saved and show at once.

Permitted special actions: WS-1 may run `npm install` for the listed packages; WS-2 may create `worker/.venv` and install its Python packages. The orchestrator commits to `claude/lucid-albattani-ppdjyz` after each accepted wave.

## Acceptance criteria per workstream
WS-1
1. guitar-app's tests for the copied music, analysis and glance code pass unchanged here.
2. No file imports `pg`, or refers to the helper, tunnel, tickets or cloud audio service. `youtube.ts`, `videoInfo.ts`, `videoFetch.ts` and `ytErrors.ts` are moved over with their tests, and error messages match this app.
3. `next` is 16.5.3 or later, and `npm audit --omit=dev` lists no `next` issue.
4. Saving, loading, listing and deleting a song on disk is covered by tests; an ID that tries to escape the song folder is rejected.
5. `npm test`, `npm run lint` and `npm run build` pass. The server listens on 127.0.0.1 by default.

WS-2
1. The command above returns every listed file for WAV, MP3, FLAC, M4A and WebM input, writes nothing to disk, and exits non-zero with a plain message for bad audio.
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
1. YouTube link to finished song, and upload to finished song, both work in a browser test with the downloader and worker stubbed. An upload also works in one real run here. The real YouTube run happens on your computer, because YouTube blocks cloud servers.
2. A failed or cancelled import says what to do next and leaves no half-made song in the library.
3. The Spotify secret never reaches the browser. With no keys, the search box explains how to set it up.
4. Artwork is shown uncropped, with a link back to Spotify.
5. `setup/` scripts for Windows and Mac install Python, ffmpeg and yt-dlp, and can be re-run to update yt-dlp. The README lists every step you do yourself.
6. After a YouTube import, a test finds no audio file anywhere on disk.
7. Only a valid 11-character video ID reaches yt-dlp, with guitar-app's limits (15 minutes, 60 MB), and requests from other websites are refused.
8. Reopening a song whose tracks have left memory shows its chart and notes at once, with progress while the audio is prepared again.

## Risks and mitigations
- Bass note detection will make mistakes, mostly on slides, ghost notes, fast runs and synth bass: corrections are built in, low-confidence notes are marked, and you try 3 real songs before we call it done.
- The bass may leave faint traces in the no-bass track: use the stronger model on a graphics card, and keep the model replaceable.
- This cloud session blocks `huggingface.co`, where the Demucs model files are: you approve it when WS-2 starts. If not, real separation is only tested on your computer.
- YouTube changes often and breaks yt-dlp: re-running setup updates it, and file upload is the backup.
- YouTube's terms don't allow downloading, so this is your call to make. The plan keeps it as small as guitar-app does: private, one song at a time, nothing saved. It would have to be replaced before any public version.
- Preparing a song again takes time, especially without an NVIDIA card: the 3 most recent songs stay ready while the app is open.
- Demucs's author says the licence of its model files is unclear: fine to learn with at home, but it must be settled before any public or paid version.
- Spotify's new developer terms start on 7 January 2027: use search only, and re-read the terms before switching it on.
- The time-stretch library may not handle four channels as expected: WS-4 proves this first. The fallback is guitar-app's own stretcher.

## Decisions taken
- YouTube through yt-dlp as the audio source, as in guitar-app (your decision, 2026-12-26). Rejected: Spotify, whose terms bar copying its music and feeding it to AI models. File upload stays as the backup.
- Keep YouTube audio in memory only, as guitar-app does. Rejected: saving the separated tracks. Trade-off: a song needs preparing again after the app restarts.
- Spotify for search and artwork only. Rejected: playing Spotify beside the scrolling notes, because its policy bars syncing its recordings to visuals. Trade-off: no in-app Spotify player.
- Run on your computer. Rejected: guitar-app's Vercel, Neon and tunnel setup, which is only needed to reach students elsewhere. Trade-off: that computer must be on.
- Copy guitar-app's code instead of sharing it. Rejected: a shared package. Trade-off: a fix in one app has to be repeated in the other.
- Keep guitar-app's in-browser chord recognition. Rejected: a new Python chord tool. Trade-off: chords are drafted while the import page is open.
- pYIN (in librosa) for bass notes. Rejected: Basic Pitch, last released in 2024. Trade-off: one note at a time, so double stops show as a single note.
- Fills written by music rules. Rejected: an AI model. Trade-off: less surprising, but always in key, repeatable and free.

## Improvement pass
Status: ON
After delivery checks pass, up to 3 low-risk application performance and user experience improvements are executed inside the files this run creates or changes. Changes to interfaces, schema, indexes, dependencies, configuration, security or user flows are listed as recommendations, not executed.

## Cost
5 delivery workers, all opus. Up to 3 improvement workers. Revision budget: 1 round per workstream.
