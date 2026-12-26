RUN: 20261226-0449-bass-practice-app
WORKSTREAM: WS-1: Foundation

OBJECTIVE
Create the running web app that every other workstream builds on: a private bass-learning site on Cloudflare Workers, reusing the music and analysis code from an existing app called guitar-app.

TASK
In /home/user/bassapp, build a Vite + React 19 + TypeScript client and a Hono API that ship together as one Cloudflare Worker with a D1 database. Move over the listed guitar-app code, add passcode sign-in, song storage, shared types and placeholder pages.

CONTEXT
Product: the user pastes a YouTube link; a helper program on their home computer (built separately in `helper/`, not your job) fetches the audio, removes the bass and detects the bass notes; the browser drafts chords; the song is saved in D1; a practice screen shows notes on a fretboard. Audio is never stored and never passes through the Worker.

Locked decisions
- No Next.js. No file may import `next`, `pg` or `server-only`.
- npm packages you may install (latest versions): react, react-dom, react-router, hono, onnxruntime-web, signalsmith-stretch (used later by the player; just install it), @fontsource-variable/schibsted-grotesk; dev: vite, @vitejs/plugin-react, @cloudflare/vite-plugin, wrangler, typescript, vitest, eslint, @eslint/js, typescript-eslint, eslint-plugin-react-hooks, @types/react, @types/react-dom, @types/node, and @cloudflare/vitest-pool-workers only if you need it for D1 tests. If one can't satisfy peer ranges at latest, use the newest that does and say so. Nothing else.
- Your training data may be older than these versions. Read the docs and type files inside node_modules before relying on an API.
- Free-plan limits: 10 ms CPU per request, 3 MB compressed Worker, 25 MiB per static file.
- This repo is public: no secrets, no audio files in git.

Copy from guitar-app (/home/user/fromtheashers/guitar-app, READ-ONLY)
- `src/lib/music/*` and `src/lib/analysis/{dsp,features,beats,harmony,cqt,chordModel,modelHarmony,lyrics,analyze}.ts` with their tests -> same paths here. Logic unchanged.
- `src/lib/audio/{pitchShift.ts,pitchShift.test.ts,shift.worker.ts}` -> same paths (fallback stretcher).
- `src/lib/{songView,glance,glance.test,sections,youtube,videoInfo,videoInfo.test,ytErrors,ytErrors.test}.ts` -> same paths. `songView` must use the new `Song` type. Reword `ytErrors` messages for this app: there is no microphone option or cloud service; the fallback is uploading a song file. Update its test to match.
- `public/models/btc-chords.*` (keep the licence file) and `scripts/copy-ort.mjs` (runs before dev and build; `public/ort/` is gitignored).
- Components, into `src/client/shared/`: ChartView, SongGlance, ChordDiagram, useWakeLock, with their CSS modules. Remove Next imports.
- `src/app/globals.css` -> `src/client/styles.css`, and DESIGN.md -> DESIGN.md at the repo root, adapted: this is a bass app, keep the colour tokens, type and rules, drop strum-only parts. Load the font from the fontsource package.
- Do not copy anything about setlists, the YouTube player, Vercel, Neon, Cloud Run, tab capture or the microphone.

Shared types: put these in `src/lib/types.ts` exactly
```ts
export interface BassNote {
  id: string;
  start: number; end: number;      // seconds
  midi: number;                    // E1 = 28
  confidence: number;              // 0..1
  string?: number; fret?: number;  // user's chosen position; string 0 = lowest string
  edited?: boolean;
}
export type SongSource =
  | { kind: "youtube"; videoId: string }
  | { kind: "upload"; sha256: string; fileName: string };
export interface Song {
  id: string; title: string; artist: string;
  source: SongSource;
  artworkUrl: string; spotifyUrl: string;   // "" when unknown
  originalKey: string; bpm: number; beatsPerBar: number;
  chart: string; timings: number[];         // seconds per chord-change event, see chart.ts
  patterns: Record<string, StrumPattern>;   // from music/strum
  bassNotes: BassNote[]; strings: 4 | 5;
  notes: string; duration: number;
  createdAt: string; updatedAt: string;
}
export type SongInput = Omit<Song, "id" | "createdAt" | "updatedAt">;
export type SongSummary = Pick<Song, "id"|"title"|"artist"|"artworkUrl"|"spotifyUrl"|"originalKey"|"bpm"|"duration"|"source"|"updatedAt">;
```
If guitar-app's `timings` allows null for untimed chords, keep that shape and say so in your report.

