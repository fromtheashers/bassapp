RUN: 20261226-0449-bass-practice-app
WORKSTREAM: IMP-2: Say when a song is already saved

OBJECTIVE
Adding a YouTube link that is already in the song list prepares it again for minutes and saves a second copy. Tell the user before they start.

TASK
On the Add song page, when the pasted link's video is already saved, show under the link field: "You already have this song: <title>." with a link "Open it" to `/songs/<id>`. The user can still add it again; nothing is blocked.
- Use `listSongs()` from `src/client/shared/api.ts` (each song has `source`, `{kind: "youtube", videoId}` for links). Load it once, when a valid link is first entered. If it fails, show nothing.
- Put the lookup in a small pure function with a test. Announce the message with `role="status"`. The link's touch target is at least 44 px high.

CONTEXT
Private web app for learning songs on bass guitar: React 19, TypeScript, CSS modules, vitest, alias `@/` = `src/`. All parts are built, tested and accepted. Keep behaviour the same apart from this change. `DESIGN.md` holds the design rules: colour only for strings, plain short wording in sentence case, controls look like pedals or keys, no decoration.
Two other small changes are being made at the same time in other files. Don't touch files outside your list.
Read `.claude/codebase-index/INDEX.md` first.

INPUTS
- src/client/import/AddSongPage.tsx and its css, src/client/shared/api.ts, src/client/styles.css, DESIGN.md

SCOPE
Writable: `src/client/import/AddSongPage.tsx`, `src/client/import/AddSongPage.module.css`, and new files `src/client/import/saved.ts`, `src/client/import/saved.test.ts`
Read-only: everything else
Permitted special actions: run a local server on port 5192 (`/tmp/claude-0/s/572774142280/scratchpad/ws4/lib.cjs` shows how to sign in, add a test song and stand in for the helper; set `BASE`, copy it to your folder if you need changes, and run scripts with `NODE_PATH=/usr/local/lib/node_modules_global`). `.dev.vars` already exists with a test passcode: leave it in place, and stop it afterwards by process id. Scratch files only in `/tmp/claude-0/s/572774142280/scratchpad/imp/2/`. No commit, push, install or deploy.

OUTPUT
The change and its test, plus screenshots at 1440x900 and 390x844 in your scratch folder. Look at them.

ACCEPTANCE CRITERIA
1. In a browser: a saved link shows the message and "Open it" opens that song; a different link, a wrong link or a chosen file doesn't show it; clearing the link removes it.
2. The song can still be added again.
3. No sideways scroll at 390 px. All existing tests still pass.

VERIFICATION
`npx vitest run src/client/import`, `npx eslint src/client/import`, `npm run typecheck`, and the browser check. Delete the songs your test adds, and only those.

STOP CONDITIONS
Stop and report BLOCKED if the change needs a file outside your list.
