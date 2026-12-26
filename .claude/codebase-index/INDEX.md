# Bass app index

Read this before exploring. Open a file only when the task needs its contents.

**Is it current?** Run `git log -1 --format=%h -- .claude/codebase-index/INDEX.md`, then `git diff --name-only <that commit>`. Re-read only the files listed, fix their entries, and commit the map with the change.

## Overview
- Purpose: learn songs on bass guitar from a YouTube link: notes on a fretboard, chords, fills, bass removed or isolated.
- State: **planning only, no app code yet.** Entries marked (planned) do not exist.
- Plan and status: `.orchestrator/runs/20261226-0449-bass-practice-app/plan.md` and `status.md`. Read `status.md` first.
- Stack (planned): Next.js 16.5.3+, React 19, TypeScript, CSS modules, vitest; Python 3.13 worker (Demucs 4.1, librosa 1.1). Runs locally on 127.0.0.1. No database.
- The repo is public: never commit songs, stems or keys.

## Files that exist
- `CLAUDE.md`: points here.
- `docs/spotify-setup.md`: the user's steps for getting Spotify keys.
- `.claude/agents/orch-worker.md`: worker contract for orchestrated runs.
- `.gitignore`: keeps audio, keys and build output out of git.

## Structure (planned)
- `src/lib/music/`, `src/lib/analysis/`: copied from guitar-app (chords, charts, beats, chord model)
- `src/lib/store/`: saved songs in `data/songs/<id>/` (charts and notes; never YouTube audio)
- `src/lib/bass/`: string and fret positions, fills
- `src/lib/player/`, `src/components/player/`: playback, fretboard, tab
- `src/lib/audio-source/`, `src/lib/jobs/`, `src/lib/spotify/`: yt-dlp fetch and in-memory tracks, import jobs, Spotify search
- `worker/`: Python separation and bass note detection
- `setup/`: install scripts

## Key flow (planned)
YouTube link → `api/import` → yt-dlp on this computer (in memory) → worker over stdin/stdout (Demucs → `bass.flac`, `backing.flac`; pYIN → `bass-notes.json`) → tracks held in memory (3 most recent songs) → browser drafts chords and beats from `harmony.wav` and `drums.wav` → `song.json` → practice screen maps notes to frets and suggests fills. File upload is the backup source.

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
| `src/lib/{youtube,videoInfo,videoFetch,ytErrors}.ts` + tests | copy | reword the errors that mention the helper or microphone |
| `helper/helper.mjs` | reference | reuse `download()` (yt-dlp arguments, 15 min and 60 MB limits), `run()` and the one-at-a-time queue; drop the tunnel and tickets |
| `helper/setup.ps1` | reference | yt-dlp install and update steps |
| `helper/separate.py` | reference | in-memory stdin/stdout, `gpu_is_free` and `apply_model` use are proven; it uses the 6-stem model and mixes bass into harmony |
| `DESIGN.md`, `globals.css` | adapt | none known |
| `db.ts`, `auth.ts`, `helper.ts`, `audioTicket.ts`, `audioSource.ts`, `fetchAudio.ts`, `useYouTube.ts`, `cloud/`, setlists | do not copy | Neon, hosting, tunnel and video player only |

## Gotchas
- guitar-app pins `next` 16.4.2, which has published security advisories; 16.5.3 fixes them.
- guitar-app's `AGENTS.md`: Next 16 differs from older versions; read `node_modules/next/dist/docs/` first.
- librosa 1.1 needs Python 3.13. guitar-app's helper uses 3.12, so keep separate environments.
- Spotify rejects `localhost` as a redirect address; use `127.0.0.1`.
- YouTube blocks cloud servers, so a real YouTube fetch can only be tested on the user's computer.
- YouTube audio is never written to disk (guitar-app's rule, kept here).
