# Bass app index

Read this before exploring. Open a file only when the task needs its contents.

**Is it current?** Run `git log -1 --format=%h -- .claude/codebase-index/INDEX.md`, then `git diff --name-only <that commit>`. Re-read only the files listed, fix their entries, and commit the map with the change.

## Overview
- Purpose: learn songs on bass guitar from a YouTube link: notes on a fretboard, chords, fills, bass removed or isolated.
- State: **planning only, no app code yet.** Entries marked (planned) do not exist.
- Plan and status: `.orchestrator/runs/20261226-0449-bass-practice-app/plan.md` and `status.md`. Read `status.md` first.
- Stack (planned): Cloudflare Workers (workers.dev, free plan) with Hono, D1 database, Vite + React 19, TypeScript, CSS modules, vitest. Home helper: Node + Python 3.13 (Demucs 4.1, librosa 1.1), yt-dlp, cloudflared quick tunnel. No Next.js.
- The repo is public: never commit songs, stems or keys.

## Files that exist
- `CLAUDE.md`: points here.
- `docs/spotify-setup.md`: the user's steps for getting Spotify keys.
- `.claude/agents/orch-worker.md`: worker contract for orchestrated runs.
- `.gitignore`: keeps audio, keys and build output out of git.

## Structure (planned)
- `src/lib/music/`, `src/lib/analysis/`: copied from guitar-app (chords, charts, beats, chord model)
- `src/lib/bass/`: string and fret positions, fills
- `src/lib/player/`: playback of bass and backing in sync
- `src/lib/audio-source/`: browser side of the helper connection
- `src/client/`: React pages (`library/`, `import/`, `editor/`, `practice/`, `shared/`)
- `src/server/`: Hono API: passcode, D1 songs, passes for the helper, video info, Spotify search
- `migrations/`: D1 schema
- `helper/`: runs at home: yt-dlp, Demucs, bass note detection, tunnel, setup scripts

## Key flow (planned)
YouTube link → site signs a 2-minute pass → browser takes it to the home helper through its tunnel → yt-dlp → Demucs (`bass.flac`, `backing.flac`) → pYIN (`bass-notes.json`) → browser drafts chords and beats from `harmony.wav` and `drums.wav` → song saved in D1 → practice screen maps notes to frets and suggests fills. Audio never passes through the Worker. File upload is the backup source. Exact formats are in `plan.md`.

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
- No audio is stored, uploads included: memory only in the helper (3 most recent songs), never on disk, on Workers or in D1. The user chose this over a stored library.

## Design
- `docs/design/choose.html`: six silent working mocks of the practice screen on one page; `1-` to `6-*.html` are the same mocks alone, `overview.png` shows all six. Fonts embedded; reference only, not app code.
- `docs/design/1-painted-bass.md`: written rules for design 1. The chosen design gets a root `DESIGN.md`; until then no design is settled.
