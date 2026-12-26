RUN: 20261226-0449-bass-practice-app
WORKSTREAM: WS-5: Library and import

OBJECTIVE
The app teaches songs on bass guitar. You build everything around the practice screen: the song list, adding a song from YouTube or a file, the chart editor, the connection to the helper program on the user's home computer, Spotify search, the look of the site's shell, and the setup guides.

TASK
In /home/user/bassapp, build the pages in `src/client/{library,import,editor}/`, the API routes in `src/server/routes/`, the browser's helper client in `src/lib/audio-source/`, restyle the shared shell to `DESIGN.md`, and write the README and guides.

CONTEXT
Locked decisions
- Private site behind one passcode, on Cloudflare Workers' free plan (10 ms processing per request, so no heavy parsing in the Worker). Songs are rows in D1. The user owns guitar-app and chose this design, including audio from YouTube through a helper at home, for private practice.
- No audio is stored: not in D1, not in browser storage or caches. Audio goes only between browser and helper.
- The repo is public: no personal details, keys or audio files in it. No new packages; `@fontsource/chakra-petch` is already installed.
- Another worker is building `src/lib/bass/` at the same time. Don't touch it; if a repo-wide check fails only there, say so.
- The practice screen is built after you, in `src/client/practice/` (leave the placeholder). It needs the whole window, so hide the site header on `/songs/:id`. It will use your `prepareSong`.

What exists: signed-in API for songs (`src/client/shared/api.ts`), `getHelperStatus(db)` in `src/server/db.ts` (`{url, version, seenAt}` or null; the helper reports once a minute), `routes` in `src/server/routes/index.ts` (mounted at /api, already behind the passcode), analysis code in `src/lib/analysis/`, `guessSong` in `src/lib/videoInfo.ts`, `youtubeId`, `explain` in `src/lib/ytErrors.ts`.

Helper interface (built and tested; code in `helper/helper.mjs`)
- Pass: `body.signature`; body = base64url(JSON `{v, exp}`), signature = base64url(HMAC-SHA256(body, HELPER_TOKEN)); `exp` = Unix seconds, 2 minutes ahead; `v` = 11-character YouTube ID | `upload` | `up:<sha256>`.
- `POST /jobs` body `{ticket}` (send as text/plain to avoid a preflight) -> `{id}`; 404 when an uploaded song has left memory; 503 when 3 songs are already in progress.
- `POST /uploads`, header `x-pass`, optional `x-file-name`, raw file as the body, up to 60 MB, a pass works once -> `{id, sha256}`.
- `GET /jobs/<id>` -> 202 `{stage: "waiting"|"fetching"|"separating"|"listening", percent}`; 200 `{version, duration, device, model, files: [{name, bytes}]}`; 502 with a plain-text reason; 404 when gone. `DELETE /jobs/<id>` cancels. `GET /jobs/<id>/<name>` -> a file.
- `POST /video-info` body `{ticket}` -> facts for `guessSong`.
- Files: `bass.flac`, `backing.flac`, `harmony.wav`, `drums.wav` (both 22,050 Hz mono 16-bit), `bass-notes.json` = `{version, tuningCents, notes: [{start, end, midi, confidence}]}`.

Interfaces you create (fixed: the practice screen uses them). In `src/lib/audio-source/index.ts`:
```ts
export type Stage = "waiting" | "fetching" | "separating" | "listening";
export interface PreparedSong { duration: number; device: string; model: string; file(name: string, opts?: { signal?: AbortSignal; onBytes?: (loaded: number, total: number) => void }): Promise<ArrayBuffer> }
export class SourceError extends Error { constructor(message: string, readonly code: "offline" | "gone" | "busy" | "failed") }
export function prepareSong(source: SongSource, opts?: { signal?: AbortSignal; onProgress?: (p: { stage: Stage; percent: number }) => void }): Promise<PreparedSong>; // "gone" = uploaded file must be chosen again
export function uploadSong(file: File, opts?: same): Promise<{ prepared: PreparedSong; sha256: string }>;
export function helperStatus(): Promise<{ online: boolean; seenAt: string | null }>;
```
Aborting cancels the helper's job, unless the job was already finished. Retry a failed poll a few times before giving up: tunnels drop.
API routes (yours): `GET /api/helper` (status; online = seen within 3 minutes; never the token), `POST /api/passes` (checks the kind and ID, returns `{url, ticket}`, 503 with a plain message when offline or HELPER_TOKEN is missing), `GET /api/video-info?id=` (YouTube oEmbed only, the fallback when the helper is off), `GET /api/spotify/search?q=` (client-credentials token cached in memory; `{configured, results: [{title, artist, artworkUrl, spotifyUrl}]}`, at most 8).

Pages
- **Songs** (`/`): search by title or artist, sort by title, artist or last changed, open to practise, edit, delete with a confirmation naming the song. Useful empty state. A small note when the helper is offline, with how to start it.
- **Add song** (`/add`): one field for a YouTube link, a file picker as the backup (also drag and drop), and optional Spotify search that only fills in title, artist and artwork (shown uncropped with a link to Spotify). Title and artist fill in by themselves and stay editable. The user presses one button; everything then runs without further steps: prepare (real stages and percent) -> fetch `harmony.wav`, `drums.wav` and `bass-notes.json` -> chords, beats, sections and key -> save -> open the song. The analysis runs as guitar-app does it (`AnalysePanel.tsx` `analyse`): `samples` = harmony plus drums, `stems` = {instruments: harmony, drums}, chord model first, built-in engine if the model fails to load. Give notes stable ids. Choose beats per bar (4 default, 3, 6) and 4 or 5 strings before starting; suggest 5 afterwards if notes go below E1. Keep the screen awake. Cancel always works. Nothing is saved until all of it succeeded; failure says what to do next and keeps what was typed.
- **Edit** (`/songs/:id/edit`): title, artist, key, tempo, beats per bar, strings, chart text with a live preview (reuse `ChartView`) and errors by line, notes, "Draft again". Changing the chart must keep the times of unchanged chord changes and interpolate new ones between their neighbours (write and test this as its own function). Never lose the user's corrected bass notes. Warn before leaving with unsaved changes.
- Copy the useful parts of guitar-app's `SongEditor.tsx`, `SongList.tsx` and `ChartKeys.tsx`; leave out setlists, lyrics, capo, the video player and strum patterns.

