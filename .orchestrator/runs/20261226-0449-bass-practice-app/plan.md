# Executive plan: 20261226-0449-bass-practice-app

## Objective
A private web app on workers.dev that turns a YouTube link into a bass lesson: the notes to play on a fretboard, the chords, suggested fills, and the song with its bass removed or on its own. It gets audio the way guitar-app does, through a helper on your home computer, and starts from guitar-app's code.

## Success criteria
1. Pasting a YouTube link produces a bass track, a no-bass track, a chord chart and a bass line with no manual step in between. An uploaded MP3, WAV, FLAC or M4A gives the same result as a backup.
2. During playback the fretboard shows the current note and the next one (string and fret), and the chart highlights the current bar.
3. One control switches between full song, no bass and bass only without a gap or restart; full song sounds the same as the original audio.
4. Playback runs at 50% to 100% speed at the original pitch, and any section can loop.
5. Every song with at least two sections offers fills at easy, medium and advanced level, and each can be shown on the fretboard and heard.
6. A YouTube link fills in title and artist, as in guitar-app. Spotify search can fill in title, artist and artwork instead; with no Spotify keys set, everything else still works.
7. Songs stay in a library: once prepared, a song opens again without another download or separation, even after the home computer restarts. The audio is stored only on the home computer, never on Cloudflare Workers or in its database.
8. The site runs on Cloudflare Workers' free plan at a workers.dev address, with songs saved in Cloudflare D1. Nothing but the sign-in page is visible without the passcode.
9. `npm test`, `npm run lint`, `npm run build` and the Python tests all pass, and `npm audit --omit=dev` shows no known issue.

## Scope
In: a song library with its audio stored on the home computer, hosting on workers.dev with a D1 database and one passcode, a home helper for audio, file upload as a backup, bass separation, bass line detection with corrections, chord chart with corrections, 4- and 5-string bass, fretboard and scrolling tab, fills, slow-down, looping, Spotify search, setup for Windows and Mac.
Out (non-goals): audio from Spotify, playing Spotify or the YouTube video inside the app, storing audio online, public access, user accounts, phone app, key changes, lyrics, setlists.

## Assumptions
- Getting audio "the same way" means guitar-app's method: yt-dlp on your home computer, over your home connection, with the audio sent straight to your browser through a free Cloudflare tunnel.
- The site is for you. Anyone you give the passcode to can use it too, but there are no separate accounts.
- The home computer is probably the Windows PC that guitar-app's helper runs on. The bass helper installs beside it, with its own folder, port and password. It uses an NVIDIA card when it is free, and otherwise the processor (about 1.5 times the song's length each time a song is prepared, by Demucs's own figure).
- You own guitar-app and are happy for its code to be copied here. This repo is public, so the copied code will be public too.

## Workstreams
| ID | Workstream | Deliverable | Model | Reason for model | Depends on | Writable files |
|---|---|---|---|---|---|---|
| WS-1 | Foundation | Vite, React and Hono app running on Workers with D1: guitar-app's chord, beat, chart, YouTube-link and design code moved over, passcode sign-in, saved songs, shared types | opus | Everything else builds on it, and moving off Next.js needs judgement | none | root config files, `scripts/`, `public/`, `migrations/`, `src/lib/{music,analysis}/`, `src/lib/*.ts`, `src/client/{main,App,styles}*`, `src/client/shared/`, `src/server/{index,auth,db}*` |
| WS-2 | Home helper | Helper for the home computer: fetches audio, separates the bass, finds the bass notes, stores songs in a library, and sends them to the browser; setup scripts | opus | Note detection is the least certain part, and the helper is reachable from the internet | none | `helper/` |
| WS-3 | Bass engine | Turns notes into string and fret positions, and writes fills from the chords | opus | Playable fingerings and musical fills need judgement | WS-1 | `src/lib/bass/` |
| WS-4 | Practice screen | Player with full / no bass / bass only, speed and looping; fretboard; tab; chart; fills; note correction | opus | Exact audio sync and the main screen's design | WS-1, WS-3, WS-5 | `src/client/practice/`, `src/lib/player/` |
| WS-5 | Library and import | Song list, add song with progress, automatic chart draft, chart editor, helper connection, Spotify search, setup guides | sonnet | Well specified, and follows guitar-app's existing patterns | WS-1, WS-2 | `src/client/{library,import,editor}/`, `src/server/routes/`, `src/lib/audio-source/`, `docs/`, `README.md` |

