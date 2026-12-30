# Bass app index

Read this before exploring. Open a file only when the task needs its contents.

**Is it current?** Run `git log -1 --format=%h -- .claude/codebase-index/INDEX.md`, then `git diff --name-only <that commit>`. Re-read only the files listed, fix their entries, and commit the map with the change.

## Overview
- Purpose: learn songs on bass guitar from a YouTube link: notes on a fretboard, chords, fills, bass removed or isolated.
- State: all parts built and reviewed. Real YouTube songs work on the user's PC and phone.
- Plan and status: `.orchestrator/runs/20261226-0449-bass-practice-app/plan.md` and `status.md`. Read `status.md` first.
- Stack: Cloudflare Workers (workers.dev, free plan) with Hono, D1 database, R2 storage (bucket `bassline-sounds`, private), Vite + React 19, TypeScript, CSS modules, vitest. Home helper: Node + Python 3.13 (Demucs 4.1, librosa 1.1), yt-dlp, cloudflared quick tunnel. No Next.js.
- The repo is public: never commit songs, stems or keys.

## Files that exist
- `CLAUDE.md`: points here.
- `docs/spotify-setup.md`: the user's steps for getting Spotify keys.
- `.claude/agents/orch-worker.md`: worker contract for orchestrated runs.
- `.gitignore`: keeps audio, keys and build output out of git.

## Structure
- `src/server/`: Hono API on the Worker. `index.ts` (routes for session, helper hello, songs), `auth.ts` (passcode, signed cookie, guess limit), `db.ts` (all D1 queries), `validate.ts` (song input and size limits), `env.ts`, `http.ts`. `routes/` (behind the passcode): `helper.ts` (status, signed passes), `videoInfo.ts` (oEmbed title), `spotify.ts` (search), `sounds.ts` (saved sound: load, save, how full; free-allowance limits; all R2 calls are here).
- `src/client/`: `App.tsx` (routes, sign-in gate), `styles.css` (tokens and shared classes), `shared/` (`api.ts` for all calls to the site, sign-in, chart view, chord diagram, wake lock). `shared/ui.tsx`: Problem, Choice, HelperNote. `shared/PulseBars.tsx`: the loader for every long wait (opening, adding and drafting a song).
  - `library/`: song list, search, sort, delete, which songs' sound is saved; `StorageUse.tsx` and `storage.ts` (storage bars and low-storage warning). `import/`: `flow.ts` (the whole import in order), `analyse.ts` (reads the helper's files, runs the chord and beat code), `saved.ts` (is this link already saved?), Spotify search.
  - `editor/`: chart editor; `remap.ts` keeps chord times, note corrections and string numbers right when the chart or bass changes; `draft.ts` keeps unsaved text in the browser.
  - `practice/` (`/songs/:id`, no site header): `Practice.tsx` (state, keys, actions), `road.ts` (canvas drawing), `model.ts` (what is on the road, and what is playing at a time), `now.ts` (current note without re-rendering each frame), `useAudio.ts` (saved sound first, else from the helper and then saved), `edits.ts` and `useNoteFixes.ts` (note corrections, undo, saving), `ChartPanel.tsx`, `FixBar.tsx`, `Pedals.tsx` (play shows "Loading" until there is sound), `settings.ts`.
  - `shared/api.ts`: `getSong` waits for a save in progress, so a page never opens on old notes.
- `src/lib/types.ts`: `Song`, `BassNote`, `SongSource`, the shared shapes. `brand.ts`: the app's name.
- `src/lib/music/`, `src/lib/analysis/`, `src/lib/audio/`: copied from guitar-app (chords and charts, beats and chord model, pitch shift).
- `src/lib/bass/`: `positions.ts` (string and fret for a whole line: stay in one four-fret shape, E and A strings first; worked out when a song opens, never saved; `inOneShape` fingers a short run with the hand still), `bars.ts` (bars and beats in seconds), `fills.ts` (suggested fills, judged on sound and on fitting one shape). Import from `index.ts`.
- `src/lib/audio-source/`: `prepareSong`, `uploadSong`, `helperStatus`: the browser side of the helper. `saved.ts`: loads and saves the sound in R2 as one file (4-byte bass length, bass, backing), with a save that carries on between pages.
- `src/lib/player/`: `player.ts` (play, seek, speed, loop, fills, silent clock without sound, `blocked` when the browser holds sound back, iPhone silent-switch setting), `engine.ts` (Web Audio: untouched recording at 100%, stretch node below), `timeline.ts` (position maths), `pluck.ts` (bass sound for fills).
- `migrations/`: `0001_init.sql` songs, helper status, sign-in attempts; `0003_storage_days.sql` storage operations per day (replaces the monthly table in `0002`); `0004_bass_sizes.sql` the bass track's size in each saved file, read from its first 4 bytes once.
- `helper/helper.mjs`: home server: passes, queue, 3-song memory, yt-dlp, video info, tunnel. `helper/bassworker/`: Python: decode, separate, tracks, notes. `setup.ps1` (Windows), `setup.sh` (Mac), never run on a real computer yet.
- `public/models/`: chord model with its licence. `public/ort/`: copied in by `scripts/copy-ort.mjs`, not in git.