Server (`src/server/`)
- `index.ts` (Hono app), `auth.ts`, `db.ts`, `validate.ts` allowed too, and `routes/index.ts`: export a Hono router mounted at `/api`, behind the passcode, containing only a comment. Another workstream fills it in.
- Env: `DB` (D1), secrets `SITE_PASSCODE`, `HELPER_TOKEN`, optional `SESSION_SECRET`, `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`. Use Web Crypto. Provide `.dev.vars.example` with empty values and comments.
- `POST /api/session {passcode}` signs in with a signed httpOnly, Secure (outside local dev), SameSite=Lax cookie lasting 90 days; `DELETE` signs out; `GET` returns `{signedIn, configured}`. Changing the passcode must invalidate old cookies. With `SITE_PASSCODE` unset, everything stays locked and the page says it isn't set up. Compare in constant time. After 10 wrong tries from one address in 15 minutes, refuse with 429 and a plain message.
- `GET/POST /api/songs`, `GET/PUT/DELETE /api/songs/:id`. Validate and size-limit bodies (a song can hold a few thousand bass notes; cap the row well under D1's limit). Writes from another origin are refused.
- `POST /api/helper/hello`: no passcode; bearer `HELPER_TOKEN`, body `{url: https URL, version: number}`; saves one row `helper_status(url, version, seen_at)`. `db.ts` exports `getHelperStatus` and `setHelperStatus`.
- Every other `/api` route returns 401 without a valid cookie. Static JS files may be public; no song data may be.
- `migrations/0001_init.sql` with songs, helper_status and login attempts. `wrangler.jsonc`: name `bassapp`, workers_dev on, static assets as a single-page app, D1 binding `DB`. Check the installed wrangler's docs or schema for whether `database_id` may be left out on first deploy, and report what you found.

Client (`src/client/`)
- `main.tsx`, `App.tsx`, `styles.css`, and `api.ts` in `shared/` (typed fetch helpers that surface the server's plain messages). Signed out, every address shows only the sign-in page.
- Lazy routes to placeholder pages you create, each a short heading and nothing more: `/` -> `library/LibraryPage.tsx`, `/add` -> `import/AddSongPage.tsx`, `/songs/:id` -> `practice/PracticePage.tsx`, `/songs/:id/edit` -> `editor/EditSongPage.tsx`. Later workstreams replace them. Include a simple header with links to Songs and Add song, and Sign out.
- App name: `APP_NAME = "Bassline"` in `src/lib/brand.ts`.
- Plain, short wording. No emoji.

Scripts: `dev`, `build`, `preview`, `test` (vitest run; must exclude `helper/`), `lint` (ignores `helper/`, `.claude/`, `.orchestrator/`), `typecheck`, `db:local` (apply migrations locally), `deploy` (build, wrangler deploy, apply remote migrations).

INPUTS
- /home/user/bassapp/.claude/codebase-index/INDEX.md
- /home/user/fromtheashers/guitar-app/.claude/codebase-index/INDEX.md, then the files listed above
- /home/user/fromtheashers/guitar-app/src/lib/{auth,http,validate,db}.ts (logic to adapt)

SCOPE
Writable: root config files (package.json, package-lock.json, tsconfig*.json, vite.config.ts, vitest.config.ts, wrangler.jsonc, eslint.config.*, index.html, worker-configuration.d.ts, .dev.vars.example, DESIGN.md, .gitignore), `scripts/`, `public/`, `migrations/`, `src/` (all of it is new and yours in this wave)
Read-only: everything else. Never touch `helper/`: another worker is writing there now.
Permitted special actions: `npm install` of the listed packages; running dev, build, test, lint, wrangler with local D1. No `wrangler deploy`, no `wrangler login`, no git commit or push.

OUTPUT
The files above, in /home/user/bassapp. You have a limit of about 60 turns, so batch file copies and edits into few commands.

ACCEPTANCE CRITERIA
1. guitar-app's tests for the copied music, analysis, glance and video-info code pass unchanged here, apart from import paths (ytErrors wording excepted).
2. No file imports `next`, `pg` or `server-only`.
3. The built Worker is under 3 MB compressed and no static file is over 25 MiB. Report both sizes.
4. Saving, loading, listing and deleting a song works against a local D1 database, covered by tests.
5. Every page and API route except sign-in and the helper address call refuses a visitor without the passcode, covered by tests, and repeated wrong passcodes are slowed down.
6. `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` and `npm audit --omit=dev` pass.

VERIFICATION
- `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`, `npm audit --omit=dev`: exit code 0.
- `grep -rnE "from ['\"](next|pg|server-only)" src`: no output.
- Start the local server, then with curl: `/api/songs` without a cookie gives 401; sign in; create, read, list, update and delete a song. Stop only the server you started.
- With Playwright (preinstalled: `require('playwright')` works anywhere, never install it), open the site signed out and signed in at 390 px and 1440 px and confirm no console errors.

STOP CONDITIONS
Stop and report BLOCKED if: the Cloudflare Vite plugin can't run locally in this container; a needed package is not on the list; guitar-app code can't be moved without changing its logic.