## Execution order
Wave 1: WS-1, WS-2 (parallel; files do not overlap, and the formats between them are fixed below)
Wave 2: WS-3, WS-5 (parallel; files do not overlap)
Wave 3: WS-4

How the parts fit:
- Browser <-> site on workers.dev: pages, saved songs (D1), and short passes that allow one audio request.
- Browser <-> home helper through the tunnel: all audio.
- Helper -> site: its current tunnel address, once a minute, as in guitar-app.

Formats (fixed now so WS-1 and WS-2 can run together):
- Pass: guitar-app's format, `base64url(JSON {v, a, exp}).HMAC-SHA256` signed with `HELPER_TOKEN`, valid for 2 minutes. The JSON also holds `a`, either `get` or `delete`, so a pass to listen can't delete.
- Helper address: `POST /api/helper/hello`, bearer `HELPER_TOKEN`, `{url, version}`.
- Helper: `POST /jobs {ticket}` returns `{id}`. `GET /jobs/<id>` returns 202 `{stage, percent}` while working, then 200 `{version, files: [{name, bytes}]}`. `GET /jobs/<id>/<name>` returns a file. A song already in the library is ready at once. `DELETE /songs {ticket}` removes its audio. `GET /library {ticket}` lists stored songs and the space they use. `POST /uploads` takes a song file with a pass and returns `{id}`. Port 47331. Only the site's own address is allowed to call it from a browser.
- Files: `bass.flac`, `backing.flac` (original minus bass, so the two add back up to the original), `harmony.wav` and `drums.wav` (22,050 Hz mono, for the chord and beat code), `bass-notes.json` = `{version, tuningCents, notes: [{start, end, midi, confidence}]}`, times in seconds.
- Saved in D1: one row per song with the YouTube ID, chart, timings, bass notes and corrections. No audio.
- Kept on the home computer: `library/<YouTube ID or upload ID>/` with the files above, written only when complete. The size limit is 20 GB (roughly 500 songs), changeable in the helper's settings. When it is full the app asks you to delete songs; it never deletes any itself.

Permitted special actions: WS-1 may run `npm install` for the listed packages; WS-2 may create `helper/.venv` and install its Python packages. The orchestrator commits to `claude/lucid-albattani-ppdjyz` after each accepted wave. No worker deploys anything: you do that from your own Cloudflare account.

## Acceptance criteria per workstream
WS-1
1. guitar-app's tests for the copied music, analysis, glance and video-info code pass unchanged here, apart from import paths.
2. No file imports `next`, `pg` or `server-only`.
3. The built Worker is under 3 MB compressed and no static file is over 25 MiB, so it fits the free plan.
4. Saving, loading, listing and deleting a song works against a local D1 database, covered by tests.
5. Every page and API route except sign-in and the helper address call refuses a visitor without the passcode. Repeated wrong passcodes are slowed down.
6. `npm test`, `npm run lint`, `npm run build` and `npm audit --omit=dev` pass.

WS-2
1. A song file goes in and every listed file comes back, for WAV, MP3, FLAC, M4A and WebM. Bad audio gives a plain message.
2. `bass.flac` plus `backing.flac` matches the original within -60 dB.
3. On generated bass lines with known notes (E1 to G3, 60 to 160 BPM), at least 90% of notes are found with the right pitch and start within 50 ms, with no more than 10% extra.
4. It uses `htdemucs_ft` on a free NVIDIA card and `htdemucs` otherwise, and says which.
5. Requests with a missing, expired or forged pass are refused. Only a valid 11-character video ID reaches yt-dlp, with guitar-app's limits (15 minutes, 60 MB).
6. A prepared song is served from the library after a helper restart without calling the downloader or Demucs. An interrupted job leaves nothing in the library, deleting a song removes its files, and an ID can't reach outside the library folder.
7. Setup scripts for Windows and Mac install Python, ffmpeg, yt-dlp and cloudflared, start the helper at sign-in, leave guitar-app's helper untouched, and can be re-run to update.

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
1. YouTube link to finished song, and upload to finished song, both work in a browser test with the helper stubbed, and an upload works in one real run with the real helper here. The real YouTube run happens on your computer, because YouTube blocks cloud servers.
2. The library page lists every song with title, artist, artwork if known, and whether its audio is stored; it can be searched and sorted, and shows the space used. Deleting asks first and removes both the saved song and its audio. A failed or cancelled import says what to do next and leaves no half-made song.
3. With the helper offline, saved charts and notes still open, and the page says how to start the helper.
4. The Spotify secret and helper password never reach the browser. With no Spotify keys, the search box explains how to set it up.
5. Artwork is shown uncropped, with a link back to Spotify.
6. A stored song opens without a preparing step. If its audio is missing, its chart and notes show at once, with progress while the audio is prepared again.
7. The README lists every step you do yourself for Cloudflare, the helper and Spotify.