## Commands
- Site: `npm run db:local` once, then `npm run dev`. Checks: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`.
- Helper: `node --test helper/test/`; `helper/.venv/bin/python -m pytest helper` (add `-m real` for the real model).
- Deploys: every push to `main` builds and deploys the Cloudflare Worker `bassline` (database `bassline`). A new file in `migrations/` must be applied to the live database separately, before the push. `npm run deploy` is for the user only.

## Key flow
YouTube link → site signs a 2-minute pass → browser takes it to the home helper through its tunnel → yt-dlp → Demucs (`bass.flac`, `backing.flac`) → pYIN (`bass-notes.json`) → browser drafts chords and beats from `harmony.wav` and `drums.wav` → song saved in D1 → practice screen maps notes to frets and suggests fills. The practice page then saves both tracks through the Worker to R2 (`sound/<kind>/<video ID or fingerprint>`, shared by songs from the same recording, deleted with the last one) and next time loads them from there. File upload is the backup source. Exact formats are in `plan.md`.

## What to take from guitar-app
Source: `github.com/fromtheashers/guitar-app` at d914ef4. Its own map, `.claude/codebase-index/INDEX.md` there, describes every file.

| guitar-app path | Use here | Change needed |
|---|---|---|
| `src/lib/music/{chords,chart,strum,guitar,instruments}.ts` + test | copy | none; bass there is only the root note (EADG = MIDI 28, 33, 38, 43) |
| `src/lib/analysis/{dsp,features,beats,harmony,cqt,chordModel,modelHarmony,lyrics,analyze}.ts` + tests | copy | none; `analyzeAudio` already accepts `stems: {instruments, drums}` at 22,050 Hz mono. `lyrics.ts` is needed only because `analyze.ts` imports it |
| `public/models/btc-chords.*`, `scripts/copy-ort.mjs` | copy | keep the MIT licence file |
| `src/lib/{songView,glance,sections}.ts`, `ChartView`, `SongGlance`, `useWakeLock` | copy | `songView` uses `Song` from `db.ts`: point it at the new store |
| `src/lib/audio/pitchShift.ts`, `shift.worker.ts` | fallback only | mono |
| `PracticeView.tsx`, `SongEditor.tsx` | reference | tied to the YouTube player |
| `src/lib/{youtube,videoInfo,videoFetch,ytErrors}.ts` + tests | copy | reword the errors; `videoFetch` runs in the helper (parsing a watch page may exceed the Worker's 10 ms), with oEmbed only on the Worker |
| `helper/helper.mjs` | adapt | keep `download()`, `run()`, the queue, passes and tunnel; add separate track files, progress, a 3-song memory and port 47331 (guitar-app uses 47321) |
| `helper/setup.ps1` | adapt | must not touch the `ChordWindowHelper` folder or task |
| `helper/separate.py` | reference | in-memory stdin/stdout, `gpu_is_free` and `apply_model` use are proven; it uses the 6-stem model and mixes bass into harmony |
| `DESIGN.md`, `globals.css` | adapt | none known |
| `auth.ts`, `audioTicket.ts`, `audioSource.ts`, `helper.ts`, `http.ts` | adapt | same logic, moved from Next.js and `pg` to Hono and D1 |
| `db.ts`, `fetchAudio.ts`, `useYouTube.ts`, `src/app/`, `cloud/`, setlists | do not copy | Next.js pages, Neon, Cloud Run and video player |

## Gotchas
- guitar-app pins `next` 16.4.2, which has published security advisories (fixed in 16.5.3), and its `cacheComponents` setting is reported to fail on Workers. The code we reuse does not import `next`.
- Workers free plan: 10 ms CPU per request, 3 MB compressed Worker, 25 MiB per static file. The chord model (9.1 MiB) and its runtime (10.7 MiB) fit as static files.
- librosa 1.1 needs Python 3.13. guitar-app's helper uses 3.12, so keep separate environments.
- Spotify rejects `localhost` as a redirect address; use `127.0.0.1`.
- YouTube blocks cloud servers, so a real YouTube fetch can only be tested on the user's computer.
- Audio is stored only in R2 (the user's choice on 2026-12-29, replacing "store nothing"). The helper still keeps its 3 most recent songs in memory only. `harmony.wav` and `drums.wav` aren't saved, so drafting a chart again needs the home computer. Songs over 95 MB (about 9 minutes) aren't saved: Cloudflare's free plan refuses requests over 100 MB.
- Storage use: the app's own count is in the D1 table `storage_days`, added up over the last 31 days, so it holds whatever day the bill starts (Cloudflare bills from the account's first purchase, not the calendar month). The whole account's real use comes from Cloudflare's GraphQL API: `r2OperationsAdaptiveGroups` (`sum.requests` by `actionType`) and `r2StorageAdaptiveGroups` (`max.payloadSize`), at most 31 days back. Cloudflare emails the user at 8 GB, 800,000 A, 8 million B, and at any charge.

## Design
- `docs/design/choose.html`: seven silent working mocks of the practice screen on one page (7 combines 3 and 6); `1-` to `7-*.html` are the same mocks alone, `overview.png` shows the first six. Fonts embedded; reference only, not app code.
- `DESIGN.md`: the chosen design (7) and its rules. Read before any UI work. `docs/design/1-painted-bass.md` is a rejected alternative.