Look
- `DESIGN.md` is the user's chosen design: follow it exactly, and open the mock it names to see it. Replace the old colours and font in `styles.css`, `App.module.css`, and the shared sign-in, chart, glance and chord-diagram styles; remove the old font's import (leave the package). Put DESIGN.md's tokens in `styles.css`, including the five string colours, because the practice screen uses them.
- The user asked for three design skills. Before any UI work read: `/root/.claude/plugins/synced/f17bb386-f647-4063-aaa3-8ee5453a8909_59201f89-44ef-4607-a6eb-859361144381/emil-design-eng/skills/emil-design-eng/SKILL.md`; in `/home/user/fromtheashers/guitar-app/.claude/skills/`: `design-taste-frontend/references/app-screens.md` and `impeccable/reference/{operate,craft-floor}.md`. DESIGN.md wins where they differ.
- Wording: plain, short, sentence case, says what to do next. No jargon such as "stems", "job" or "tunnel" on screen.

Guides: `README.md` (what it is, then numbered steps for a careful non-developer: every action, where to click or type, what they should see) covering 1) a Cloudflare account and deploying from their own computer with `npm run deploy`, setting secrets with `npx wrangler secret put` and choosing the values, 2) the home helper (link to `helper/README.md`, don't repeat it), 3) optional Spotify (link to `docs/spotify-setup.md`), 4) updating and backing up songs, 5) running it locally. Check wrangler's behaviour against `node_modules/wrangler` or its official docs rather than memory, especially the first deploy: `database_id` is left out of `wrangler.jsonc`, and secrets need the Worker to exist. Don't log in or deploy. Fix step 4 of `docs/spotify-setup.md` if it no longer matches.

INPUTS
- /home/user/bassapp/.claude/codebase-index/INDEX.md (read first), DESIGN.md, docs/spotify-setup.md, helper/README.md
- /home/user/bassapp/src/server/ (all), src/client/ (all), src/lib/types.ts, wrangler.jsonc, .dev.vars.example
- /home/user/fromtheashers/guitar-app/src/lib/{audioSource,audioTicket}.ts, src/components/{AnalysePanel,SongEditor,SongList,ChartKeys}.tsx (read-only clone)

SCOPE
Writable: `src/client/{library,import,editor}/`, `src/client/{App.tsx,App.module.css,App.test.tsx,styles.css}`, `src/client/shared/`, `index.html`, `src/server/routes/`, `src/lib/audio-source/`, `docs/spotify-setup.md`, `README.md`
Read-only: everything else, including `docs/design/`, `DESIGN.md`, `helper/`
Permitted special actions: run local dev servers and the helper on this machine (stop them after). Use `/tmp/claude-0/s/572774142280/scratchpad/ws5/` for test files, screenshots, generated audio and local settings; if you need a `.dev.vars` in the repo it is gitignored, and you delete it afterwards. No commit, push, install, login or deploy.

OUTPUT
As above, with vitest tests for routes, helper client, timing remap and the import flow's logic. You have about 60 turns: batch commands, and leave the guides for the last quarter.

ACCEPTANCE CRITERIA
1. YouTube link to finished song, and upload to finished song, both work in a browser test with the helper stubbed, and an upload works in one real run with the real helper here.
2. The song list can be searched and sorted by title and artist; deleting a song asks first. A failed or cancelled import says what to do next and leaves no half-made song.
3. With the helper offline, saved songs still open in the editor, and the page says how to start the helper.
4. The Spotify secret and helper password never reach the browser. With no Spotify keys, the search box explains how to set it up.
5. Artwork is shown uncropped, with a link back to Spotify.
6. `prepareSong` for a song that has left the helper's memory prepares it again with progress; for an upload it reports `gone`.
7. The README lists every step the user does themselves for Cloudflare, the helper and Spotify.
8. The pages follow DESIGN.md: the taste inspector reports 0 failures or each one left is explained, and nothing overflows at DESIGN.md's five sizes.

VERIFICATION
- `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` pass.
- Browser checks with Playwright (`require('playwright')`, Chromium is installed, no options needed; name scripts `.cjs`). Save screenshots of every page and the import's progress, failed and finished states at 1440x900 and 390x844 in `ws5/shots/`, look at them yourself and fix what is wrong.
- `node /home/user/fromtheashers/guitar-app/.claude/skills/design-taste-frontend/scripts/inspect.mjs <page url or file> --app --out <dir in ws5>` (check its usage first).
- Real run: `helper/.venv/bin/python` has everything, models are in `/tmp/claude-0/s/572774142280/scratchpad/models`. Give `helper.mjs` a config with the dev site's address as `site`, the same token, `publicUrl` and `python`. The site only accepts https helper addresses, so put `http://127.0.0.1:47331` in the local D1 row yourself with wrangler; that change stays local. Generate a short song with drums, chords and bass in code (see `helper/test/basslines.py`). Real YouTube can't be tested here: YouTube blocks cloud servers.
- Search the built client files for the secret names and test token: none found.

STOP CONDITIONS
Stop and report BLOCKED if: a helper response doesn't match the interface above; something needs a new package or a change to the database schema.