## Risks and mitigations
- Bass note detection will make mistakes, mostly on slides, ghost notes, fast runs and synth bass: corrections are built in, low-confidence notes are marked, and you try 3 real songs before we call it done.
- The bass may leave faint traces in the no-bass track: use the stronger model on a graphics card, and keep the model replaceable.
- This cloud session blocks `huggingface.co`, where the Demucs model files are: you approve it when WS-2 starts. If not, real separation is only tested on your computer.
- YouTube changes often and breaks yt-dlp: re-running the helper setup updates it, and file upload is the backup.
- Your home computer must be on to hear a song. When it is off, saved charts, notes and fills still work.
- The tunnel is Cloudflare's free quick tunnel, which Cloudflare describes as for testing, with no uptime promise. guitar-app already relies on it, and the helper reports a new address when it changes. A permanent address is a later option.
- Workers' free plan allows 10 ms of processing per request: reading a full YouTube page for the title and artist may not fit, so the helper does that and the site falls back to YouTube's small title lookup.
- Each song is roughly 40 MB of lossless tracks (my estimate), sent over your home upload speed. If that is slow, compressed tracks are the next step.
- YouTube's terms don't allow downloading, so this is your call to make. The whole site stays behind the passcode, and audio is stored only on your own computer. Keeping copies goes a step further than guitar-app, which never stores audio. It would have to be replaced before opening the site to the public.
- The library lives on one computer: if its disk fails, the audio is lost, but charts and notes are safe in D1 and the audio can be prepared again.
- Demucs's author says the licence of its model files is unclear: fine to learn with at home, but it must be settled before any public or paid version.
- Spotify's new developer terms start on 7 January 2027: use search only, and re-read the terms before switching it on.
- The time-stretch library may not handle four channels as expected: WS-4 proves this first. The fallback is guitar-app's own stretcher.

## Decisions taken
- YouTube through yt-dlp as the audio source, as in guitar-app (your decision, 2026-12-26). Rejected: Spotify, whose terms bar copying its music and feeding it to AI models. File upload stays as the backup.
- Store the separated tracks on the home computer (you asked for a library, 2026-12-26). Rejected: memory only, as in guitar-app, because every song would need preparing again; and Cloudflare R2 storage, because it puts copies of the recordings online. Trade-off: the home computer must be on to hear a song.
- Spotify for search and artwork only. Rejected: playing Spotify beside the scrolling notes, because its policy bars syncing its recordings to visuals. Trade-off: no in-app Spotify player.
- Host the site on Cloudflare Workers (your decision, 2026-12-26) and keep downloading and separation on the home computer. Rejected: doing it all on Workers, which can't run Demucs, and YouTube blocks cloud servers. Trade-off: that computer must be on to hear a song.
- Cloudflare D1 as the database. Rejected: an external one such as guitar-app's Neon. Trade-off: the data sits with Cloudflare, though it can be exported.
- Vite, React and Hono. Rejected: Next.js, because guitar-app's caching feature is reported to fail on Workers, and the code being reused doesn't need it. Trade-off: guitar-app's page files can't be copied as they are.
- One passcode for the whole site. Rejected: open viewing as in guitar-app, because this site plays separated recordings. Trade-off: no per-person accounts.
- Copy guitar-app's code instead of sharing it. Rejected: a shared package. Trade-off: a fix in one app has to be repeated in the other.
- Keep guitar-app's in-browser chord recognition. Rejected: a new Python chord tool. Trade-off: chords are drafted while the add-song page is open.
- pYIN (in librosa) for bass notes. Rejected: Basic Pitch, last released in 2024. Trade-off: one note at a time, so double stops show as a single note.
- Fills written by music rules. Rejected: an AI model. Trade-off: less surprising, but always in key, repeatable and free.

## Improvement pass
Status: ON
After delivery checks pass, up to 3 low-risk application performance and user experience improvements are executed inside the files this run creates or changes. Changes to interfaces, schema, indexes, dependencies, configuration, security or user flows are listed as recommendations, not executed.

## Cost
5 delivery workers: 4 opus, 1 sonnet. Up to 3 improvement workers. Revision budget: 1 round per workstream.
Running cost: designed for the free plans of Cloudflare Workers, D1 and quick tunnels.
