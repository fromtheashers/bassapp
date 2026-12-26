RUN: 20261226-0449-bass-practice-app
WORKSTREAM: IMP-1: Load the chord finder early

OBJECTIVE
Adding a song makes the user wait while the chord finder (24 MB) downloads after the home helper has finished. Downloading it while the helper is still busy removes most of that wait.

TASK
Export a small function from `src/lib/analysis/chordModel.ts` that starts the existing `load()` early and never throws or leaves an unhandled rejection. Call it once when an import starts, in `runImport` in `src/client/import/flow.ts` (through `Deps`, so tests can replace it). "Draft again" in the editor uses `draftFrom` directly and stays as it is.
- It must not delay or block the import, and a failed early load must be tried again at the usual moment (`load` already resets after a failure).
- Add a test: it is called when the import starts, before the helper finishes, and a failure in it doesn't stop the import.

CONTEXT
Private web app for learning songs on bass guitar: React 19, TypeScript, CSS modules, vitest, alias `@/` = `src/`. All parts are built, tested and accepted. Keep behaviour the same apart from this change. `DESIGN.md` holds the design rules: colour only for strings, plain short wording in sentence case, controls look like pedals or keys, no decoration.
Two other small changes are being made at the same time in other files. Don't touch files outside your list.
Read `.claude/codebase-index/INDEX.md` first.

INPUTS
- src/lib/analysis/chordModel.ts, src/client/import/{analyse,flow,flow.test}.ts

SCOPE
Writable: `src/lib/analysis/chordModel.ts`, `src/client/import/flow.ts`, `src/client/import/flow.test.ts`
Read-only: everything else
Permitted special actions: run a local server on port 5191, and stop it afterwards by process id. Scratch files only in `/tmp/claude-0/s/572774142280/scratchpad/imp/1/`. No commit, push, install or deploy.

BASELINE
Wait from the helper finishing to the song being saved, first visit at 20 Mbit/s: 11.9 s.
Command: `sh /tmp/claude-0/s/572774142280/scratchpad/imp/serve.sh 5191` in the background (it builds first), then `BASE=http://localhost:5191 NODE_PATH=/usr/local/lib/node_modules_global node /tmp/claude-0/s/572774142280/scratchpad/imp/warm.cjs`. Don't change either script.

OUTPUT
The change and its test.

ACCEPTANCE CRITERIA
1. The measured wait is clearly below 11.9 s with the same command, with the same key and chart printed.
2. A failed early load doesn't stop or change an import.
3. All existing tests still pass.

VERIFICATION
`npx vitest run src/client/import src/lib/analysis`, `npx eslint src/client/import src/lib/analysis`, `npm run typecheck`, and the command above.

STOP CONDITIONS
Stop and report BLOCKED if the change needs a file outside your list.
