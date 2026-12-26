  STATUS: DONE
  
  DELIVERABLES (all under /home/user/bassapp)
  - `package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.server.json`, `vite.config.ts`, `vitest.config.ts`, `eslint.config.js`, `wrangler.jsonc`, `index.html`, `.dev.vars.example`: project setup with all requested scripts.
  - `worker-configuration.d.ts`: Workers runtime types, generated with `npx wrangler types --include-env=false`.
  - `DESIGN.md`: guitar-app's design rules adapted for bass, strum-only parts removed.
  - `migrations/0001_init.sql`: `songs`, `helper_status`, `login_attempts`.
  - `scripts/copy-ort.mjs`: copies the chord model's runtime into the gitignored `public/ort/`. It now copies the `.mjs` loader as well as the `.wasm`.
  - `public/models/btc-chords.*`: the model and its licence.
  - `src/lib/`: copied music, analysis, audio, glance, video-info and YouTube code; `types.ts`; `brand.ts`; reworded `ytErrors.ts`.
  - `src/server/`:
    - `index.ts`, `auth.ts`, `db.ts`, `validate.ts`
    - `env.ts`: the `Env` and `AppEnv` types
    - `http.ts`: `problem`, `readJson`, `maxBody`
    - `routes/index.ts`: empty router, mounted at `/api` behind the passcode
    - `server.test.ts`
  - `src/client/`:
    - `main.tsx`, `App.tsx`, `App.module.css`, `styles.css`, `App.test.tsx`, and four placeholder pages
    - `shared/`: `api.ts`, `SignInPage`, `ChartView`, `SongGlance`, `ChordDiagram`, `useWakeLock`
  
  ACCEPTANCE CRITERIA
  1. Copied tests pass unchanged: MET. Evidence: all pass. `cmp` shows every copied file in `music/`, `analysis/` and `audio/`, plus glance, sections, youtube and videoInfo, is byte-identical to guitar-app. Only the `ytErrors` test wording changed.
  2. No `next`, `pg` or `server-only` imports: MET. Evidence: grep prints nothing.
  3. Size limits: MET. Evidence: the Worker is 61.79 KiB, 18.40 KiB gzipped. The largest static file is `ort-wasm-simd-threaded.wasm` at 14,848,852 bytes (14.2 MiB); the model is 9,535,527 bytes (9.1 MiB).
  4. Songs save, load, list and delete in local D1: MET. Evidence: `src/server/server.test.ts` runs against a real local D1 through wrangler's `getPlatformProxy`, and curl confirmed it.
  5. Everything is locked without the passcode, and guessing is slowed: MET, with one limit on what "page" means. Evidence:
     - Tests cover 9 API method and path pairs returning 401, and 5 addresses showing only the sign-in page.
     - The 11th try gets 429. Twenty simultaneous guesses give exactly 10 x 401 and 10 x 429.
     - The page lock is in the browser. The HTML and JS files themselves are public, as the brief allows; song data is not.
  6. All five commands pass: MET. Evidence: exit codes below.
  
  MEASUREMENTS
  - Not applicable (no baseline).
  
  VERIFICATION RUN
  - `npm test`: exit 0, 9 files, 90 tests passed.
  - `npm run lint`: exit 0. `npm run typecheck`: exit 0. `npm run build`: exit 0.
  - `npm audit --omit=dev`: exit 0, 0 vulnerabilities (the audit including dev packages also showed 0).
  - `grep -rnE "from ['\"](next|pg|server-only)" src`: no output.
  - `npx wrangler deploy --dry-run`: succeeded; nothing was deployed.
  - `npm run db:local`: migration applied.
  - curl against `npm run dev`:
    - `/api/songs` without a cookie: 401. Wrong passcode: 401. Sign in: 200.
    - Create, read, list, update and delete all worked; reading the deleted song gave 404.
    - A delete from a foreign origin: 403. Helper hello: 200.
  - curl against `npm run preview` (built site): no cookie, wrong passcode, sign-in and create only; same results.
  - Playwright at 390 px and 1440 px, dev and built, signed out and in, on all four pages: no console errors or warnings, no sideways overflow. The built-site run was before a 1 px header alignment fix in `App.module.css`; I didn't repeat the browser check after it, but build, tests and lint were rerun.
  - Extra check: the chord model ran in the browser under `npm run dev` and read a synthetic C F G Am progression correctly. For production I only checked that it bundles without an oversized file; no page imports it yet, so it hasn't run in the built site.
  - I stopped both servers and removed my test rows from the local database.
  
  FILES CHANGED
  - Only the files under DELIVERABLES, all new. `.gitignore` needed no change. I did not edit `helper/` or `.orchestrator/`; the `status.md` change in git is not mine.
  
  ASSUMPTIONS
  - `timings` is `(number | null)[]`, not `number[]`, because guitar-app allows null for untimed chords.
  - Packages not at latest:
    - `@cloudflare/vite-plugin` is 1.72.4 (the maintained `latest-1` tag). Version 2 refuses `wrangler.jsonc` and needs `cloudflare.config.ts` and the `cf` package. Don't upgrade it without planning that move.
    - `typescript` is 6.0.3, because typescript-eslint doesn't support 7 yet.
    - `@cloudflare/vitest-pool-workers` was installed, then removed: it is deprecated, doesn't support vitest 5, and wasn't needed.
  - `vite.config.ts` points `onnxruntime-web` at its processor-only build, because the default one references a 28 MiB file, over Cloudflare's limit. A small dev-only rule lets its loader come from `public/ort`.
  - `explain()` in `ytErrors.ts` no longer takes the `via` argument, since the helper is the only source.
  - Limits: 1 MB per song request, 5,000 bass notes, 5,000 timings, 50,000 characters of chart, 5,000 of notes. Anything over is refused with a message, not cut. Artwork and Spotify links must be https.
  - A successful sign-in clears that address's failed tries. IPv6 addresses are counted per /64 network.
  
  OPEN ISSUES / QUESTION FOR ORCHESTRATOR
  - `database_id` can be left out. In the installed wrangler 4.177.0, the schema marks it "not required". The code shows that deploy creates a database named `bassapp`, and an interactive deploy writes the ID into `wrangler.jsonc`. `d1 migrations apply --remote` finds the database by name. I read this in the code and did not test it against a real account.
  - Once that ID is written, local D1 appears to use a different local database file (local storage is keyed by the ID), so `npm run db:local` would need running again and local test songs would seem to vanish.
  - On the first deploy the site is live for a moment before its tables exist. It stays locked until `SITE_PASSCODE` is set.
  - I did not measure CPU time against the 10 ms limit. A song near 5,000 notes is the case to watch.
  - `.claude/codebase-index/INDEX.md` and `CLAUDE.md` still say "planning only". They are outside my writable paths, and the project rules want the map updated in the same commit.
  - For WS-5: add routes to the `routes` router in `src/server/routes/index.ts`, and call them from the browser with `api()` in `src/client/shared/api.ts`. `getHelperStatus(db)` returns `{url, version, seenAt: Date}` or null.
